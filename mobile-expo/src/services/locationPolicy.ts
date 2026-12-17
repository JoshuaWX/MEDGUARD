export type LocationPermissionStatus = 'granted' | 'denied' | 'undetermined' | null;

export type LocationAutoAction = 'idle' | 'prompt_permission' | 'fetch_current' | 'fallback_manual';

export interface LocationAutoInput {
  hasUser: boolean;
  isVerifiedSession: boolean;
  sharingEnabled: boolean;
  permissionStatus: LocationPermissionStatus;
}

/** Decide what the signed-in location effect should do for the current permission state. */
export function locationAutoAction(input: LocationAutoInput): LocationAutoAction {
  if (!input.hasUser || !input.isVerifiedSession || !input.sharingEnabled) return 'idle';
  if (input.permissionStatus === 'granted') return 'fetch_current';
  if (input.permissionStatus === 'denied') return 'fallback_manual';
  if (input.permissionStatus === 'undetermined') return 'prompt_permission';
  return 'idle';
}

export type LocationFailureReason = 'permission_denied' | 'services_disabled' | 'unavailable' | 'verification_failed';

export function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error) => { clearTimeout(timer); reject(error); },
    );
  });
}

/** User-facing location failure copy; never implies an area is safe. */
export function locationFailureMessage(reason: LocationFailureReason): string {
  switch (reason) {
    case 'permission_denied':
      return 'Location permission was not granted. Choose your area manually or enable it in Settings.';
    case 'services_disabled':
      return 'Location services are off. Turn them on to use your current location.';
    case 'unavailable':
      return 'Unable to get your current location. Try again or choose your area manually.';
    case 'verification_failed':
      return 'Could not confirm your location with the server. Showing your last confirmed area.';
  }
}
