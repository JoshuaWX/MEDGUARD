import { assertEquals } from 'jsr:@std/assert@1';
import { assuranceLevelFromVerifiedRequest } from '../partner-auth.ts';

function tokenWithPayload(payload: Record<string, unknown>) {
  const encode = (value: Record<string, unknown>) => btoa(JSON.stringify(value))
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return `${encode({ alg: 'none', typ: 'JWT' })}.${encode(payload)}.signature`;
}

Deno.test('partner assurance helper recognizes AAL2 only from a bearer JWT payload', () => {
  const request = new Request('https://example.test', {
    headers: { Authorization: `Bearer ${tokenWithPayload({ aal: 'aal2' })}` },
  });
  assertEquals(assuranceLevelFromVerifiedRequest(request), 'aal2');
});

Deno.test('partner assurance helper fails closed for missing or malformed claims', () => {
  assertEquals(assuranceLevelFromVerifiedRequest(new Request('https://example.test')), null);
  assertEquals(assuranceLevelFromVerifiedRequest(new Request('https://example.test', {
    headers: { Authorization: `Bearer ${tokenWithPayload({ aal: 'aal3' })}` },
  })), null);
  assertEquals(assuranceLevelFromVerifiedRequest(new Request('https://example.test', {
    headers: { Authorization: 'Bearer not-a-jwt' },
  })), null);
});
