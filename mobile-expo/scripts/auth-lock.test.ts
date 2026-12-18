import assert from 'node:assert/strict';
import test from 'node:test';
import { createAuthLock } from '../src/services/authLock';

test('serializes operations on the same lock name', async () => {
  const lock = createAuthLock();
  const events: string[] = [];
  const first = lock('auth', 1000, async () => {
    events.push('first-start');
    await new Promise((resolve) => setTimeout(resolve, 25));
    events.push('first-end');
    return 1;
  });
  const second = lock('auth', 1000, async () => {
    events.push('second-start');
    events.push('second-end');
    return 2;
  });
  assert.deepEqual(await Promise.all([first, second]), [1, 2]);
  assert.deepEqual(events, ['first-start', 'first-end', 'second-start', 'second-end']);
});

test('acquisition timeout rejects without running the blocked operation and preserves ordering', async () => {
  const lock = createAuthLock();
  let release!: () => void;
  const blocker = lock('auth', 1000, () => new Promise<void>((resolve) => { release = resolve; }));
  const timedOut = lock('auth', 5, async () => 'should-not-run');
  await assert.rejects(timedOut, (error: { isAcquireTimeout?: boolean }) => error.isAcquireTimeout === true);
  const next = lock('auth', 1000, async () => 'next');
  release();
  await blocker;
  assert.equal(await next, 'next');
});
