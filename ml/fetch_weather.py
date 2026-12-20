"""Pull daily climate history per state centroid from the NASA POWER API.

NASA POWER (https://power.larc.nasa.gov/) is free, keyless, global, and provides
daily agro-climatology back to 1981 — ideal ground truth for the climate
features that drive Lassa, cholera and malaria risk.

Parameters pulled (daily, point):
  T2M         - temperature at 2m (deg C)
  RH2M        - relative humidity at 2m (%)
  PRECTOTCORR - bias-corrected precipitation (mm/day)
  GWETTOP     - surface soil wetness (fraction 0-1; rodent/Lassa signal)
  GWETROOT    - root-zone soil wetness (fraction 0-1)

Output: data/weather_daily.csv with columns
[state, date, temp, humidity, precip, soil_top, soil_root].

`load_or_fetch(states, cache_path)` is the freshness-aware loader used by the
Lassa and cholera pipelines: it refreshes a cache when it is missing columns or
older than a few days (NASA POWER lags ~1-3 days), fetching only the missing
tail with a small overlap, and keeps the old cache if a refresh fails.
"""

from __future__ import annotations

import random
import sys
import time
from datetime import datetime
from pathlib import Path

import pandas as pd
import requests

from config import STATE_CENTROIDS, WEATHER_CSV, WEATHER_START, DATA_DIR

POWER_URL = "https://power.larc.nasa.gov/api/temporal/daily/point"
# NASA POWER parameter code -> our tidy column name.
PARAMS_MAP = {
    "T2M": "temp",
    "RH2M": "humidity",
    "PRECTOTCORR": "precip",
    "GWETTOP": "soil_top",
    "GWETROOT": "soil_root",
}
PARAMS = ",".join(PARAMS_MAP)
DATA_COLUMNS = list(PARAMS_MAP.values())
CACHE_DIR = DATA_DIR / "_weather_cache"
CACHE_DIR.mkdir(exist_ok=True)

# NASA POWER uses -999 as its fill/missing sentinel.
FILL = -999.0
# Refresh a cache when its newest day is older than this (POWER lags 1-3 days).
FRESH_DAYS = 4
OVERLAP_DAYS = 7  # re-fetch a week before the last cached day to catch revisions


def _end_date() -> str:
    return datetime.utcnow().strftime("%Y%m%d")


def _today() -> pd.Timestamp:
    return pd.Timestamp.utcnow().normalize().tz_localize(None)


def fetch_state(
    state: str,
    lat: float,
    lon: float,
    start: str,
    end: str,
    attempts: int = 4,
) -> pd.DataFrame:
    """Fetch one state's daily series. Returns tidy [state, date, temp, humidity, precip, ...]."""
    last_exc: Exception | None = None
    for attempt in range(attempts):
        try:
            resp = requests.get(
                POWER_URL,
                params={
                    "parameters": PARAMS,
                    "community": "AG",
                    "longitude": f"{lon}",
                    "latitude": f"{lat}",
                    "start": start,
                    "end": end,
                    "format": "JSON",
                },
                timeout=90,
            )
            if resp.status_code in {429, 500, 502, 503, 504} and attempt < attempts - 1:
                raise requests.HTTPError(f"HTTP {resp.status_code}", response=resp)
            resp.raise_for_status()
            block = resp.json()["properties"]["parameter"]
            break
        except (requests.RequestException, KeyError, ValueError) as exc:
            last_exc = exc
            if attempt >= attempts - 1:
                raise
            delay = 2.0 ** (attempt + 1)
            print(f"  ~ NASA POWER {state}: {type(exc).__name__} — retrying in {delay:.1f}s")
            time.sleep(delay + random.uniform(0, 0.5))
    else:  # pragma: no cover - loop always returns or raises
        raise last_exc or RuntimeError("NASA POWER fetch failed")

    frame = pd.DataFrame({out: block.get(src) for src, out in PARAMS_MAP.items()})
    if frame.empty:
        raise ValueError(f"NASA POWER returned no data for {state} ({start}-{end})")
    frame.index = pd.to_datetime(frame.index, format="%Y%m%d")
    frame = frame.apply(pd.to_numeric, errors="coerce").replace(FILL, pd.NA)
    frame.insert(0, "state", state)
    frame = frame.reset_index(names="date")
    return frame[["state", "date"] + DATA_COLUMNS]


def _needs_refresh(cur: pd.DataFrame, max_age_days: int) -> bool:
    if cur.empty or not set(DATA_COLUMNS).issubset(cur.columns):
        return True
    last = pd.to_datetime(cur["date"]).max()
    return (_today() - last).days > max_age_days


def _refresh_state(
    state: str,
    cache_file: Path,
    force: bool,
    max_age_days: int,
    end: str,
) -> tuple[pd.DataFrame, str]:
    cur = pd.DataFrame()
    if cache_file.exists() and not force:
        try:
            cur = pd.read_csv(cache_file, parse_dates=["date"])
        except Exception:  # noqa: BLE001 - corrupt cache -> refetch
            cur = pd.DataFrame()
    if not _needs_refresh(cur, max_age_days):
        return cur, "cached"

    lat, lon = STATE_CENTROIDS[state]
    if not cur.empty and set(DATA_COLUMNS).issubset(cur.columns):
        last = pd.to_datetime(cur["date"]).max()
        start = max(pd.Timestamp(WEATHER_START), last - pd.Timedelta(days=OVERLAP_DAYS)).strftime("%Y%m%d")
        try:
            fresh = fetch_state(state, lat, lon, start, end)
            merged = (
                pd.concat([cur, fresh], ignore_index=True)
                .drop_duplicates(["state", "date"], keep="last")
                .sort_values("date")
                .reset_index(drop=True)
            )
            merged.to_csv(cache_file, index=False)
            return merged, "refreshed"
        except Exception as exc:  # noqa: BLE001 - keep usable stale cache
            print(f"  ! {state}: refresh failed ({exc}); using cached data through {last.date()}",
                  file=sys.stderr)
            return cur, "stale-cache"

    fresh = fetch_state(state, lat, lon, WEATHER_START, end)
    fresh.to_csv(cache_file, index=False)
    time.sleep(0.4)  # be polite to the API
    return fresh, "fetched"


def load_or_fetch(
    states: list[str],
    cache_path: Path,
    force: bool = False,
    max_age_days: int = FRESH_DAYS,
) -> pd.DataFrame:
    """Return a fresh-enough climate table for `states` at `cache_path`.

    Uses the combined cache as-is when it has every requested state, every
    required column (incl. soil moisture), and a recent tail. Otherwise refreshes
    only stale/missing states incrementally and rewrites the cache atomically.
    """
    end = _end_date()
    existing = pd.DataFrame()
    if cache_path.exists() and not force:
        try:
            existing = pd.read_csv(cache_path, parse_dates=["date"])
        except Exception:  # noqa: BLE001
            existing = pd.DataFrame()

    has_schema = not existing.empty and set(DATA_COLUMNS).issubset(existing.columns)
    has_states = has_schema and set(states).issubset(set(existing["state"].unique()))
    if has_states:
        newest = existing.groupby("state")["date"].max()
        if all((_today() - d).days <= max_age_days for d in newest):
            return existing

    print(f"Refreshing climate cache {cache_path.name} for {len(states)} state(s) ...")
    frames: list[pd.DataFrame] = []
    for state in states:
        lat, lon = STATE_CENTROIDS[state]
        cur = existing[existing["state"] == state].copy() if has_schema else pd.DataFrame()
        if cur.empty:
            try:
                frames.append(fetch_state(state, lat, lon, WEATHER_START, end))
                time.sleep(0.4)
            except Exception as exc:  # noqa: BLE001 - report and continue
                print(f"  ! {state}: fetch failed ({exc})", file=sys.stderr)
            continue
        last = pd.to_datetime(cur["date"]).max()
        if (_today() - last).days <= max_age_days:
            frames.append(cur)
            continue
        start = max(pd.Timestamp(WEATHER_START), last - pd.Timedelta(days=OVERLAP_DAYS)).strftime("%Y%m%d")
        try:
            fresh = fetch_state(state, lat, lon, start, end)
            merged = (
                pd.concat([cur, fresh], ignore_index=True)
                .drop_duplicates(["state", "date"], keep="last")
                .sort_values("date")
                .reset_index(drop=True)
            )
            frames.append(merged)
            time.sleep(0.4)
        except Exception as exc:  # noqa: BLE001 - keep usable stale cache
            print(f"  ! {state}: refresh failed ({exc}); using cached data through {last.date()}",
                  file=sys.stderr)
            frames.append(cur)

    if not frames:
        raise SystemExit("No weather data fetched — check connectivity to NASA POWER.")

    combined = (
        pd.concat(frames, ignore_index=True)
        .drop_duplicates(["state", "date"], keep="last")
        .sort_values(["state", "date"])
        .reset_index(drop=True)
    )
    combined = combined[["state", "date"] + DATA_COLUMNS]
    tmp = cache_path.with_suffix(cache_path.suffix + ".tmp")
    combined.to_csv(tmp, index=False)
    tmp.replace(cache_path)
    print(f"Wrote {len(combined):,} rows across {combined['state'].nunique()} states -> {cache_path}")
    return combined


def fetch_all(start: str = WEATHER_START, force: bool = False) -> pd.DataFrame:
    end = _end_date()
    frames: list[pd.DataFrame] = []

    for i, state in enumerate(STATE_CENTROIDS, 1):
        cache = CACHE_DIR / f"{state.replace(' ', '_')}.csv"
        try:
            df, status = _refresh_state(state, cache, force, FRESH_DAYS, end)
            print(f"[{i:>2}/{len(STATE_CENTROIDS)}] {state:<12} {status} ({len(df)} rows)")
        except Exception as exc:  # noqa: BLE001 - report and continue
            print(f"[{i:>2}/{len(STATE_CENTROIDS)}] {state:<12} FAILED: {exc}", file=sys.stderr)
            continue
        frames.append(df)

    if not frames:
        raise SystemExit("No weather data fetched — check connectivity to NASA POWER.")

    combined = pd.concat(frames, ignore_index=True)
    combined = combined[["state", "date"] + DATA_COLUMNS]
    combined = combined.sort_values(["state", "date"]).reset_index(drop=True)
    combined.to_csv(WEATHER_CSV, index=False)
    print(f"\nWrote {len(combined):,} rows across {combined['state'].nunique()} states -> {WEATHER_CSV}")
    return combined


if __name__ == "__main__":
    fetch_all(force="--force" in sys.argv)
