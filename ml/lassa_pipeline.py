"""National Lassa fever forecaster with per-state apportionment.

WHY THIS IS SEPARATE FROM THE (state-level) malaria pipeline:
  NCDC Lassa sitreps give NATIONAL weekly counts in machine-readable form (the
  per-state breakdown in Table 3 is an image; page 1 DOES state the top-5 state
  shares in text, which we parse for apportionment). So we model Lassa NATIONALLY
  and apportion the national risk onto the endemic states using the latest
  report's state shares (falling back to config.LASSA_STATE_SHARES).

Climate pairing: Lassa is a dry-season, rodent-driven disease concentrated in a
few states, so we pair the national target with a SHARE-WEIGHTED average of the
endemic states' climate (not a whole-country mean). Features include NASA POWER
soil wetness (GWETTOP/GWETROOT — the top predictor in recent state-level Lassa
studies), climate anomalies vs the same-week-of-year normal, and recent cases.

Honest evaluation: rolling-origin walk-forward validation. Each fold recomputes
the elevated/high thresholds from TRAINING rows only (no future leakage) and
compares XGBoost (Platt-calibrated), logistic regression and a smoothed seasonal
climatology baseline on Brier score, PR-AUC, calibration (ECE) and lead time.

Subcommands:
  python lassa_pipeline.py build              # -> data/features_lassa.csv
  python lassa_pipeline.py train              # -> models/lassa_v2.joblib + metrics_lassa.json
  python lassa_pipeline.py backtest           # -> data/lassa_backtest_tier.csv + scorecard
  python lassa_pipeline.py predict --dry-run  # apportioned per-state rows (no write)
  python lassa_pipeline.py predict            # upsert into risk_forecast (needs ml/.env)
"""

from __future__ import annotations

import argparse
import json
from datetime import datetime, timedelta, timezone

import numpy as np
import pandas as pd

from config import (
    DATA_DIR,
    FORECAST_HORIZON_DAYS,
    LAG_PERIODS,
    LASSA_ENDEMIC_STATES,
    LASSA_STATE_SHARES,
    MODELS_DIR,
    ROLLING_WINDOWS,
    STATE_CENTROIDS,
    WEATHER_CSV,
    WEATHER_START,
    normalize_state,
)

LASSA_NATIONAL = DATA_DIR / "staging_lassa_national.csv"
STATE_SHARES_CSV = DATA_DIR / "lassa_state_shares.csv"
FEATURES = DATA_DIR / "features_lassa.csv"
MODEL_PATH = MODELS_DIR / "lassa_v2.joblib"
METRICS = MODELS_DIR / "metrics_lassa.json"
THRESHOLDS = MODELS_DIR / "lassa_thresholds.json"
BACKTEST_OUT = DATA_DIR / "lassa_backtest_tier.csv"
MODEL_VERSION = "lassa_v2"

HORIZON_WEEKS = max(1, round(FORECAST_HORIZON_DAYS / 7))
CLIMATE = ["temp", "humidity", "precip", "soil_top", "soil_root"]
CLIMATE_AGG = {
    "temp": "mean",
    "humidity": "mean",
    "precip": "sum",
    "soil_top": "mean",
    "soil_root": "mean",
}
LEVELS = ["low", "moderate", "elevated", "high"]
# Tier thresholds (quantiles of the smoothed forward target): elevated >= p70, high >= p90.
ELEVATED_Q = 0.70
HIGH_Q = 0.90
MIN_STATE_SHARE = 0.005
# Data older than this (days) is flagged; once the forecast window itself has
# passed the model refuses to publish (a stale projection must not look current).
FRESH_WARN_DAYS = 14
CANDIDATES = ("xgboost", "logistic")


# ---------------------------------------------------------------- build -------
ENDEMIC_CACHE = DATA_DIR / "_endemic_weather.csv"


def _endemic_weekly_climate() -> pd.DataFrame:
    """Share-weighted weekly climate across the Lassa-endemic states (fresh)."""
    from fetch_weather import load_or_fetch

    daily = load_or_fetch(LASSA_ENDEMIC_STATES, ENDEMIC_CACHE)
    daily = daily[daily["state"].isin(LASSA_ENDEMIC_STATES)].copy()
    if daily.empty:
        raise SystemExit("No endemic-state climate rows — check NASA POWER connectivity.")

    daily["date"] = pd.to_datetime(daily["date"])
    weights = {s: LASSA_STATE_SHARES[s] for s in daily["state"].unique()}
    wsum = sum(weights.values())

    # Weekly per state (precip summed, others averaged), then share-weighted mean.
    out = []
    for s, g in daily.set_index("date").groupby("state"):
        wk = g.resample("W").agg(CLIMATE_AGG)
        wk["w"] = weights[s] / wsum
        out.append(wk.reset_index().assign(state=s))
    allw = pd.concat(out, ignore_index=True)
    for c in CLIMATE:
        allw[c] = allw[c] * allw["w"]
    grp = allw.groupby("date")
    agg = grp[CLIMATE].sum().div(grp["w"].sum(), axis=0).reset_index()
    agg["date"] = agg["date"].dt.to_period("W").dt.start_time

    # Drop a partial trailing week (resample labels it by its Sunday end date).
    max_date = daily["date"].max()
    agg = agg[agg["date"] + pd.Timedelta(days=6) <= max_date].reset_index(drop=True)
    return agg


def _target_mid_week(dates: pd.Series) -> pd.Series:
    """Week-of-year of the midpoint of the target window (weeks t+1 .. t+H)."""
    mid = dates + pd.Timedelta(weeks=(HORIZON_WEEKS + 1) / 2)
    return mid.dt.isocalendar().week.astype(int)


def build() -> pd.DataFrame:
    if not LASSA_NATIONAL.exists():
        raise SystemExit(f"{LASSA_NATIONAL} not found — run ingest/ncdc_lassa_pdf.py first.")
    lassa = pd.read_csv(LASSA_NATIONAL, parse_dates=["date"])
    lassa = lassa[["date", "confirmed_week"]].dropna().sort_values("date")
    lassa["date"] = lassa["date"].dt.to_period("W").dt.start_time

    climate = _endemic_weekly_climate()
    df = lassa.merge(climate, on="date", how="inner").sort_values("date").reset_index(drop=True)

    # Lagged climate + rolling means (dry-season/rodent lag can be long).
    for col in CLIMATE:
        for lag in LAG_PERIODS:
            df[f"{col}_lag_{lag}"] = df[col].shift(lag)
        for win in ROLLING_WINDOWS:
            df[f"{col}_roll_{win}"] = df[col].shift(1).rolling(win).mean()

    # Climate anomalies vs the same-week-of-year normal from PRIOR years only
    # (shift(1) inside each week-of-year group -> no future leakage).
    wk = df["date"].dt.isocalendar().week.astype(int)
    for col in CLIMATE:
        prior = df.groupby(wk)[col].transform(lambda s: s.shift(1).expanding(min_periods=2).mean())
        df[f"{col}_anom"] = df[col] - prior

    # Seasonality + recent-case memory.
    df["season_sin"] = np.sin(2 * np.pi * wk / 52)
    df["season_cos"] = np.cos(2 * np.pi * wk / 52)
    for lag in (1, 2, 3, 4):
        df[f"cases_lag_{lag}"] = df["confirmed_week"].shift(lag)
    df["cases_roll_4"] = df["confirmed_week"].shift(1).rolling(4).mean()
    df["cases_roll_8"] = df["confirmed_week"].shift(1).rolling(8).mean()

    # Regression target (kept for reference): confirmed HORIZON weeks ahead.
    df["target"] = df["confirmed_week"].shift(-HORIZON_WEEKS)

    # TIER target: mean weekly confirmed over the NEXT HORIZON weeks (weeks t+1..t+H),
    # bucketed against the national historical distribution (elevated >= p70, high >= p90).
    fwd = df["confirmed_week"].rolling(HORIZON_WEEKS).mean().shift(-HORIZON_WEEKS)
    df["target_mean"] = fwd
    thr_e = float(fwd.dropna().quantile(ELEVATED_Q))
    thr_h = float(fwd.dropna().quantile(HIGH_Q))
    tier = np.select([fwd >= thr_h, fwd >= thr_e], [2, 1], default=0).astype(float)
    tier[fwd.isna().to_numpy()] = np.nan
    df["target_tier"] = tier
    df["elevated_bin"] = np.where(fwd.isna(), np.nan, (fwd >= thr_e).astype(float))
    df["high_bin"] = np.where(fwd.isna(), np.nan, (fwd >= thr_h).astype(float))

    df.to_csv(FEATURES, index=False)
    THRESHOLDS.write_text(json.dumps({
        "model_version": MODEL_VERSION,
        "target": f"mean weekly confirmed Lassa cases over weeks t+1..t+{HORIZON_WEEKS}",
        "elevated_quantile": ELEVATED_Q,
        "high_quantile": HIGH_Q,
        "elevated_threshold": round(thr_e, 2),
        "high_threshold": round(thr_h, 2),
        "computed_from": f"{df['date'].min().date()}..{df['date'].max().date()}",
        "note": "Training/prediction thresholds; walk-forward folds recompute thresholds from training rows only.",
    }, indent=2))
    print(f"Wrote {len(df)} weekly rows -> {FEATURES} "
          f"(horizon={HORIZON_WEEKS}w; elevated>={thr_e:.1f}/wk, high>={thr_h:.1f}/wk; "
          f"trainable={int(df['elevated_bin'].notna().sum())}, "
          f"elevated weeks={int(np.nansum(df['elevated_bin']))})")
    return df


# ---------------------------------------------------------------- models ------
def _feature_cols(df: pd.DataFrame) -> list[str]:
    drop = {
        "date", "confirmed_week", "target", "target_mean", "target_tier",
        "elevated_bin", "high_bin",
    }
    return [c for c in df.columns if c not in drop]


def _season_prob(
    train: pd.DataFrame,
    test: pd.DataFrame,
    y_train: pd.Series,
    smoothing: int = 3,
) -> np.ndarray:
    """Seasonal baseline P(elevated): smoothed historical elevated-rate by the
    week-of-year of the target window, learned from training rows only."""
    tb = pd.DataFrame({
        "wk": _target_mid_week(train["date"]).to_numpy(),
        "y": np.asarray(y_train, dtype=float),
    })
    by_wk = tb.groupby("wk")["y"].mean()
    if smoothing and smoothing > 1:
        grid = by_wk.reindex(range(1, 53))
        ext = pd.concat([grid.iloc[-1:], grid, grid.iloc[:1]])
        sm = ext.rolling(smoothing, center=True, min_periods=1).mean().iloc[1:-1]
        by_wk = sm.dropna()
    gmean = float(tb["y"].mean())
    test_wk = _target_mid_week(test["date"])
    return test_wk.map(by_wk).fillna(gmean).to_numpy()


def _xgb_base():
    from xgboost import XGBClassifier
    return XGBClassifier(
        n_estimators=300, max_depth=3, learning_rate=0.05,
        subsample=0.85, colsample_bytree=0.85, min_child_weight=2,
        reg_lambda=1.0, random_state=42, n_jobs=4, eval_metric="logloss",
    )


def _xgb_calibrated():
    """XGBoost with Platt (sigmoid) calibration fitted on time-ordered folds."""
    from sklearn.calibration import CalibratedClassifierCV
    from sklearn.model_selection import TimeSeriesSplit
    return CalibratedClassifierCV(_xgb_base(), method="sigmoid", cv=TimeSeriesSplit(n_splits=3))


def _logit_pipeline():
    from sklearn.impute import SimpleImputer
    from sklearn.linear_model import LogisticRegression
    from sklearn.pipeline import Pipeline
    from sklearn.preprocessing import StandardScaler
    return Pipeline([
        ("impute", SimpleImputer(strategy="median")),
        ("scale", StandardScaler()),
        ("clf", LogisticRegression(C=0.5, max_iter=2000)),
    ])


def _fit_predict(name: str, tr: pd.DataFrame, te: pd.DataFrame, feats: list[str], y_tr: pd.Series) -> np.ndarray:
    if name == "xgboost":
        try:
            clf = _xgb_calibrated()
            clf.fit(tr[feats], y_tr)
            return clf.predict_proba(te[feats])[:, 1]
        except Exception as exc:  # noqa: BLE001 - fall back to uncalibrated model
            print(f"  ! calibration failed ({type(exc).__name__}: {exc}); using uncalibrated XGBoost")
            clf = _xgb_base()
            clf.fit(tr[feats], y_tr)
            return clf.predict_proba(te[feats])[:, 1]
    if name == "logistic":
        import warnings
        clf = _logit_pipeline()
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", FutureWarning)
            clf.fit(tr[feats], y_tr)
        return clf.predict_proba(te[feats])[:, 1]
    raise ValueError(name)


def _fold_thresholds(tr: pd.DataFrame) -> tuple[float, float]:
    """Elevated/high thresholds from TRAINING rows' observed targets only."""
    fwd = tr["target_mean"].dropna()
    return float(fwd.quantile(ELEVATED_Q)), float(fwd.quantile(HIGH_Q))


def _walk_forward(df: pd.DataFrame, feats: list[str], step: int = 8) -> pd.DataFrame:
    """Rolling-origin validation: retrain every `step` weeks on all prior rows,
    predict the next block. Labels for each fold use fold-train thresholds only."""
    data = df.dropna(subset=["target_mean"]).sort_values("date").reset_index(drop=True)
    n = len(data)
    start = max(80, n // 3)
    preds: list[dict] = []
    i = start
    while i < n:
        tr = data.iloc[:i]
        te = data.iloc[i:i + step]
        thr_e, _ = _fold_thresholds(tr)
        y_tr = (tr["target_mean"] >= thr_e).astype(int)
        y_te = (te["target_mean"] >= thr_e).astype(int)
        if y_tr.nunique() < 2:
            i += step
            continue
        pb = _season_prob(tr, te, y_tr)
        px = _fit_predict("xgboost", tr, te, feats, y_tr)
        pl = _fit_predict("logistic", tr, te, feats, y_tr)
        for j, (_, row) in enumerate(te.iterrows()):
            preds.append({
                "date": row["date"].date().isoformat(),
                "actual_elevated": int(y_te.iloc[j]),
                "confirmed_week": float(row["confirmed_week"]),
                "xgb_prob": round(float(px[j]), 4),
                "logistic_prob": round(float(pl[j]), 4),
                "baseline_prob": round(float(pb[j]), 4),
                "fold_thr_e": round(thr_e, 2),
            })
        i += step
    return pd.DataFrame(preds)


# ---------------------------------------------------------------- metrics -----
def _auc(y, p) -> float | None:
    from sklearn.metrics import roc_auc_score
    return float(roc_auc_score(y, p)) if len(set(y)) > 1 else None


def _pr_auc(y, p) -> float | None:
    from sklearn.metrics import average_precision_score
    return float(average_precision_score(y, p)) if len(set(y)) > 1 else None


def _brier(y, p) -> float:
    from sklearn.metrics import brier_score_loss
    return float(brier_score_loss(y, p))


def _ece(y, p, bins: int = 10) -> float:
    y = np.asarray(y, dtype=float)
    p = np.asarray(p, dtype=float)
    edges = np.linspace(0.0, 1.0, bins + 1)
    total = len(y)
    if total == 0:
        return 0.0
    ece = 0.0
    for lo, hi in zip(edges[:-1], edges[1:]):
        mask = (p >= lo) & (p < hi if hi < 1.0 else p <= hi)
        if mask.any():
            ece += (mask.sum() / total) * abs(float(p[mask].mean()) - float(y[mask].mean()))
    return float(ece)


def _calibration_table(y, p, bins: int = 5) -> list[dict]:
    y = np.asarray(y, dtype=float)
    p = np.asarray(p, dtype=float)
    edges = np.linspace(0.0, 1.0, bins + 1)
    out = []
    for lo, hi in zip(edges[:-1], edges[1:]):
        mask = (p >= lo) & (p < hi if hi < 1.0 else p <= hi)
        if mask.any():
            out.append({
                "bin": f"{lo:.1f}-{hi:.1f}",
                "n": int(mask.sum()),
                "predicted": round(float(p[mask].mean()), 3),
                "actual": round(float(y[mask].mean()), 3),
            })
    return out


def _precision_recall(y, p, thresholds=(0.3, 0.5, 0.7)) -> dict[str, dict]:
    from sklearn.metrics import precision_score, recall_score
    out = {}
    for t in thresholds:
        flag = (np.asarray(p) >= t).astype(int)
        out[f"{t:.1f}"] = {
            "flagged_weeks": int(flag.sum()),
            "precision": round(float(precision_score(y, flag, zero_division=0)), 3),
            "recall": round(float(recall_score(y, flag, zero_division=0)), 3),
        }
    return out


def _per_year(bt: pd.DataFrame, y, p) -> list[dict]:
    years = pd.to_datetime(bt["date"]).dt.year
    out = []
    for yr in sorted(years.unique()):
        mask = (years == yr).to_numpy()
        if mask.sum() == 0 or len(set(np.asarray(y)[mask])) < 2:
            continue
        out.append({
            "year": int(yr), "n": int(mask.sum()),
            "auc": round(_auc(np.asarray(y)[mask], np.asarray(p)[mask]), 3),
            "brier": round(_brier(np.asarray(y)[mask], np.asarray(p)[mask]), 3),
        })
    return out


def _episodes(bt: pd.DataFrame, prob_col: str, flag: float = 0.5, min_len: int = 4, lookback: int = 8) -> list[dict]:
    """Sustained elevated episodes (>= min_len consecutive elevated-label weeks)
    and whether the model flagged them, coverage, and how many weeks before the
    case peak the first flag appeared (early-warning lead time)."""
    y = bt["actual_elevated"].to_numpy()
    p = bt[prob_col].to_numpy()
    dates = bt["date"].to_numpy()
    cases = bt["confirmed_week"].to_numpy() if "confirmed_week" in bt else np.zeros(len(y))
    out = []
    i = 0
    while i < len(y):
        if y[i] == 1:
            j = i
            while j < len(y) and y[j] == 1:
                j += 1
            if j - i >= min_len:
                first_flag = None
                for k in range(max(0, i - lookback), j):
                    if p[k] >= flag:
                        first_flag = k
                        break
                peak_idx = int(i + np.nanargmax(cases[i:j])) if j > i else i
                lead_to_peak = max(0, peak_idx - first_flag) if first_flag is not None else 0
                out.append({
                    "start": str(dates[i]), "end": str(dates[j - 1]), "weeks": int(j - i),
                    "caught": bool((p[i:j] >= flag).any()),
                    "flagged_fraction": round(float((p[i:j] >= flag).mean()), 2),
                    "first_flag": str(dates[first_flag]) if first_flag is not None else None,
                    "lead_to_peak_weeks": int(lead_to_peak),
                })
            i = j
        else:
            i += 1
    return out


def _candidate_metrics(bt: pd.DataFrame, col: str) -> dict:
    from sklearn.metrics import accuracy_score, precision_score, recall_score
    y = bt["actual_elevated"].to_numpy()
    p = bt[col].to_numpy()
    flag = (p >= 0.5).astype(int)
    return {
        "roc_auc": round(_auc(y, p), 3),
        "pr_auc": round(_pr_auc(y, p), 3),
        "brier": round(_brier(y, p), 3),
        "accuracy": round(float(accuracy_score(y, flag)), 3),
        "precision": round(float(precision_score(y, flag, zero_division=0)), 3),
        "recall": round(float(recall_score(y, flag, zero_division=0)), 3),
        "ece": round(_ece(y, p), 3),
        "calibration": _calibration_table(y, p),
        "precision_recall": _precision_recall(y, p),
    }


def _scorecard(bt: pd.DataFrame) -> dict:
    y = bt["actual_elevated"].to_numpy()
    metrics = {
        "n_weeks": int(len(bt)),
        "elevated_rate": round(float(y.mean()), 3),
        "test_start": str(bt["date"].min()),
        "test_end": str(bt["date"].max()),
        "candidates": {
            "xgboost": _candidate_metrics(bt, "xgb_prob"),
            "logistic": _candidate_metrics(bt, "logistic_prob"),
            "baseline": _candidate_metrics(bt, "baseline_prob"),
        },
        "per_year": {
            "xgboost": _per_year(bt, y, bt["xgb_prob"].to_numpy()),
            "logistic": _per_year(bt, y, bt["logistic_prob"].to_numpy()),
            "baseline": _per_year(bt, y, bt["baseline_prob"].to_numpy()),
        },
    }
    return metrics


def _pick_winner(metrics: dict) -> tuple[str, float]:
    cands = metrics["candidates"]
    base_brier = cands["baseline"]["brier"]
    best_name = min(CANDIDATES, key=lambda c: cands[c]["brier"])
    best_brier = cands[best_name]["brier"]
    if best_brier < base_brier:
        return best_name, 1.0 - best_brier / base_brier
    return "baseline", 0.0


# ---------------------------------------------------------------- train -------
def train() -> None:
    if not FEATURES.exists():
        raise SystemExit(f"{FEATURES} not found — run `build` first.")
    df = pd.read_csv(FEATURES, parse_dates=["date"]).sort_values("date").reset_index(drop=True)
    data = df.dropna(subset=["target_mean"]).reset_index(drop=True)
    if len(data) < 100:
        raise SystemExit(f"Only {len(data)} trainable weeks — too thin. Gather more reports.")
    try:
        import xgboost  # noqa: F401
    except ImportError:
        raise SystemExit("xgboost not installed — pip install -r requirements.txt")

    feats = _feature_cols(df)
    bt = _walk_forward(df, feats)
    metrics = _scorecard(bt)
    winner, brier_skill = _pick_winner(metrics)
    bt.to_csv(BACKTEST_OUT, index=False)

    thr_e = float(data["target_mean"].quantile(ELEVATED_Q))
    thr_h = float(data["target_mean"].quantile(HIGH_Q))
    y_all = (data["target_mean"] >= thr_e).astype(int)
    medians = data[feats].median().to_dict()
    importances: dict[str, float] = {}

    if winner == "xgboost":
        import joblib
        model = _xgb_calibrated()
        try:
            model.fit(data[feats], y_all)
            calibrated = True
        except Exception as exc:  # noqa: BLE001
            print(f"  ! final calibration failed ({type(exc).__name__}: {exc}); using uncalibrated XGBoost")
            model = _xgb_base()
            model.fit(data[feats], y_all)
            calibrated = False
        raw = _xgb_base()
        raw.fit(data[feats], y_all)
        importances = dict(sorted(zip(feats, map(float, raw.feature_importances_)),
                                  key=lambda kv: kv[1], reverse=True))
        joblib.dump({
            "model": model, "features": feats, "medians": medians, "task": "tier",
            "calibrated": calibrated, "model_version": MODEL_VERSION,
            "thresholds": {"elevated": thr_e, "high": thr_h},
            "data_cutoff": data["date"].max().date().isoformat(),
        }, MODEL_PATH)
        print(f"Saved calibrated classifier -> {MODEL_PATH}")
    elif winner == "logistic":
        import joblib
        import warnings
        model = _logit_pipeline()
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", FutureWarning)
            model.fit(data[feats], y_all)
        coefs = np.abs(model.named_steps["clf"].coef_[0])
        importances = dict(sorted(zip(feats, map(float, coefs)), key=lambda kv: kv[1], reverse=True))
        joblib.dump({
            "model": model, "features": feats, "medians": medians, "task": "tier",
            "calibrated": True, "model_version": MODEL_VERSION,
            "thresholds": {"elevated": thr_e, "high": thr_h},
            "data_cutoff": data["date"].max().date().isoformat(),
        }, MODEL_PATH)
        print(f"Saved logistic model -> {MODEL_PATH}")
    else:
        if MODEL_PATH.exists():
            MODEL_PATH.unlink()
        print("Seasonal baseline wins — no ML model shipped.")

    win_metrics = metrics["candidates"][winner if winner != "baseline" else "baseline"]
    win_col = {"xgboost": "xgb_prob", "logistic": "logistic_prob", "baseline": "baseline_prob"}[winner]
    payload = {
        "model_version": MODEL_VERSION,
        "task": "tier",
        "target": f"mean weekly confirmed Lassa cases over weeks t+1..t+{HORIZON_WEEKS}",
        "winner": winner,
        "brier_skill_vs_baseline": round(float(brier_skill), 3),
        "n_rows": int(len(data)),
        "n_features": len(feats),
        "elevated_rate": round(float(y_all.mean()), 3),
        "thresholds": {"elevated": round(thr_e, 2), "high": round(thr_h, 2)},
        "data_cutoff": df.loc[df["confirmed_week"].notna(), "date"].max().date().isoformat(),
        "roc_auc": win_metrics["roc_auc"],
        "pr_auc": win_metrics["pr_auc"],
        "brier": win_metrics["brier"],
        "ece": win_metrics["ece"],
        "accuracy": win_metrics["accuracy"],
        "precision": win_metrics["precision"],
        "recall": win_metrics["recall"],
        "calibration": win_metrics["calibration"],
        "precision_recall": win_metrics["precision_recall"],
        "per_year": metrics["per_year"][winner],
        "episodes": _episodes(bt, win_col),
        "walk_forward": metrics,
        "top_features": dict(list(importances.items())[:15]),
    }
    METRICS.write_text(json.dumps(payload, indent=2))
    print(f"\nWalk-forward winner: {winner} (Brier skill vs baseline={brier_skill:.2f})")
    for name in ("xgboost", "logistic", "baseline"):
        c = metrics["candidates"][name]
        print(f"  {name:<9} AUC={c['roc_auc']:.2f} PR-AUC={c['pr_auc']:.2f} "
              f"Brier={c['brier']:.3f} ECE={c['ece']:.3f} "
              f"P@0.5={c['precision']:.0%} R@0.5={c['recall']:.0%}")
    print(f"Wrote {METRICS}")


# -------------------------------------------------------------- predict -------
def _drivers() -> list[str]:
    if not METRICS.exists():
        return []
    top = json.loads(METRICS.read_text()).get("top_features", {})
    pretty = {
        "precip": "rainfall", "temp": "temperature", "humidity": "humidity",
        "soil": "soil moisture", "cases": "recent cases", "season": "seasonal pattern",
    }
    names: list[str] = []
    for f in list(top)[:6]:
        label = pretty.get(f.split("_")[0], f.split("_")[0])
        if label not in names:
            names.append(label)
    return names[:3]


def _level_from_prob(p: float) -> str:
    """Map calibrated P(next window is elevated) to the app's 4 display levels."""
    if p >= 0.75:
        return "high"
    if p >= 0.5:
        return "elevated"
    if p >= 0.25:
        return "moderate"
    return "low"


def _step_down(level: str, steps: int) -> str:
    i = max(0, LEVELS.index(level) - steps)
    return LEVELS[i]


def _confidence(age_days: int) -> float:
    """Honest confidence (0-1): calibration × skill vs baseline × data freshness.

    Replaces the old `clip(AUC, 0.4, 0.9)` which presented discrimination as
    '90% confidence'. A stale forecast decays; baseline fallback is 0.45.
    """
    if not METRICS.exists():
        return 0.45
    m = json.loads(METRICS.read_text())
    if m.get("winner") == "baseline":
        return 0.45
    ece, bss = m.get("ece"), m.get("brier_skill_vs_baseline")
    if not isinstance(ece, (int, float)) or not isinstance(bss, (int, float)):
        return 0.5
    reliability = float(np.clip(1.0 - ece, 0.0, 1.0))
    skill = float(np.clip(0.5 + 0.5 * bss, 0.0, 1.0))
    freshness = float(np.clip(1.0 - max(0, age_days - 7) / 28.0, 0.5, 1.0))
    return round(float(np.clip((0.5 * reliability + 0.5 * skill) * freshness, 0.3, 0.85)), 2)


def _current_state_shares() -> dict[str, float]:
    """Latest NCDC report's state shares (from ingest) + residual spread over the
    other historically-endemic states in config.LASSA_STATE_SHARES."""
    base = dict(LASSA_STATE_SHARES)
    if STATE_SHARES_CSV.exists():
        try:
            share_df = pd.read_csv(STATE_SHARES_CSV)
            parsed = {
                normalize_state(str(s)): float(v)
                for s, v in zip(share_df["state"], share_df["share"])
                if normalize_state(str(s))
            }
            parsed = {k: v for k, v in parsed.items() if v > 0}
        except Exception:  # noqa: BLE001
            parsed = {}
        if parsed and 0.2 <= sum(parsed.values()) <= 1.02:
            shares = dict(parsed)
            residual = max(0.0, 1.0 - sum(parsed.values()))
            others = {s: w for s, w in base.items() if s not in parsed}
            osum = sum(others.values())
            if residual > 0 and osum > 0:
                for s, w in others.items():
                    shares[s] = residual * w / osum
            return shares
    return base


def _national_prob(df: pd.DataFrame) -> tuple[float, str, pd.Series]:
    """P(next window elevated) as of the LAST OBSERVED week (not a weather-only
    row with NaN case features), plus model version and that row."""
    observed = df[df["confirmed_week"].notna()].sort_values("date")
    if observed.empty:
        raise SystemExit("No observed Lassa weeks in features — cannot predict.")
    latest = observed.iloc[-1]
    if MODEL_PATH.exists():
        import joblib
        b = joblib.load(MODEL_PATH)
        x = pd.DataFrame([latest[b["features"]]])
        if "medians" in b:
            x = x.fillna(pd.Series(b["medians"]))
        return float(b["model"].predict_proba(x)[0, 1]), b.get("model_version", MODEL_VERSION), latest
    # Fallback: smoothed seasonal baseline.
    hist = df[df["target_mean"].notna()].copy()
    if hist.empty:
        raise SystemExit("No labelled history for seasonal baseline.")
    hist_wk = _target_mid_week(hist["date"])
    by_wk = hist.groupby(hist_wk)["elevated_bin"].mean()
    target_wk = int(_target_mid_week(pd.Series([latest["date"]])).iloc[0])
    prob = float(by_wk.get(target_wk, float(hist["elevated_bin"].mean())))
    return prob, "seasonal_baseline", latest


def forecast_window(data_as_of: pd.Timestamp) -> tuple[str, str, datetime]:
    """Forecast window anchored to the data cutoff (not wall-clock 'now').

    Target = weeks t+1 .. t+H. period_start = Monday of week t+1; valid_until =
    Monday 00:00 UTC after week t+H (exclusive upper bound used by RLS `.gt`).
    """
    period_start = (data_as_of + timedelta(days=7)).date().isoformat()
    end_dt = (data_as_of + timedelta(weeks=HORIZON_WEEKS + 1)).to_pydatetime()
    end_dt = end_dt.replace(tzinfo=timezone.utc)
    valid_until = end_dt.strftime("%Y-%m-%dT%H:%M:%S+00:00")
    return period_start, valid_until, end_dt


def predict(dry_run: bool, allow_stale: bool = False) -> None:
    if not FEATURES.exists():
        raise SystemExit(f"{FEATURES} not found — run `build` first.")
    df = pd.read_csv(FEATURES, parse_dates=["date"]).sort_values("date").reset_index(drop=True)

    prob, source_version, latest = _national_prob(df)
    data_as_of = pd.Timestamp(latest["date"])
    period_start, valid_until, end_dt = forecast_window(data_as_of)
    now = datetime.now(timezone.utc)
    age_days = max(0, (now.date() - data_as_of.date()).days)
    stale = now >= end_dt

    print(f"Data cutoff: NCDC Epi Week {int(data_as_of.isocalendar().week)} "
          f"({data_as_of.date()}); age={age_days}d; window={period_start} -> {valid_until}")
    if age_days > FRESH_WARN_DAYS:
        print(f"  ! data is {age_days} days old (NCDC publishes weekly; check for newer sitreps)")
    if stale:
        msg = (f"Refusing to publish a stale Lassa forecast: the forecast window ended at "
               f"{valid_until} (data cutoff {data_as_of.date()}). Download/parse newer NCDC sitreps first.")
        if dry_run or allow_stale:
            print(f"  ! STALE: {msg}")
        else:
            raise SystemExit(msg)

    national_level = _level_from_prob(prob)
    drivers = _drivers()
    confidence = _confidence(age_days)
    shares = _current_state_shares()
    total = sum(shares.values()) or 1.0
    max_share = max(shares.values())
    epi_week = int(data_as_of.isocalendar().week)

    rows = []
    for state, share in sorted(shares.items(), key=lambda kv: kv[1], reverse=True):
        share_n = share / total
        if share_n < MIN_STATE_SHARE or state not in STATE_CENTROIDS:
            continue
        # Big-share states carry the national level; smaller-share states step down
        # so we never overstate risk for a state that rarely sees Lassa.
        steps = 0 if share_n >= 0.15 else (1 if share_n >= 0.05 else 2)
        level = _step_down(national_level, steps)
        state_score = float(np.clip(prob * (share_n / max_share) ** 0.5, 0.0, 1.0))
        rows.append({
            "state": state,
            "disease": "lassa",
            "forecast_period_start": period_start,
            "forecast_horizon_days": HORIZON_WEEKS * 7,
            "projected_risk_level": level,
            "risk_score": round(state_score, 3),
            "confidence": confidence,
            "driver_factors": drivers,
            "summary": (
                f"National Lassa fever risk is projected to be {national_level} over the next "
                f"{HORIZON_WEEKS} weeks (NCDC reports through Epi Week {epi_week}, "
                f"{data_as_of.date()}). {state} accounts for ~{round(share_n * 100)}% of confirmed "
                f"cases in the latest NCDC report. This is a risk projection, not a diagnosis or a "
                f"confirmed outbreak."
            ),
            "model_version": source_version,
            "generated_at": now.isoformat(),
            "valid_until": valid_until,
        })

    print(f"National Lassa projection: {national_level} (P(elevated)={prob:.2f}, "
          f"model={source_version}, conf={confidence}, drivers={drivers})")
    if dry_run:
        print(f"[dry-run] {len(rows)} apportioned state rows:")
        for r in rows:
            print(f"  {r['state']:<10} {r['projected_risk_level']:<9} p={r['risk_score']}")
        return

    from predict_and_write import upsert
    upsert(
        rows,
        log_probability=round(float(prob), 4),
        log_data_cutoff=data_as_of.date().isoformat(),
    )


# ------------------------------------------------------------- backtest -------
def backtest() -> pd.DataFrame:
    """Honest scorecard for the TIER model: rolling-origin walk-forward through
    history, predicting weeks the model never trained on, with fold-train-only
    thresholds. Writes data/lassa_backtest_tier.csv."""
    if not FEATURES.exists():
        raise SystemExit(f"{FEATURES} not found — run `build` first.")
    df = pd.read_csv(FEATURES, parse_dates=["date"]).sort_values("date").reset_index(drop=True)
    try:
        import xgboost  # noqa: F401
    except ImportError:
        raise SystemExit("xgboost not installed — pip install -r requirements.txt")

    feats = _feature_cols(df)
    bt = _walk_forward(df, feats)
    bt.to_csv(BACKTEST_OUT, index=False)
    m = _scorecard(bt)
    c = m["candidates"]
    winner, brier_skill = _pick_winner(m)
    win_col = {"xgboost": "xgb_prob", "logistic": "logistic_prob", "baseline": "baseline_prob"}[winner]
    win_label = {"xgboost": "XGBoost", "logistic": "Logistic", "baseline": "Baseline"}[winner]

    print(f"Tier backtest over {m['n_weeks']} held-out weeks ({m['test_start']} .. {m['test_end']})")
    print(f"  question: 'will the next {HORIZON_WEEKS} weeks be an ELEVATED Lassa period?' "
          f"({m['elevated_rate']*100:.0f}% of weeks were)")
    for name in ("xgboost", "logistic", "baseline"):
        x = c[name]
        print(f"  {name:<9} ROC-AUC={x['roc_auc']:.2f}  PR-AUC={x['pr_auc']:.2f}  "
              f"Brier={x['brier']:.3f}  ECE={x['ece']:.3f}  "
              f"P@0.5={x['precision']*100:.0f}%  R@0.5={x['recall']*100:.0f}%")
    print(f"  winner by Brier: {winner} (Brier skill vs baseline={brier_skill:.2f})")
    print(f"  {win_label} calibration (predicted -> actual):")
    for b in c[winner]["calibration"]:
        print(f"    {b['bin']}: predicted {b['predicted']:.2f} -> actual {b['actual']:.2f} (n={b['n']})")
    print(f"  {win_label} precision/recall by threshold:")
    for t, v in c[winner]["precision_recall"].items():
        print(f"    >= {t}: flagged {v['flagged_weeks']}w, precision {v['precision']:.0%}, recall {v['recall']:.0%}")
    eps = _episodes(bt, win_col)
    if eps:
        print("  Sustained elevated episodes (>=4 weeks):")
        for e in eps:
            print(f"    {e['start']}..{e['end']} ({e['weeks']}w): caught={e['caught']}, "
                  f"flagged={e['flagged_fraction']*100:.0f}%, "
                  f"lead-to-peak={e['lead_to_peak_weeks']}w (first flag {e['first_flag']})")
    print(f"  wrote per-week predicted-vs-actual -> {BACKTEST_OUT}")
    return bt


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["build", "train", "predict", "backtest"])
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--allow-stale", action="store_true", help="predict: inspect/publish even if window passed")
    args = ap.parse_args()
    if args.cmd == "build":
        build()
    elif args.cmd == "train":
        train()
    elif args.cmd == "backtest":
        backtest()
    else:
        predict(args.dry_run, args.allow_stale)
