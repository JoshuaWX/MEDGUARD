"""Prospective scorecard: compare PUBLISHED forecasts against what actually happened.

Reads the append-only `forecast_log` table (written by predict_and_write.upsert)
and evaluates Lassa forecasts whose 4-week outcome window is now complete using
the national weekly series in data/staging_lassa_national.csv.

This is the honest promotion gate for moving a seasonal forecast out of Research
Lab: retrospective backtests are not enough — we need to see logged forecasts
scored against outcomes that were unknown when they were published.

Usage:
  python prospective_scorecard.py
  python prospective_scorecard.py --min-date 2026-01-01
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import requests

from config import DATA_DIR, MODELS_DIR, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_URL

STAGING = DATA_DIR / "staging_lassa_national.csv"
THRESHOLDS = MODELS_DIR / "lassa_thresholds.json"
HORIZON_WEEKS = 4


def _fetch_log(disease: str) -> pd.DataFrame:
    if not SUPABASE_URL or not SUPABASE_SERVICE_ROLE_KEY:
        raise SystemExit("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set — see ml/.env.example.")
    resp = requests.get(
        f"{SUPABASE_URL}/rest/v1/forecast_log",
        params={
            "select": "logged_at,state,disease,model_version,forecast_period_start,"
                      "projected_risk_level,risk_score,probability,data_cutoff",
            "disease": f"eq.{disease}",
            "data_cutoff": "not.is.null",
            "order": "logged_at.asc",
            "limit": "5000",
        },
        headers={
            "apikey": SUPABASE_SERVICE_ROLE_KEY,
            "Authorization": f"Bearer {SUPABASE_SERVICE_ROLE_KEY}",
        },
        timeout=60,
    )
    if resp.status_code >= 300:
        print(f"forecast_log unavailable ({resp.status_code}: {resp.text[:200]}) — nothing to score yet.")
        return pd.DataFrame()
    data = resp.json()
    return pd.DataFrame(data if isinstance(data, list) else [])


def score_lassa(min_date: str | None = None) -> pd.DataFrame:
    if not STAGING.exists():
        print(f"{STAGING} not found — run the ingest step first.")
        return pd.DataFrame()
    log = _fetch_log("lassa")
    if log.empty:
        print("No logged Lassa forecasts yet.")
        return pd.DataFrame()

    log["data_cutoff"] = pd.to_datetime(log["data_cutoff"]).dt.normalize()
    if min_date:
        log = log[log["data_cutoff"] >= pd.Timestamp(min_date)]
    # One national probability per logged run: prefer explicit `probability`,
    # else the top-share state (Ondo) whose risk_score equals the national prob.
    log["probability"] = pd.to_numeric(log.get("probability"), errors="coerce")
    rows = []
    for (cutoff, version), g in log.groupby(["data_cutoff", "model_version"], sort=True):
        p = g["probability"].dropna()
        if p.empty:
            top = g.sort_values("risk_score", ascending=False).iloc[0]
            p = pd.Series([float(top["risk_score"])])
        rows.append({
            "data_cutoff": cutoff,
            "model_version": version,
            "probability": float(p.iloc[-1]),
            "logged_at": g["logged_at"].max(),
        })
    runs = pd.DataFrame(rows)
    if runs.empty:
        print("No usable logged probabilities yet.")
        return pd.DataFrame()

    thr_e = None
    if THRESHOLDS.exists():
        thr_e = json.loads(THRESHOLDS.read_text()).get("elevated_threshold")
    if thr_e is None:
        raise SystemExit(f"{THRESHOLDS} missing — run `lassa_pipeline.py build` first.")

    actual = pd.read_csv(STAGING, parse_dates=["date"])
    actual = actual[["date", "confirmed_week"]].dropna()
    actual["date"] = actual["date"].dt.to_period("W").dt.start_time
    weekly = actual.set_index("date")["confirmed_week"].astype(float).sort_index()

    out = []
    for _, r in runs.iterrows():
        cutoff = pd.Timestamp(r["data_cutoff"])
        # Target window = next HORIZON_WEEKS weeks after the cutoff week.
        window_dates = [cutoff + pd.Timedelta(weeks=k) for k in range(1, HORIZON_WEEKS + 1)]
        vals = [weekly.get(d) for d in window_dates]
        if any(v is None or np.isnan(v) for v in vals):
            continue  # outcome window not complete yet
        actual_mean = float(np.mean(vals))
        outcome = 1.0 if actual_mean >= thr_e else 0.0
        out.append({
            "data_cutoff": cutoff.date().isoformat(),
            "model_version": r["model_version"],
            "probability": round(float(r["probability"]), 4),
            "actual_mean_weekly": round(actual_mean, 2),
            "actual_elevated": int(outcome),
            "brier": round((float(r["probability"]) - outcome) ** 2, 4),
        })

    result = pd.DataFrame(out)
    if result.empty:
        print(f"Logged {len(runs)} run(s); no outcome window is complete yet "
              f"(need {HORIZON_WEEKS} weeks of NCDC data after each cutoff).")
        return result

    print(f"Prospective Lassa scorecard — {len(result)} completed forecast(s)")
    print(result.to_string(index=False))
    brier = float(result["brier"].mean())
    acc = float((result["probability"] >= 0.5).astype(int).eq(result["actual_elevated"]).mean())
    print(f"\nMean Brier: {brier:.3f} | Accuracy@0.5: {acc*100:.0f}% "
          f"| elevated base rate: {result['actual_elevated'].mean()*100:.0f}%")
    print("Promotion note: keep in Research Lab until >= 12 completed weekly forecasts "
          "and prospective Brier beats the seasonal baseline.")
    return result


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--min-date", default=None)
    args = ap.parse_args()
    score_lassa(min_date=args.min_date)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
