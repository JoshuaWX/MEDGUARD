import { assertEquals } from 'jsr:@std/assert@1';
import { parsePathwaySource } from '../pathway-source.ts';

Deno.test('source intake accepts a bounded HTTPS official candidate', () => {
  const result = parsePathwaySource({
    publisher: 'World Health Organization',
    title: 'Cholera – Nigeria',
    sourceUrl: 'https://www.who.int/example',
    sourceKind: 'official_notice',
    diseasePathway: 'cholera',
    publishedAt: '2026-09-09T00:00:00Z',
    contentFingerprint: 'sha256:test',
  });
  assertEquals(result.ok, true);
  if (result.ok) {
    assertEquals(result.value.publishedAt, '2026-09-09T00:00:00.000Z');
    assertEquals(result.value.organizationId, null);
  }
});

Deno.test('source intake rejects credentials, insecure URLs, and unsupported kinds', () => {
  const base = { publisher: 'Publisher', title: 'Title', sourceKind: 'official_notice', contentFingerprint: 'hash' };
  assertEquals(parsePathwaySource({ ...base, sourceUrl: 'http://example.test' }).ok, false);
  assertEquals(parsePathwaySource({ ...base, sourceUrl: 'https://user:secret@example.test' }).ok, false);
  assertEquals(parsePathwaySource({ ...base, sourceUrl: 'https://example.test', sourceKind: 'social_post' }).ok, false);
});

Deno.test('partner reports require one valid organization assignment', () => {
  const base = {
    publisher: 'Training partner',
    title: 'Private field observation',
    sourceUrl: 'https://partner.example.test/report/1',
    sourceKind: 'partner_report',
    contentFingerprint: 'partner-report-1',
  };
  assertEquals(parsePathwaySource(base).ok, false);
  assertEquals(parsePathwaySource({ ...base, organizationId: 'not-a-uuid' }).ok, false);
  assertEquals(parsePathwaySource({ ...base, organizationId: '10000000-0000-4000-8000-000000000001' }).ok, true);
});
