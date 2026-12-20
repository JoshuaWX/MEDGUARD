"""Daily source watcher for Lassa sitreps (free, runs in GitHub Actions).

Decides whether a new NCDC Lassa report is available compared with the latest
forecast we have published, and alerts (non-zero exit) when the data has gone
stale. Outputs `new_data=true|false` for the workflow to conditionally run the
full forecast pipeline.

Sources checked (newest wins):
  - NCDC sitreps catalogue (cat=5)
  - ReliefWeb API fallback (needs RELIEFWEB_APPNAME)

Published cutoff is read from Supabase `forecast_log` (latest Lassa data_cutoff),
falling back to `risk_forecast` (forecast_period_start - 7 days) and finally to
local data/staging_lassa_national.csv when present.

Usage:
  python -m ingest.watch_sources
  python -m ingest.watch_sources --max-age-days 14 --today 2026-12-20
"""

from __future__ import annotations

import argparse
import csv
import os
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import requests

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from config import DATA_DIR, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_URL  # noqa: E402
from ingest.download_lassa_reports import discover, reliefweb_reports  # noqa: E402

STAGING = DATA_DIR / "staging_lassa_national.csv"
DEFAULT_MAX_AGE_DAYS = 14


def _monday(year: int, week: int) -> date:
    return date.fromisocalendar(year, week, 1)


def latest_source_report() -> tuple[date | None, str]:
    """Newest Lassa report date available from NCDC or ReliefWeb."""
    candidates: list[tuple[date, str]] = []
    try:
        rows = discover(5)
        for week, year, _ in rows[:10]:
            if year:
                candidates.append((_monday(int(year), int(week)), f"NCDC catalogue wk{week} {year}"))
    except Exception as exc:  # noqa: BLE001 - try the fallback
        print(f"  ! NCDC catalogue check failed: {type(exc).__name__}: {exc}")
    try:
        for r in reliefweb_reports(limit=15, disease="lassa"):
            candidates.append((_monday(r["year"], r["week"]), f"ReliefWeb wk{r['week']} {r['year']}"))
    except Exception as exc:  # noqa: BLE001
        print(f"  ! ReliefWeb check failed: {type(exc).__name__}: {exc}")
    if not candidates:
        return None, "none"
    best = max(candidates, key=lambda c: c[0])
    return best[0], best[1]


def _rest_get(path: str, params: dict) -> list | None:
    if not SUPABASE_URL or not SUPABASE_SERVICE_ROLE_KEY:
        return None
    try:
        resp = requests.get(
            f"{SUPABASE_URL}/rest/v1/{path}",
            params=params,
            headers={
                "apikey": SUPABASE_SERVICE_ROLE_KEY,
                "Authorization": f"Bearer {SUPABASE_SERVICE_ROLE_KEY}",
            },
            timeout=30,
        )
        if resp.status_code == 200:
            data = resp.json()
            return data if isinstance(data, list) else None
    except Exception as exc:  # noqa: BLE001
        print(f"  ~ Supabase {path} check failed: {type(exc).__name__}: {exc}")
    return None


def latest_published_cutoff() -> tuple[date | None, str]:
    """Latest data cutoff our published Lassa forecast was built from."""
    rows = _rest_get("forecast_log", {
        "select": "data_cutoff",
        "disease": "eq.lassa",
        "data_cutoff": "not.is.null",
        "order": "logged_at.desc",
        "limit": "1",
    })
    if rows:
        try:
            return date.fromisoformat(str(rows[0]["data_cutoff"])[:10]), "forecast_log"
        except ValueError:
            pass
    rows = _rest_get("risk_forecast", {
        "select": "forecast_period_start",
        "disease": "eq.lassa",
        "order": "generated_at.desc",
        "limit": "1",
    })
    if rows:
        try:
            period_start = date.fromisoformat(str(rows[0]["forecast_period_start"])[:10])
            return period_start - timedelta(days=7), "risk_forecast"
        except ValueError:
            pass
    if STAGING.exists():
        try:
            with STAGING.open(newline="", encoding="utf-8") as fh:
                last = None
                for row in csv.DictReader(fh):
                    if row.get("confirmed_week", "").strip():
                        last = row
                if last and last.get("date"):
                    return date.fromisoformat(last["date"][:10]), "local staging"
        except Exception:  # noqa: BLE001
            pass
    return None, "unknown"


def decide(
    latest_available: date,
    published_cutoff: date | None,
    today: date,
    max_age_days: int = DEFAULT_MAX_AGE_DAYS,
) -> tuple[str, str]:
    """Return (status, message) where status is 'new', 'stale', or 'ok'."""
    if published_cutoff is None or latest_available > published_cutoff:
        return "new", f"new report {latest_available} > published cutoff {published_cutoff}"
    age = (today - latest_available).days
    if age > max_age_days:
        return "stale", f"no newer report; latest {latest_available} is {age}d old (> {max_age_days}d)"
    return "ok", f"up to date; latest {latest_available} is {age}d old"


def _write_output(**kv: str) -> None:
    out = os.environ.get("GITHUB_OUTPUT")
    if not out:
        return
    try:
        with open(out, "a", encoding="utf-8") as fh:
            for k, v in kv.items():
                fh.write(f"{k}={v}\n")
    except OSError:
        pass


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--max-age-days", type=int, default=int(os.environ.get("MAX_DATA_AGE_DAYS", DEFAULT_MAX_AGE_DAYS)))
    ap.add_argument("--today", help="YYYY-MM-DD override (testing)")
    args = ap.parse_args()
    today = date.fromisoformat(args.today) if args.today else datetime.now(timezone.utc).date()

    latest, source = latest_source_report()
    if latest is None:
        print("::error::No Lassa sitrep source reachable (NCDC and ReliefWeb both failed).")
        _write_output(new_data="false", status="unreachable")
        return 1

    published, pub_source = latest_published_cutoff()
    status, msg = decide(latest, published, today, args.max_age_days)
    print(f"Latest source: {source} -> {latest}")
    print(f"Published cutoff: {published} ({pub_source})")
    print(f"Today: {today} | max age: {args.max_age_days}d")
    print(f"Status: {status} — {msg}")
    _write_output(
        new_data="true" if status == "new" else "false",
        status=status,
        latest_available=latest.isoformat(),
        published_cutoff=published.isoformat() if published else "",
    )
    if status == "stale":
        print(f"::error::Lassa data is stale: {msg}. Check NCDC/ReliefWeb and the downloader.")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
