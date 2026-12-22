/** One canonical server-verified alert area; raw GPS remains available for maps. */
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import * as Location from 'expo-location';
import NetInfo from '@react-native-community/netinfo';
import { supabase } from '../services/supabase';
import { useAuth } from './useAuth';
import { clearConfirmedLocationCache, readConfirmedLocationCache, type DeviceLocation, verifyAndPersistLocation, writeConfirmedLocationCache } from '../services/locationSync';
import { startBackgroundLocationUpdates, stopBackgroundLocationUpdates, type BackgroundLocationStartResult } from '../services/backgroundLocationTask';
import { locationAutoAction, locationFailureMessage, withTimeout } from '../services/locationPolicy';
import { captureOperationalError } from '../services/sentry';

const FOREGROUND_TIME_MS = 60_000;
const FOREGROUND_DISTANCE_M = 50;
// The foreground watcher can fire every 50m; each confirmLocation() calls
// verify-location. Throttle server verification so one user cannot spam the
// edge function + rate limiter (the server also enforces 20/min).
const VERIFY_MIN_INTERVAL_MS = 60_000;
const VERIFY_MIN_DISTANCE_M = 250;
export type LocationData = DeviceLocation;
export interface GeocodedLocation { address: string | null; state: string | null; city: string | null; country: string | null; region: string | null; }
export interface AlertArea { state: string; source: 'gps' | 'manual'; updatedAt: string | null; }
interface LocationContextValue {
  location: LocationData | null; geocoded: GeocodedLocation | null; alertArea: AlertArea | null;
  locationSharingEnabled: boolean; backgroundLocationEnabled: boolean;
  loading: boolean; error: string | null; permissionStatus: Location.PermissionStatus | null; permissionCanAskAgain: boolean;
  backgroundPermissionStatus: Location.PermissionStatus | null; backgroundPermissionCanAskAgain: boolean; isTracking: boolean; isOnline: boolean;
  requestPermission: () => Promise<boolean>; refreshLocation: () => Promise<LocationData | null>; startWatching: () => Promise<void>; stopWatching: () => void;
  refreshPermissionStatus: () => Promise<void>;
  setLocationSharing: (enabled: boolean) => Promise<boolean>; setBackgroundLocationEnabled: (enabled: boolean) => Promise<BackgroundLocationStartResult>; setManualAlertState: (state: string) => Promise<boolean>;
  verifyLocation: () => Promise<{ success: boolean; location: LocationData | null; geocoded: GeocodedLocation | null; error: string | null }>;
  permissionGranted: boolean;
}
const LocationContext = createContext<LocationContextValue | null>(null);
const toPoint = (p: Location.LocationObject): LocationData => ({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy, altitude: p.coords.altitude, timestamp: p.timestamp });

export const LocationProvider: React.FC<React.PropsWithChildren> = ({ children }) => {
  const { user, initialized, sessionTrust } = useAuth();
  const [location, setLocation] = useState<LocationData | null>(null);
  const [geocoded, setGeocoded] = useState<GeocodedLocation | null>(null);
  const [alertArea, setAlertArea] = useState<AlertArea | null>(null);
  const [locationSharingEnabled, setLocationSharingEnabled] = useState(true);
  const [backgroundLocationEnabled, setBackgroundLocationEnabledState] = useState(false);
  const [loading, setLoading] = useState(false); const [error, setError] = useState<string | null>(null);
  const [permissionStatus, setPermissionStatus] = useState<Location.PermissionStatus | null>(null);
  const [permissionCanAskAgain, setPermissionCanAskAgain] = useState(true);
  const [backgroundPermissionStatus, setBackgroundPermissionStatus] = useState<Location.PermissionStatus | null>(null);
  const [backgroundPermissionCanAskAgain, setBackgroundPermissionCanAskAgain] = useState(true);
  const [isTracking, setIsTracking] = useState(false); const [isOnline, setIsOnline] = useState(true);
  const watcher = useRef<Location.LocationSubscription | null>(null); const mounted = useRef(true);
  const activeUserId = useRef<string | null>(null); const observationRevision = useRef(0); const appState = useRef<AppStateStatus>(AppState.currentState);
  const lastVerifiedAt = useRef(0); const lastVerifiedPoint = useRef<{ latitude: number; longitude: number } | null>(null);

  const stopWatching = useCallback(() => { watcher.current?.remove(); watcher.current = null; if (mounted.current) setIsTracking(false); }, []);
  const clearLocationState = useCallback(async (id?: string | null) => {
    stopWatching(); await stopBackgroundLocationUpdates().catch(() => undefined); if (id) await clearConfirmedLocationCache(id);
    if (mounted.current) { setLocation(null); setGeocoded(null); setAlertArea(null); setBackgroundLocationEnabledState(false); }
  }, [stopWatching]);
  const requestPermission = useCallback(async () => {
    try { const { status, canAskAgain } = await Location.requestForegroundPermissionsAsync(); if (mounted.current) { setPermissionStatus(status); setPermissionCanAskAgain(canAskAgain); setError(status === 'granted' ? null : locationFailureMessage('permission_denied')); } return status === 'granted'; }
    catch { if (mounted.current) setError(locationFailureMessage('unavailable')); return false; }
  }, []);
  const refreshPermissionStatus = useCallback(async () => {
    const [foreground, background] = await Promise.all([
      Location.getForegroundPermissionsAsync(),
      Location.getBackgroundPermissionsAsync(),
    ]);
    if (!mounted.current) return;
    setPermissionStatus(foreground.status);
    setPermissionCanAskAgain(foreground.canAskAgain);
    setBackgroundPermissionStatus(background.status);
    setBackgroundPermissionCanAskAgain(background.canAskAgain);
  }, []);
  const confirmLocation = useCallback(async (point: LocationData, force = false) => {
    const id = activeUserId.current; if (!id || sessionTrust !== 'verified' || !locationSharingEnabled || !isOnline) return;
    const nowMs = Date.now();
    if (!force) {
      const elapsed = nowMs - lastVerifiedAt.current;
      const last = lastVerifiedPoint.current;
      const movedMeters = last ? Math.hypot((point.latitude - last.latitude) * 111_320, (point.longitude - last.longitude) * 111_320 * Math.cos((point.latitude * Math.PI) / 180)) : Infinity;
      if (elapsed < VERIFY_MIN_INTERVAL_MS && movedMeters < VERIFY_MIN_DISTANCE_M) return;
    }
    const revision = ++observationRevision.current;
    try {
      const confirmed = await verifyAndPersistLocation(point);
      if (!mounted.current || id !== activeUserId.current || revision !== observationRevision.current) return;
      lastVerifiedAt.current = Date.now();
      lastVerifiedPoint.current = { latitude: point.latitude, longitude: point.longitude };
      const geo = { address: confirmed.address, state: confirmed.state, city: null, country: 'Nigeria', region: confirmed.state };
      setGeocoded(geo); setAlertArea({ state: confirmed.state, source: 'gps', updatedAt: confirmed.observedAt }); await writeConfirmedLocationCache(id, confirmed);
    } catch (err) {
      if (mounted.current && id === activeUserId.current && revision === observationRevision.current) {
        setError(locationFailureMessage('verification_failed'));
        captureOperationalError('location.verify', err);
      }
    }
  }, [isOnline, locationSharingEnabled, sessionTrust]);
  const refreshLocation = useCallback(async (): Promise<LocationData | null> => {
    try { setLoading(true); setError(null);
      let granted = permissionStatus === 'granted';
      if (!granted) {
        const current = await Location.getForegroundPermissionsAsync().catch(() => null);
        if (current && mounted.current) { setPermissionStatus(current.status); setPermissionCanAskAgain(current.canAskAgain); }
        granted = current?.status === 'granted';
      }
      if (!granted) granted = await requestPermission(); if (!granted) return null;
      if (!(await Location.hasServicesEnabledAsync())) { if (mounted.current) setError(locationFailureMessage('services_disabled')); return null; }
      let position: Location.LocationObject;
      try {
        position = await withTimeout(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), 15_000, 'Location request timed out');
      } catch {
        const lastKnown = await Location.getLastKnownPositionAsync({ maxAge: 10 * 60 * 1000 }).catch(() => null);
        if (!lastKnown) { if (mounted.current) setError(locationFailureMessage('unavailable')); return null; }
        position = lastKnown;
      }
      const point = toPoint(position); if (mounted.current) setLocation(point); if (locationSharingEnabled) void confirmLocation(point, true); return point;
    } catch { if (mounted.current) setError(locationFailureMessage('unavailable')); return null; } finally { if (mounted.current) setLoading(false); }
  }, [confirmLocation, locationSharingEnabled, permissionStatus, requestPermission]);
  const startWatching = useCallback(async () => {
    if (watcher.current || !locationSharingEnabled || !activeUserId.current) return; let granted = permissionStatus === 'granted'; if (!granted) granted = await requestPermission(); if (!granted) return;
    try { watcher.current = await Location.watchPositionAsync({ accuracy: Location.Accuracy.Balanced, timeInterval: FOREGROUND_TIME_MS, distanceInterval: FOREGROUND_DISTANCE_M }, (position) => { const point = toPoint(position); if (mounted.current) setLocation(point); void confirmLocation(point); }); if (mounted.current) setIsTracking(true); }
    catch { if (mounted.current) setError('Unable to start location updates.'); }
  }, [confirmLocation, locationSharingEnabled, permissionStatus, requestPermission]);
  // Keep the session effect stable while still invoking the latest callbacks.
  const refreshLocationRef = useRef(refreshLocation);
  refreshLocationRef.current = refreshLocation;
  const startWatchingRef = useRef(startWatching);
  startWatchingRef.current = startWatching;
  const setLocationSharing = useCallback(async (enabled: boolean) => {
    const id = activeUserId.current; if (!id || sessionTrust !== 'verified') return false;
    const { data, error: rpcError } = await supabase.rpc('set_location_preferences', { p_use_location: enabled, p_background_location_enabled: enabled && backgroundLocationEnabled });
    if (rpcError || !data) { if (mounted.current) setError('Unable to save your location setting.'); return false; }
    const next = data as { state?: string; background_location_enabled?: boolean }; setLocationSharingEnabled(enabled); setBackgroundLocationEnabledState(Boolean(next.background_location_enabled));
    if (!enabled) { await clearLocationState(id); if (next.state && mounted.current) setAlertArea({ state: next.state, source: 'manual', updatedAt: new Date().toISOString() }); return true; }
    const granted = await requestPermission(); if (granted) { void refreshLocation(); void startWatching(); } return true;
  }, [backgroundLocationEnabled, clearLocationState, refreshLocation, requestPermission, sessionTrust, startWatching]);
  const setBackgroundLocationEnabled = useCallback(async (enabled: boolean): Promise<BackgroundLocationStartResult> => {
    if (!activeUserId.current || sessionTrust !== 'verified' || (enabled && !locationSharingEnabled)) return { ok: false, reason: 'start_failed' };
    if (!enabled) {
      await stopBackgroundLocationUpdates().catch(() => undefined);
      const { data, error: rpcError } = await supabase.rpc('set_location_preferences', { p_use_location: locationSharingEnabled, p_background_location_enabled: false });
      if (rpcError || !data) return { ok: false, reason: 'start_failed' };
      if (mounted.current) setBackgroundLocationEnabledState(false);
      return { ok: true, reason: 'started' };
    }
    const { status, canAskAgain } = await Location.requestBackgroundPermissionsAsync();
    if (mounted.current) { setBackgroundPermissionStatus(status); setBackgroundPermissionCanAskAgain(canAskAgain); }
    if (status !== 'granted') {
      if (mounted.current) setError('Allow location all the time in device settings to use background updates.');
      return { ok: false, reason: 'start_failed' };
    }
    const started = await startBackgroundLocationUpdates();
    if (!started.ok) {
      await supabase.rpc('set_location_preferences', { p_use_location: locationSharingEnabled, p_background_location_enabled: false });
      if (mounted.current) { setBackgroundLocationEnabledState(false); setError('Background updates could not start on this build.'); }
      return started;
    }
    const { data, error: rpcError } = await supabase.rpc('set_location_preferences', { p_use_location: locationSharingEnabled, p_background_location_enabled: true });
    if (rpcError || !data) {
      await stopBackgroundLocationUpdates().catch(() => undefined);
      return { ok: false, reason: 'start_failed' };
    }
    if (mounted.current) { setBackgroundLocationEnabledState(true); setError(null); }
    return started;
  }, [locationSharingEnabled, sessionTrust]);
  const setManualAlertState = useCallback(async (state: string) => {
    if (sessionTrust !== 'verified') return false;
    const { data, error: rpcError } = await supabase.rpc('set_manual_alert_state', { p_manual_state: state }); if (rpcError || !data) return false;
    const next = data as { state?: string; use_location?: boolean }; if (!next.use_location && next.state && mounted.current) setAlertArea({ state: next.state, source: 'manual', updatedAt: new Date().toISOString() }); return true;
  }, [sessionTrust]);
  const verifyLocation = useCallback(async () => { const point = await refreshLocation(); if (!point) return { success: false, location: null, geocoded: null, error: error ?? 'Location verification failed.' }; await confirmLocation(point); return { success: true, location: point, geocoded, error: null }; }, [confirmLocation, error, geocoded, refreshLocation]);

  useEffect(() => {
    mounted.current = true; const id = user?.id ?? null; const previous = activeUserId.current; activeUserId.current = id;
    if (previous && previous !== id) {
      // Never leave one account's last location visible while another account loads.
      stopWatching(); setLocation(null); setGeocoded(null); setAlertArea(null); setBackgroundLocationEnabledState(false);
      void clearConfirmedLocationCache(previous); void stopBackgroundLocationUpdates().catch(() => undefined);
    }
    if (!id) { if (previous) void clearLocationState(previous); return () => { mounted.current = false; }; }
    let cancelled = false;
    void (async () => {
      const cached = await readConfirmedLocationCache(id); if (cancelled || activeUserId.current !== id) return;
      if (cached) { setLocation(cached.location); setGeocoded({ address: cached.address, state: cached.state, city: null, country: 'Nigeria', region: cached.state }); setAlertArea({ state: cached.state, source: 'gps', updatedAt: cached.observedAt }); }
      if (sessionTrust !== 'verified') return;
      const { data } = await supabase.from('profiles').select('state, manual_state, use_location, background_location_enabled, location_observed_at, latitude, longitude, location_accuracy_meters').eq('id', id).maybeSingle();
      if (cancelled || !data || activeUserId.current !== id) return;
      const sharing = data.use_location !== false; setLocationSharingEnabled(sharing); setBackgroundLocationEnabledState(Boolean(data.background_location_enabled));
      if (data.state) setAlertArea({ state: data.state, source: sharing && data.latitude != null ? 'gps' : 'manual', updatedAt: data.location_observed_at ?? null });
      if (sharing && data.latitude != null && data.longitude != null && !cached) setLocation({ latitude: data.latitude, longitude: data.longitude, accuracy: data.location_accuracy_meters ?? null, altitude: null, timestamp: data.location_observed_at ? new Date(data.location_observed_at).getTime() : Date.now() });
      const [{ status, canAskAgain }, backgroundPermission] = await Promise.all([Location.getForegroundPermissionsAsync(), Location.getBackgroundPermissionsAsync()]);
      if (!cancelled) { setPermissionStatus(status); setPermissionCanAskAgain(canAskAgain); setBackgroundPermissionStatus(backgroundPermission.status); setBackgroundPermissionCanAskAgain(backgroundPermission.canAskAgain); }
      const autoAction = locationAutoAction({
        hasUser: Boolean(id),
        isVerifiedSession: sessionTrust === 'verified',
        sharingEnabled: sharing,
        permissionStatus: status,
      });
      if (autoAction === 'fetch_current') {
        void refreshLocationRef.current();
        void startWatchingRef.current();
        if (data.background_location_enabled) {
          void startBackgroundLocationUpdates().then(async (result) => {
            if (result.ok || cancelled) return;
            await supabase.rpc('set_location_preferences', { p_use_location: true, p_background_location_enabled: false });
            if (!cancelled && mounted.current) setBackgroundLocationEnabledState(false);
          });
        }
      }
      else if (autoAction === 'fallback_manual') {
        // A revoked/denied foreground permission immediately returns alerts to
        // the persisted home state, including push targeting and Personal Brain.
        const { data: fallback } = await supabase.rpc('set_location_preferences', { p_use_location: false, p_background_location_enabled: false });
        if (!cancelled) { setLocationSharingEnabled(false); setBackgroundLocationEnabledState(false); if (fallback?.state ?? data.manual_state) setAlertArea({ state: fallback?.state ?? data.manual_state, source: 'manual', updatedAt: new Date().toISOString() }); }
      }
    })();
    return () => { cancelled = true; mounted.current = false; stopWatching(); };
  }, [clearLocationState, sessionTrust, stopWatching, user?.id]);
  useEffect(() => NetInfo.addEventListener((state) => setIsOnline(state.isConnected ?? true)), []);
  useEffect(() => { const sub = AppState.addEventListener('change', (next) => { const prior = appState.current; appState.current = next; if (prior.match(/inactive|background/) && next === 'active') { void refreshPermissionStatus(); if (locationSharingEnabled) void refreshLocationRef.current(); } }); return () => sub.remove(); }, [locationSharingEnabled, refreshPermissionStatus]);

  return <LocationContext.Provider value={{ location, geocoded, alertArea, locationSharingEnabled, backgroundLocationEnabled, loading: loading || !initialized, error, permissionStatus, permissionCanAskAgain, backgroundPermissionStatus, backgroundPermissionCanAskAgain, isTracking, isOnline, requestPermission, refreshPermissionStatus, refreshLocation, startWatching, stopWatching, setLocationSharing, setBackgroundLocationEnabled, setManualAlertState, verifyLocation, permissionGranted: permissionStatus === 'granted' }}>{children}</LocationContext.Provider>;
};
export function useLocationContext() { const context = useContext(LocationContext); if (!context) throw new Error('useLocationContext must be used within LocationProvider.'); return context; }
