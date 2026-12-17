import assert from 'node:assert/strict';
import test from 'node:test';
import { locationAutoAction, locationFailureMessage, withTimeout } from '../src/services/locationPolicy';

test('location auto-start distinguishes granted, undetermined, denied, and ineligible sessions', () => {
  const base = { hasUser: true, isVerifiedSession: true, sharingEnabled: true };
  assert.equal(locationAutoAction({ ...base, permissionStatus: 'granted' }), 'fetch_current');
  assert.equal(locationAutoAction({ ...base, permissionStatus: 'undetermined' }), 'prompt_permission');
  assert.equal(locationAutoAction({ ...base, permissionStatus: 'denied' }), 'fallback_manual');
  assert.equal(locationAutoAction({ ...base, permissionStatus: null }), 'idle');
  assert.equal(locationAutoAction({ ...base, hasUser: false, permissionStatus: 'granted' }), 'idle');
  assert.equal(locationAutoAction({ ...base, isVerifiedSession: false, permissionStatus: 'granted' }), 'idle');
  assert.equal(locationAutoAction({ ...base, sharingEnabled: false, permissionStatus: 'granted' }), 'idle');
});

test('withTimeout resolves fast promises and rejects stalled ones', async () => {
  assert.equal(await withTimeout(Promise.resolve('ok'), 50, 'timed out'), 'ok');
  await assert.rejects(withTimeout(new Promise<string>(() => {}), 10, 'timed out'), /timed out/);
});

test('location failure copy is actionable and never claims an area is safe', () => {
  assert.match(locationFailureMessage('permission_denied'), /permission/i);
  assert.match(locationFailureMessage('services_disabled'), /location services/i);
  assert.match(locationFailureMessage('unavailable'), /current location/i);
  assert.match(locationFailureMessage('verification_failed'), /last confirmed area/i);
});
