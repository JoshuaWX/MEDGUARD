import { serve } from 'std/http/server';
import { createAdminClient } from '../_shared/supabase.ts';
import { requiredEnv } from '../_shared/env.ts';
import { parsePathwaySource, type PathwaySourceInput } from '../_shared/pathway-source.ts';

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

serve(async (request: Request) => {
  if (request.method !== 'POST') return response({ error: 'Method not allowed' }, 405);
  const suppliedSecret = request.headers.get('x-medguard-pathway-secret') ?? '';
  if (!suppliedSecret || suppliedSecret !== requiredEnv('PATHWAY_INGEST_SECRET')) {
    return response({ error: 'Unauthorized' }, 401);
  }

  try {
    const parsed = parsePathwaySource(await request.json().catch(() => null) as PathwaySourceInput | null);
    if (!parsed.ok) return response({ error: parsed.error }, 400);
    const input = parsed.value;

    const nowIso = new Date().toISOString();
    const admin = createAdminClient();
    const { data, error } = await admin.from('pathway_source_candidates').upsert({
      publisher: input.publisher,
      assigned_organization_id: input.organizationId,
      title: input.title,
      source_url: input.sourceUrl,
      source_kind: input.sourceKind,
      disease_pathway: input.diseasePathway,
      published_at: input.publishedAt,
      fetched_at: nowIso,
      last_checked_at: nowIso,
      content_fingerprint: input.contentFingerprint,
      ingest_error_category: input.ingestErrorCategory,
    }, { onConflict: 'content_fingerprint' }).select('id,review_status,last_checked_at,ingest_error_category').single();
    if (error) throw error;

    console.info(JSON.stringify({
      event: 'pathway_source_checked',
      publisher: input.publisher,
      diseasePathway: input.diseasePathway,
      result: input.ingestErrorCategory ? 'failed' : 'candidate_recorded',
    }));
    return response({ candidate: data }, 202);
  } catch (error) {
    console.warn(JSON.stringify({ event: 'pathway_source_ingest_failed', category: error instanceof Error ? error.name : 'unknown' }));
    return response({ error: 'The source check could not be recorded.' }, 500);
  }
});
