import assert from 'node:assert/strict';
import test from 'node:test';
import { parseWhoFeed, readSuccessfulResponse } from '../health-news-source.ts';

test('a failed source response cannot be recorded as a successful empty feed', async () => {
  await assert.rejects(readSuccessfulResponse(new Response('unavailable', { status: 503 })));
  assert.throws(() => parseWhoFeed('<html>unexpected error page</html>'));
  assert.throws(() => parseWhoFeed('{"unexpected":[]}'));
  assert.deepEqual(parseWhoFeed('{"value":[]}'), []);
  const [item] = parseWhoFeed(JSON.stringify({ value: [
    { Title: 'Nigeria health update', ItemDefaultUrl: '/2026-DON123', PublicationDateAndTime: 'not-a-date' },
    { Title: 'Unrelated update', ItemDefaultUrl: '/2026-DON124' },
  ] }));
  assert.equal(item.published_at, null);
  assert.equal(item.publication_date_verified, false);
  assert.equal(item.source_url, 'https://www.who.int/emergencies/disease-outbreak-news/item/2026-DON123');
  assert.throws(() => parseWhoFeed(JSON.stringify({ value: [
    { Title: 'Nigeria test update', ItemDefaultUrl: '//external.example/report' },
  ] })));
});
