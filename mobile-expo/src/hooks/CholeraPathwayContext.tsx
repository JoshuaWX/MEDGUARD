import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLocationContext } from './LocationContext';
import {
  fetchReviewedWarnings,
  fetchVerifiedResponsePoints,
  type ResponsePoint,
  type WarningResponse,
} from '../services/choleraPathway';

type PathwayContextValue = {
  selectedState: string | null;
  selectedLga: string | null;
  setArea: (state: string, lga?: string | null) => void;
  warnings: WarningResponse | null;
  responsePoints: ResponsePoint[];
  loading: boolean;
  error: string | null;
  warningError: string | null;
  pointError: string | null;
  refresh: (force?: boolean) => Promise<void>;
};

const CholeraPathwayContext = createContext<PathwayContextValue | null>(null);

export function CholeraPathwayProvider({ children }: React.PropsWithChildren) {
  const { alertArea } = useLocationContext();
  const [selectedState, setSelectedState] = useState<string | null>(alertArea?.state ?? null);
  const [selectedLga, setSelectedLga] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<WarningResponse | null>(null);
  const [responsePoints, setResponsePoints] = useState<ResponsePoint[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warningError, setWarningError] = useState<string | null>(null);
  const [pointError, setPointError] = useState<string | null>(null);
  const [warningArea, setWarningArea] = useState<string | null>(null);
  const [pointArea, setPointArea] = useState<string | null>(null);
  const [errorArea, setErrorArea] = useState<string | null>(null);
  const requestId = useRef(0);
  const areaKey = selectedState ? JSON.stringify([selectedState, selectedLga]) : null;

  useEffect(() => {
    if (!selectedState && alertArea?.state) setSelectedState(alertArea.state);
  }, [alertArea?.state, selectedState]);

  const setArea = useCallback((state: string, lga?: string | null) => {
    const normalizedLga = lga?.trim() || null;
    if (selectedState === state && selectedLga === normalizedLga) return;
    requestId.current += 1;
    setWarnings(null);
    setResponsePoints([]);
    setWarningArea(null);
    setPointArea(null);
    setErrorArea(null);
    setError(null);
    setWarningError(null);
    setPointError(null);
    setLoading(true);
    setSelectedState(state);
    setSelectedLga(normalizedLga);
  }, [selectedState, selectedLga]);

  const refresh = useCallback(async (force = false) => {
    const currentRequest = ++requestId.current;
    if (!selectedState) {
      setWarnings(null);
      setResponsePoints([]);
      setWarningArea(null);
      setPointArea(null);
      setErrorArea(null);
      setError(null);
      setWarningError(null);
      setPointError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
    const [warningResult, pointResult] = await Promise.all([
      fetchReviewedWarnings(selectedState, selectedLga, true, { force }),
      fetchVerifiedResponsePoints(selectedState, selectedLga, true, { force }),
    ]);
    if (currentRequest !== requestId.current) return;
    const resultArea = JSON.stringify([selectedState, selectedLga]);
    if (warningResult.data) { setWarnings(warningResult.data); setWarningArea(resultArea); }
    if (pointResult.data) { setResponsePoints(pointResult.data.responsePoints); setPointArea(resultArea); }
    else { setResponsePoints([]); setPointArea(resultArea); }
    setErrorArea(resultArea);
    setWarningError(warningResult.error?.message ?? (warningResult.data ? null : 'Source check unavailable'));
    setPointError(pointResult.error?.message ?? (pointResult.data ? null : 'Response points unavailable'));
    const nextError = warningResult.error ?? pointResult.error;
    if (nextError) setError(nextError.message);
    else if (!warningResult.data || !pointResult.data) setError('Reviewed information unavailable');
    setLoading(false);
    } catch {
      if (currentRequest !== requestId.current) return;
      setErrorArea(JSON.stringify([selectedState, selectedLga]));
      setWarningError('Source check unavailable');
      setPointError('Response points unavailable');
      setResponsePoints([]);
      setError('Source check unavailable');
      setLoading(false);
    }
  }, [selectedLga, selectedState]);

  useEffect(() => { void refresh(); return () => { requestId.current += 1; }; }, [refresh]);

  const value = useMemo(() => ({
    selectedState, selectedLga, setArea,
    warnings: warningArea === areaKey ? warnings : null,
    responsePoints: pointArea === areaKey ? responsePoints : [],
    loading, error: errorArea === areaKey ? error : null,
    warningError: errorArea === areaKey ? warningError : null, refresh,
    pointError: errorArea === areaKey ? pointError : null,
  }), [areaKey, error, errorArea, loading, pointArea, pointError, refresh, responsePoints, selectedLga, selectedState, setArea, warningArea, warningError, warnings]);

  return <CholeraPathwayContext.Provider value={value}>{children}</CholeraPathwayContext.Provider>;
}

export function useCholeraPathway() {
  const value = useContext(CholeraPathwayContext);
  if (!value) throw new Error('useCholeraPathway must be used within CholeraPathwayProvider.');
  return value;
}
