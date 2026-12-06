/**
 * dispatch-sms-alerts — delivers approved reviewed warnings during an authorised
 * SMS pilot. Models, weather and unverified reports cannot enter this function.
 *
 * Nothing is queued or marked delivered unless SMS_PILOT_LIVE=true and a real
 * Africa's Talking configuration is available. Training exercises use a separate
 * runner so this production path never represents a simulation as delivery.
 */

import { serve } from 'std/http/server';
import { corsHeaders } from '../_shared/cors.ts';
import { tryCreateAdminClient } from '../_shared/supabase.ts';
import { readAtConfig, sendViaAfricasTalking } from '../_shared/sms.ts';
import { requireCronSecret } from '../_shared/request-auth.ts';

const COOLDOWN_HOURS = 24;
const MAX_PER_RUN = 1000;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

interface Alert {
  state: string;
  reason: 'reviewed_warning';
  refId: string;
  body: string;
}

function warningMessage(warning: Record<string, unknown>): string {
  const state = String(warning.state || '').trim();
  const publisher = String(warning.publisher || '').trim();
  const title = String(warning.title || '').trim();
  const scope = String(warning.scope_description || '').trim();
  const detail = [title, scope].filter(Boolean).join('. ');
  return `MedGuard reviewed warning for ${state}. Source: ${publisher}. ${detail.slice(0, 230)} ` +
    `Check the MedGuard action guide. Reply STOP to opt out.`;
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  const auth = requireCronSecret(req);
  if (!auth.ok) return json({ error: auth.error }, auth.status);

  if (Deno.env.get('SMS_PILOT_LIVE') !== 'true') {
    console.log(JSON.stringify({ event: 'dispatch_sms_skipped', reason: 'pilot_not_live' }));
    return json({ sent: 0, reason: 'pilot_not_live' });
  }

  const admin = tryCreateAdminClient();
  if (!admin) return json({ error: 'service role not configured' }, 500);

  const at = readAtConfig();
  if (at.simulate) {
    console.error(JSON.stringify({ event: 'dispatch_sms_failed', reason: 'provider_not_configured' }));
    return json({ error: 'SMS provider is not configured for the live pilot.' }, 503);
  }

  const nowIso = new Date().toISOString();
  const cooldownCutoff = new Date(Date.now() - COOLDOWN_HOURS * 3600 * 1000).toISOString();

  // Build one newest active warning per state. Published training rows are excluded.
  const alertsByState = new Map<string, Alert>();

  const { data: reviewed, error: warningError } = await admin
    .from('pathway_reviewed_warnings')
    .select('id, state, title, publisher, scope_description, reviewed_at, valid_from, valid_until')
    .eq('status', 'published')
    .eq('is_training', false)
    .lte('valid_from', nowIso)
    .gte('valid_until', nowIso)
    .order('reviewed_at', { ascending: false });
  if (warningError) {
    console.error(JSON.stringify({ event: 'dispatch_sms_failed', reason: 'warning_query_failed' }));
    return json({ error: 'Unable to load reviewed warnings.' }, 500);
  }

  for (const r of (reviewed ?? []) as Array<Record<string, unknown>>) {
    const state = String(r.state || '').trim();
    if (!state) continue;
    const key = state.toLowerCase();
    if (alertsByState.has(key)) continue;
    alertsByState.set(key, {
      state,
      reason: 'reviewed_warning',
      refId: String(r.id),
      body: warningMessage(r),
    });
  }

  if (alertsByState.size === 0) return json({ sent: 0, reason: 'no_active_alerts' });

  // 2. For each alerted state, message active subscribers (respecting cooldown).
  let queued = 0, delivered = 0;
  const outboxRows: Array<Record<string, unknown>> = [];
  const alertedIds: string[] = [];

  for (const alert of alertsByState.values()) {
    const { data: subs } = await admin
      .from('ussd_subscribers')
      .select('id, msisdn, last_alerted_at')
      .eq('active', true)
      .ilike('state', alert.state)
      .limit(MAX_PER_RUN);

    const eligible = (subs ?? []).filter((s: Record<string, unknown>) =>
      !s.last_alerted_at || String(s.last_alerted_at) < cooldownCutoff);
    if (eligible.length === 0) continue;

    const eligibleNumbers = eligible.map((s: Record<string, unknown>) => String(s.msisdn));
    const { data: prior, error: priorError } = await admin
      .from('sms_outbox')
      .select('msisdn')
      .eq('reason', alert.reason)
      .eq('ref_id', alert.refId)
      .eq('status', 'sent')
      .in('msisdn', eligibleNumbers);
    if (priorError) {
      console.error(JSON.stringify({ event: 'dispatch_sms_failed', reason: 'dedupe_query_failed' }));
      return json({ error: 'Unable to verify SMS delivery history.' }, 500);
    }
    const alreadySent = new Set((prior ?? []).map((row: Record<string, unknown>) => String(row.msisdn)));
    const recipients = eligible.filter((row: Record<string, unknown>) => !alreadySent.has(String(row.msisdn)));
    if (recipients.length === 0) continue;

    const numbers = recipients.map((s: Record<string, unknown>) => String(s.msisdn));

    let status: 'sent' | 'failed' = 'failed';
    let providerId: string | undefined;
    let error: string | undefined;

    const result = await sendViaAfricasTalking(at, numbers, alert.body);
    status = result.ok ? 'sent' : 'failed';
    providerId = result.id;
    error = result.error;
    if (result.ok) delivered += numbers.length;

    for (const s of recipients as Array<Record<string, unknown>>) {
      queued += 1;
      outboxRows.push({
        msisdn: String(s.msisdn), state: alert.state, body: alert.body,
        reason: alert.reason, ref_id: alert.refId, status,
        provider: 'africastalking',
        provider_message_id: providerId ?? null, error: error ?? null,
        sent_at: status === 'sent' ? nowIso : null,
      });
      if (status === 'sent') alertedIds.push(String(s.id));
    }
  }

  if (outboxRows.length > 0) await admin.from('sms_outbox').insert(outboxRows);
  if (alertedIds.length > 0) {
    await admin.from('ussd_subscribers').update({ last_alerted_at: nowIso }).in('id', alertedIds);
  }

  console.log(JSON.stringify({
    event: 'dispatch_sms_done', states: alertsByState.size, queued, delivered,
  }));
  return json({ states: alertsByState.size, queued, delivered, mode: 'live_pilot' });
});
