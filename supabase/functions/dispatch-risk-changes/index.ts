/**
 * Retired public dispatcher.
 *
 * Risk forecasts are Research Lab output. They cannot create a public warning or
 * notification until a future model is prospectively validated and separately
 * approved. The authenticated no-op remains so an old scheduler cannot silently
 * recreate the unsafe behavior during migration.
 */
import { serve } from 'std/http/server';
import { corsHeaders } from '../_shared/cors.ts';
import { requireCronSecret } from '../_shared/request-auth.ts';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

serve((req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const auth = requireCronSecret(req);
  if (!auth.ok) return json({ error: auth.error }, auth.status);

  console.log(JSON.stringify({
    event: 'dispatch_risk_changes_skipped',
    reason: 'research_lab_output_cannot_notify',
  }));
  return json({ sent: 0, reason: 'research_lab_output_cannot_notify' });
});
