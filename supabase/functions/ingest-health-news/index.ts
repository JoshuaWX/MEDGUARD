/** Fetches attributable NCDC and Nigeria-relevant WHO Disease Outbreak News. */
import { serve } from 'std/http/server';
import { corsHeaders } from '../_shared/cors.ts';
import { tryCreateAdminClient } from '../_shared/supabase.ts';
import { requireCronSecret } from '../_shared/request-auth.ts';
import { dispatchHealthNews } from '../_shared/health-news-delivery.ts';
import { bounded, cleanText as text, parseWhoFeed, readSuccessfulResponse, sourceDate, stateIn, type HealthNewsItem as Item } from '../_shared/health-news-source.ts';

const NCDC_URL = 'https://www.ncdc.gov.ng/diseases/sitreps';
const WHO_NEWS_URL = new URL('https://www.who.int/api/hubs/diseaseoutbreaknews');
WHO_NEWS_URL.searchParams.set('$top', '50');
WHO_NEWS_URL.searchParams.set('$select', 'Title,ItemDefaultUrl,PublicationDateAndTime,PublicationDate,Summary');
WHO_NEWS_URL.searchParams.set('$orderby', 'PublicationDateAndTime desc');
function json(body: unknown, status = 200) { return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }); }

function ncdcReportItems(html: string): Item[] {
  const found: Item[] = [];
  const row = /<tr>[\s\S]*?<td>\s*\d+\s*<\/td>[\s\S]*?<td>([\s\S]*?)<\/td>[\s\S]*?<!--\s*<td>([\s\S]*?)<\/td>\s*-->[\s\S]*?href\s*=\s*["']([^"']+\.pdf)["']/gi;
  for (let match; (match = row.exec(html));) {
    const title = bounded(text(match[1]), 180); const url = new URL(match[3], NCDC_URL).toString();
    if (!title || found.some((item) => item.source_url === url)) continue;
    found.push({ external_id: `ncdc:${url}`, title, body: 'Read the original NCDC report for the complete official update.', summary: title, source: 'NCDC', source_url: url, ...sourceDate(text(match[2])), state: stateIn(title) });
    if (found.length >= 4) break;
  }
  if (!/<table\b[\s\S]*<\/table\s*>/i.test(html) || (!found.length && !/no\s+(?:reports|results|records)/i.test(text(html)))) throw new Error('unrecognized NCDC report page');
  return found;
}

async function ncdcItems(): Promise<Item[]> {
  const index = await readSuccessfulResponse(await fetch(NCDC_URL, { headers: { Accept: 'text/html' } }));
  const categoryLinks = [...index.matchAll(/href\s*=\s*["']([^"']*\/diseases\/sitreps\/\?cat=\d+[^"']*)["']/gi)]
    .map((match) => new URL(match[1], NCDC_URL).toString());
  const links = [...new Set(categoryLinks)].slice(0, 8);
  if (!links.length) throw new Error('unrecognized NCDC index');
  const reports: Item[] = [];
  for (const link of links) {
    const page = await readSuccessfulResponse(await fetch(link, { headers: { Accept: 'text/html' } }));
    reports.push(...ncdcReportItems(page));
    if (reports.length >= 20) break;
  }
  return reports.slice(0, 20);
}

async function ingestSource(admin: any, source: string, load: () => Promise<Item[]>): Promise<string[]> {
  const attempted = new Date().toISOString();
  try {
    const items = await load();
    let addedIds: string[] = [];
    if (items.length) {
      const externalIds = items.map((item) => item.external_id);
      const { data: existing, error: existingError } = await admin.from('health_posts').select('external_id').in('external_id', externalIds);
      if (existingError) throw existingError;
      const known = new Set((existing ?? []).map((row: { external_id: string }) => row.external_id));
      const newExternalIds = externalIds.filter((id) => !known.has(id));
      const { error } = await admin.from('health_posts').upsert(items.map((item) => ({ ...item, category: 'official_update', status: 'published' })), { onConflict: 'external_id', ignoreDuplicates: true });
      if (error) throw error;
      if (newExternalIds.length) {
        const { data: inserted, error: insertedError } = await admin.from('health_posts').select('id').in('external_id', newExternalIds);
        if (insertedError) throw insertedError;
        addedIds = (inserted ?? []).map((row: { id: string }) => String(row.id));
      }
    }
    const { error: statusError } = await admin.from('health_feed_status').upsert({ source, last_attempt_at: attempted, last_success_at: new Date().toISOString(), last_error: null, items_added: addedIds.length, updated_at: new Date().toISOString() });
    if (statusError) throw statusError;
    return addedIds;
  } catch (error) {
    const { error: statusError } = await admin.from('health_feed_status').upsert({ source, last_attempt_at: attempted, last_error: 'source fetch or parse failed', items_added: 0, updated_at: new Date().toISOString() });
    if (statusError) throw new Error('health news source status could not be recorded');
    console.error(JSON.stringify({ event: 'health_news_source_failed', source }));
    return [];
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const auth = requireCronSecret(req); if (!auth.ok) return json({ error: auth.error }, auth.status);
  const admin = tryCreateAdminClient(); if (!admin) return json({ error: 'service_role_not_configured' }, 500);
  const ncdc = await ingestSource(admin, 'NCDC', ncdcItems);
  const who = await ingestSource(admin, 'WHO Disease Outbreak News', async () => parseWhoFeed(await readSuccessfulResponse(await fetch(WHO_NEWS_URL, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(12_000) }))));
  const newPostIds = [...ncdc, ...who];
  try {
    const delivery = await dispatchHealthNews(admin, {
      postIds: newPostIds.length ? newPostIds : undefined,
      auditJob: 'health_news_ingest',
    });
    return json({ added: newPostIds.length, delivery });
  } catch {
    return json({ added: newPostIds.length, error: 'health_news_delivery_failed' }, 500);
  }
});
