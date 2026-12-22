export const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  // Cache preflight responses so mobile/web clients don't re-OPTIONS every call.
  'Access-Control-Max-Age': '86400',
};
