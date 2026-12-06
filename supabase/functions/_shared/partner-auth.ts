type JwtClaims = {
  aal?: unknown;
};

function decodeBase64Url(value: string): string {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  return atob(padded);
}

/**
 * Reads the authenticator assurance level from a bearer token only after the
 * caller has verified that same token with Supabase Auth. Parsing alone is not
 * authentication; this helper deliberately contains no trust decision.
 */
export function assuranceLevelFromVerifiedRequest(request: Request): 'aal1' | 'aal2' | null {
  const authorization = request.headers.get('Authorization');
  if (!authorization?.toLowerCase().startsWith('bearer ')) return null;

  const token = authorization.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const claims = JSON.parse(decodeBase64Url(parts[1])) as JwtClaims;
    return claims.aal === 'aal1' || claims.aal === 'aal2' ? claims.aal : null;
  } catch {
    return null;
  }
}
