import type { WarningResponse } from './choleraPathway';

export type WarningDisplayState = 'choose_area' | 'loading' | 'unavailable' | 'stale' | 'ready';

/** A missing or failed response is never evidence that an area has no warning. */
export function warningDisplayState(input: { selectedState: string | null; loading: boolean; error: string | null; warnings: WarningResponse | null }): WarningDisplayState {
  if (!input.selectedState) return 'choose_area';
  if (input.error) return input.warnings ? 'stale' : 'unavailable';
  if (input.warnings?.state === 'source_unavailable') return 'unavailable';
  if (input.warnings?.state === 'stale') return 'stale';
  if (input.loading || !input.warnings) return 'loading';
  return 'ready';
}
