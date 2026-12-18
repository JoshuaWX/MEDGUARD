# Location, Sentry, and Local APK Build Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restore automatic location permission/fetch for signed-in users, make location failures visible and bounded, align Sentry release metadata with the EU runtime DSN, and make the local release APK build repeatable.

**Architecture:** Mount the existing `PermissionsPrimerModal` in the signed-in Home screen again (regression from the four-tab rewrite), extract location decision/error/timing helpers into a pure module with Node tests, harden `LocationContext` (services check, timeout + last-known fallback, surfaced verification errors), bump the release version so Sentry/App releases are distinct, and add a cross-platform root script that runs Gradle from `mobile-expo/android` so `sentry.gradle` resolves correctly.

**Tech Stack:** Expo SDK 54, React Native 0.81, TypeScript (strict), Node test runner via `tsx`, Gradle 8.14.3 Android release build, `@sentry/react-native` 7.2.0.

**Spec:** Findings from the 2026-12-17 audit of `docs/audit/08-REMEDIATION-STATUS.md`, `mobile-expo/android/build/reports/problems/problems-report.html`, the Dec 7 build log, and the location/Sentry code paths.

**Execution method:** Native in this session (user asked to "plan and fix it accordingly").

## Global Constraints

- **Do not commit or push** these changes; the user has not asked for a commit this turn. Leave the working tree for review.
- **Never add `Co-Authored-By` or any Claude/AI attribution** to commit messages (standing user preference).
- Do not stage or print `.env`, `credentials.json`, `sentry.properties` tokens, keystores, `google-services.json`, or generated `mobile-expo/android/` files (the latter are gitignored and only edited locally for the build).
- Keep Sentry privacy behavior unchanged (`sendDefaultPii: false`, console breadcrumbs dropped, no coordinates/PII in events).
- Location features must fail closed and never imply an area is safe when GPS/verification is unavailable.
- Mobile tests run with `node --import tsx --test <files>`; typecheck with `npm run mobile:typecheck`.

## Review Focus

- **Signed-in fresh install:** a verified user who signs in (not via SignUp2) must be prompted once by `PermissionsPrimerModal`, and after granting permission `refreshLocation()` must populate `alertArea` and select the state; no silent no-op.
- **Guest/manual fallback:** guests and users who deny permission must still choose an area manually and must never hit a crash or write server location state.
- **GPS off / timeout:** with device location services off or `getCurrentPositionAsync` hanging, `refreshLocation()` must return `null` within ~15s, fall back to a recent cached position if available, and surface a user-visible message rather than an infinite spinner.
- **Server verification failure:** if `verify-location` fails (offline, outside Nigeria, missing RPC), the last confirmed `alertArea` is retained and an error is surfaced/logged without coordinates.
- **Build/version consistency:** `npm run mobile:apk` must work from the repo root; `app.json`, `android/app/build.gradle`, and the runtime contract test must all agree on the new version, and Sentry `app.json` plugin URL must match the `ingest.de.sentry.io` runtime DSN.

---

### Task 1: Restore the permission primer mount

**Files:**
- Modify: `mobile-expo/src/screens/HomeScreen.tsx:7,80-81`
- Test: `mobile-expo/scripts/runtime-contracts.test.ts`

**Interfaces:**
- Consumes: `PermissionsPrimerModal` default/named export from `mobile-expo/src/components/index.ts:19`
- Produces: `HomeScreen` renders `<PermissionsPrimerModal />` alongside `AreaPickerModal`

- [ ] **Step 1: Write the failing contract test**

Add to `mobile-expo/scripts/runtime-contracts.test.ts`:

```ts
test('signed-in Home mounts the permission primer for location and notifications', () => {
  const home = read('src/screens/HomeScreen.tsx');
  assert.match(home, /<PermissionsPrimerModal\s*\/>/);
  assert.match(home, /from '\.\.\/components'/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --import tsx --test mobile-expo/scripts/runtime-contracts.test.ts`
Expected: FAIL — the new test finds no `<PermissionsPrimerModal />`.

- [ ] **Step 3: Mount the primer**

In `mobile-expo/src/screens/HomeScreen.tsx`, import `PermissionsPrimerModal` from `'../components'` and render `<PermissionsPrimerModal />` after `<AreaPickerModal ... />` inside the root `View`.

- [ ] **Step 4: Run tests and typecheck**

Run: `node --import tsx --test mobile-expo/scripts/runtime-contracts.test.ts`
Expected: PASS (all tests).
Run: `npm run mobile:typecheck`
Expected: PASS (no TypeScript errors).

---

### Task 2: Extract location auto-start policy and test it

**Files:**
- Create: `mobile-expo/src/services/locationPolicy.ts`
- Test: `mobile-expo/scripts/location-policy.test.ts`
- Modify: `mobile-expo/src/hooks/LocationContext.tsx:66-169` (use the helper in the post-profile branch)
- Modify: `package.json:14` (`mobile:test:contracts` includes the new test)

**Interfaces:**
- Produces:
  - `type LocationPermissionStatus = 'granted' | 'denied' | 'undetermined' | null`
  - `type LocationAutoAction = 'idle' | 'prompt_permission' | 'fetch_current' | 'fallback_manual'`
  - `locationAutoAction(input: { hasUser: boolean; isVerifiedSession: boolean; sharingEnabled: boolean; permissionStatus: LocationPermissionStatus }): LocationAutoAction`

- [ ] **Step 1: Write the failing test**

Create `mobile-expo/scripts/location-policy.test.ts`:

```ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { locationAutoAction } from '../src/services/locationPolicy';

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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --import tsx --test mobile-expo/scripts/location-policy.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the policy helper and use it**

Create `mobile-expo/src/services/locationPolicy.ts` with the exported types and:

```ts
export function locationAutoAction(input: {
  hasUser: boolean;
  isVerifiedSession: boolean;
  sharingEnabled: boolean;
  permissionStatus: LocationPermissionStatus;
}): LocationAutoAction {
  if (!input.hasUser || !input.isVerifiedSession || !input.sharingEnabled) return 'idle';
  if (input.permissionStatus === 'granted') return 'fetch_current';
  if (input.permissionStatus === 'denied') return 'fallback_manual';
  if (input.permissionStatus === 'undetermined') return 'prompt_permission';
  return 'idle';
}
```

In `LocationContext.tsx`, replace the `if (sharing && status === 'granted') ... else if (sharing && status === 'denied') ...` decision with `const action = locationAutoAction({ hasUser: Boolean(id), isVerifiedSession: sessionTrust === 'verified', sharingEnabled: sharing, permissionStatus: status });` and keep the existing `fetch_current` and `fallback_manual` bodies; `prompt_permission` intentionally leaves the prompt to `PermissionsPrimerModal`.

Add `mobile-expo/scripts/location-policy.test.ts` to root `package.json` `mobile:test:contracts`.

- [ ] **Step 4: Run tests**

Run: `node --import tsx --test mobile-expo/scripts/location-policy.test.ts mobile-expo/scripts/runtime-contracts.test.ts mobile-expo/scripts/warning-display.test.ts`
Expected: PASS.

---

### Task 3: Harden `LocationContext` (services check, timeout, error surfacing)

**Files:**
- Modify: `mobile-expo/src/services/locationPolicy.ts`
- Modify: `mobile-expo/src/hooks/LocationContext.tsx`
- Modify: `mobile-expo/src/screens/HomeScreen.tsx`
- Test: `mobile-expo/scripts/location-policy.test.ts`
- Test: `mobile-expo/scripts/runtime-contracts.test.ts`

**Interfaces:**
- Produces:
  - `withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T>`
  - `type LocationFailureReason = 'permission_denied' | 'services_disabled' | 'unavailable' | 'verification_failed'`
  - `locationFailureMessage(reason: LocationFailureReason): string`

- [ ] **Step 1: Write failing tests for timeout + messages**

Append to `mobile-expo/scripts/location-policy.test.ts`:

```ts
import { locationFailureMessage, withTimeout } from '../src/services/locationPolicy';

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
```

Run: `node --import tsx --test mobile-expo/scripts/location-policy.test.ts`
Expected: FAIL — exports missing.

- [ ] **Step 2: Implement helpers**

In `locationPolicy.ts`:

```ts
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

export function locationFailureMessage(reason: LocationFailureReason): string {
  switch (reason) {
    case 'permission_denied': return 'Location permission was not granted. Choose your area manually or enable it in Settings.';
    case 'services_disabled': return 'Location services are off. Turn them on to use your current location.';
    case 'unavailable': return 'Unable to get your current location. Try again or choose your area manually.';
    case 'verification_failed': return 'Could not confirm your location with the server. Showing your last confirmed area.';
  }
}
```

- [ ] **Step 3: Wire hardening into `LocationContext.tsx`**

- Import `captureOperationalError` from `../services/sentry` and `locationAutoAction`, `locationFailureMessage`, `withTimeout` from `../services/locationPolicy`.
- In `refreshLocation()`:
  - after permission is granted, check `await Location.hasServicesEnabledAsync()`; if false, set error `locationFailureMessage('services_disabled')` and return `null`.
  - wrap `Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced })` in `withTimeout(..., 15_000, 'Location request timed out')`; on failure, try `Location.getLastKnownPositionAsync({ maxAge: 10 * 60 * 1000 })`; if that also fails, set error `locationFailureMessage('unavailable')` and return `null`.
  - keep setting `location` and calling `confirmLocation(point)` on success.
- In `confirmLocation()` catch block, if still mounted and current revision, set error `locationFailureMessage('verification_failed')` and call `captureOperationalError('location.verify', err)` (no coordinates attached).
- In `HomeScreen.tsx`, read `{ error: locationError, locationSharingEnabled }` from `useLocationContext()` and render a sunken `Card` with title `Location unavailable` and body `{locationError}` when `locationError && locationSharingEnabled`.
- Keep the `LocationContext` effect's `fetch_current` / `fallback_manual` behavior.

- [ ] **Step 4: Run tests and typecheck**

Run: `node --import tsx --test mobile-expo/scripts/location-policy.test.ts mobile-expo/scripts/runtime-contracts.test.ts`
Expected: PASS.
Run: `npm run mobile:typecheck`
Expected: PASS.

---

### Task 4: Bump release version and add Sentry region guard

**Files:**
- Modify: `mobile-expo/app.json:6,19,37`
- Modify: `mobile-expo/android/app/build.gradle:111-112` (local generated file, gitignored)
- Test/Modify: `mobile-expo/scripts/runtime-contracts.test.ts:187-198`

**Interfaces:**
- Produces: release `1.1.1`, Android versionCode `6`, iOS buildNumber `6`; Sentry release becomes `com.medguard.ng@1.1.1+6`.

- [ ] **Step 1: Update the contract test first**

In `runtime-contracts.test.ts`, update the release test to expect:
- `app.expo.version === '1.1.1'`
- `app.expo.android.versionCode === 6`
- `app.expo.ios.buildNumber === '6'`
- `gradle` matches `/versionCode 6/` and `/versionName "1.1.1"/`

Add a Sentry region contract test:

```ts
test('Sentry runtime DSN and build uploader target the same EU region', () => {
  const sentry = read('src/services/sentry.ts');
  const app = JSON.parse(read('app.json')) as { expo: { plugins: unknown[] } };
  assert.match(sentry, /ingest\.de\.sentry\.io/);
  assert.match(JSON.stringify(app.expo.plugins), /https:\/\/de\.sentry\.io\//);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --import tsx --test mobile-expo/scripts/runtime-contracts.test.ts`
Expected: FAIL on version assertions (still 1.1.0/5).

- [ ] **Step 3: Update versions**

Update `mobile-expo/app.json`: `version` → `"1.1.1"`, `android.versionCode` → `6`, `ios.buildNumber` → `"6"`.
Update local `mobile-expo/android/app/build.gradle`: `versionCode 6`, `versionName "1.1.1"` (keep this edit local; `app.json` is the source of truth for future prebuild).

- [ ] **Step 4: Run test**

Run: `node --import tsx --test mobile-expo/scripts/runtime-contracts.test.ts`
Expected: PASS.

**Manual gate (not code-fixable):** the Sentry build uploader currently uses a US token from `~/.sentryclirc` while the runtime DSN is EU (`ingest.de.sentry.io`). To remove the build warning and get source maps in the same project that receives events, create an organization auth token on `https://de.sentry.io/` and replace the token in `~/.sentryclirc` (or provide it as `SENTRY_AUTH_TOKEN` for the build). Verify the next build log has no “Using https://sentry.io … rather than … de.sentry.io” warning.

---

### Task 5: Add a repeatable local release APK build script

**Files:**
- Create: `scripts/build-android-apk.mjs`
- Modify: `package.json` (add `"mobile:apk": "node scripts/build-android-apk.mjs"`)

**Interfaces:**
- Consumes: `mobile-expo/android/gradlew` / `gradlew.bat`
- Produces: `npm run mobile:apk` runs `assembleRelease` with CWD `mobile-expo/android`

- [ ] **Step 1: Create the script**

Create `scripts/build-android-apk.mjs`:

```js
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  console.log('Usage: npm run mobile:apk -- [gradle args]');
  console.log('Builds the signed release APK with CWD mobile-expo/android so sentry.gradle resolves.');
  process.exit(0);
}

const androidDir = join(process.cwd(), 'mobile-expo', 'android');
if (!existsSync(androidDir)) {
  console.error('mobile-expo/android is missing. Run `npx expo prebuild --platform android` first.');
  process.exit(1);
}

const wrapper = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
const result = spawnSync(wrapper, ['assembleRelease', '--console=plain', ...args], {
  cwd: androidDir,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}
process.exit(result.status ?? 1);
```

Add `"mobile:apk": "node scripts/build-android-apk.mjs"` to root `package.json` scripts.

- [ ] **Step 2: Verify usage mode**

Run: `node scripts/build-android-apk.mjs --help`
Expected: prints Usage and exits 0.

---

### Task 6: Full verification and APK rebuild

- [ ] **Step 1: Run mobile checks**

Run: `npm run mobile:typecheck`
Run: `npm run mobile:test:contracts`
Expected: PASS.

- [ ] **Step 2: Rebuild release APK via the new script**

Run: `npm run mobile:apk` (background; ~28 min).
Expected: `BUILD SUCCESSFUL`; APK timestamp updated at `mobile-expo/android/app/build/outputs/apk/release/app-release.apk`; `output-metadata.json` shows versionName `1.1.1`, versionCode `6`.

- [ ] **Step 3: Verify build output + Sentry log**

Check the build log for:
- No `sentry.gradle` path failure (script CWD fix).
- Sentry release now `com.medguard.ng@1.1.1+6`.
- The US-vs-EU token warning remains only if the `~/.sentryclirc` token was not replaced (manual gate).
- Gradle deprecation count remains informational (P3; generated/plugin code, not fixed here).

- [ ] **Step 4: Manual device checks (no device available here)**

On a fresh Android install / sign-in: primer appears once; granting location populates the selected area; denying still allows manual area; toggling device location services off produces the visible error; toggling sharing off/on in Settings works. Record results before shipping.
