import assert from 'node:assert/strict';
import test from 'node:test';
import { warningDisplayState } from '../src/services/warningDisplay';
import type { WarningResponse } from '../src/services/choleraPathway';

const empty: WarningResponse = { state: 'no_current_warning', area: { state: 'Osun', lga: null }, warnings: [], checkedAt: '2026-11-19T00:00:00Z', absenceNote: null };
test('warning display distinguishes a verified empty result from missing, failed and stale sources', () => {
  assert.equal(warningDisplayState({ selectedState: null, loading: false, error: null, warnings: null }), 'choose_area');
  assert.equal(warningDisplayState({ selectedState: 'Osun', loading: true, error: null, warnings: null }), 'loading');
  assert.equal(warningDisplayState({ selectedState: 'Osun', loading: false, error: 'network', warnings: null }), 'unavailable');
  assert.equal(warningDisplayState({ selectedState: 'Osun', loading: false, error: 'network', warnings: empty }), 'stale');
  assert.equal(warningDisplayState({ selectedState: 'Osun', loading: false, error: null, warnings: { ...empty, state: 'stale' } }), 'stale');
  assert.equal(warningDisplayState({ selectedState: 'Osun', loading: false, error: null, warnings: empty }), 'ready');
});
