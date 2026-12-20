# MedGuard ML — environmental disease-risk forecasting

Offline Python pipeline that projects disease risk per Nigerian **state** ~4 weeks ahead from
climate. The live model is **Lassa fever** (`lassa_pipeline.py`) — a **risk-tier classifier**
(normal / elevated / high) evaluated with leak-free rolling-origin validation (ROC-AUC ~0.92,
PR-AUC ~0.93, Brier 0.095 vs 0.103 seasonal baseline, ~88% accuracy on 224 held-out weeks — see
`models/metrics_lassa.json`; numbers refresh every run). The trained model runs as a scheduled job
that writes forecasts into the Supabase `risk_forecast` table; the `intel` edge function + the
app's risk **map** read that table and surface it as a **risk projection**. (Malaria is
data-limited — see `data/SOURCES.md`.)

## Scheduling (Phase 3)

`.github/workflows/lassa-forecast.yml` runs the whole chain **weekly** (Mondays) on GitHub Actions:
download new NCDC sitreps → parse → build features (fresh climate) → retrain/select the tier model →
backtest scorecard → `predict` (write rows). **One-time setup:** add a repo secret
`SUPABASE_SERVICE_ROLE_KEY` (Settings → Secrets and variables → Actions). Trigger a manual run from
the Actions tab to verify. pg_cron can't be used here — the model is Python, not Deno.

> **Operational note (2026-12-20):** GitHub auto-disables scheduled workflows in inactive repos
> (`disabled_inactivity`). The workflow was disabled and its sitrep cache key was static
> (`lassa-pdfs-v1`), so caches never refreshed. Both are fixed; re-enable after merging to `main`
> with `gh workflow enable "Weekly disease risk forecast"` and run once via
> `gh workflow run "Weekly disease risk forecast"`. `predict` refuses to publish if the forecast
> window anchored to the latest NCDC week has already passed.
>
> **Free daily automation (P0):**
> - `.github/workflows/lassa-watch.yml` runs daily: `ml/ingest/watch_sources.py` checks NCDC and
>   the ReliefWeb fallback (needs `RELIEFWEB_APPNAME`) for a report newer than the published
>   cutoff. If newer → calls the forecast workflow (`workflow_call`); if no newer report and the
>   data is older than `MAX_DATA_AGE_DAYS` (14) → fails the job so GitHub sends a freshness alert.
> - `ml/ingest/download_lassa_reports.py` falls back to ReliefWeb PDFs when NCDC lags/blocks.
> - Every `predict_and_write.upsert` appends rows to the service-role-only `forecast_log` table
>   (migration `20261220230000_forecast_log.sql`). `ml/prospective_scorecard.py` scores completed
>   logged forecasts against NCDC actuals — keep seasonal forecasts in Research Lab until at least
>   12 completed weekly forecasts exist and prospective Brier beats the seasonal baseline.

> **Safety stance (locked).** Output is a *risk projection from climate + season* — **never** an
> outbreak confirmation and **never** a diagnosis. Official outbreaks remain NCDC/WHO-only. No
> accuracy number is claimed unless `models/metrics.json` reproduces it on a temporal hold-out.

This directory is **pure offline tooling**: it does not import from or modify the Expo app or the
edge functions. Nothing here runs in production until Phase 2 (edge integration) and Phase 3
(scheduling), which are intentionally out of scope for this first pass.

## Setup

```bash
cd ml
python -m venv .venv
# Windows: .venv\Scripts\activate    macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # only needed for predict_and_write.py
```

## Pipeline (run in order)

| Step | Command | Output |
| --- | --- | --- |
| 1. Weather | `python fetch_weather.py` | `data/weather_daily.csv` |
| 2. Labels  | place your file at `data/labels.csv` (see `data/README.md`) | — |
| 3. Features| `python build_dataset.py` | `data/features.csv` |
| 4. Train   | `python train.py` | `models/malaria_v1.joblib`, `models/metrics.json` |
| 5. Forecast| `python predict_and_write.py --dry-run` then without flag | rows in `risk_forecast` |

Steps 1, 3 run offline. Step 4 needs labels (step 2). Step 5 needs `.env` + the `029` migration
applied.

## Lassa fever — the first working model (`lassa_pipeline.py`)

Lassa is the first disease with real, trainable labels. Because NCDC Lassa sitreps only expose
**national** weekly counts (per-state numbers are chart images), Lassa has its own self-contained
pipeline that models nationally and **apportions** the result onto the endemic states.

```bash
python -m ingest.download_lassa_reports        # 1. fetch sitrep PDFs -> data/lassa_pdfs/ (retries/backoff)
python -m ingest.ncdc_lassa_pdf data/lassa_pdfs/   # 2. -> data/staging_lassa_national.csv + lassa_state_shares.csv
python lassa_pipeline.py build                 # 3. target + fresh endemic climate (incl. soil moisture) -> features_lassa.csv
python lassa_pipeline.py train                 # 4. walk-forward model selection -> lassa_v2.joblib / metrics_lassa.json
python lassa_pipeline.py backtest              # 4b. rolling-origin scorecard + data/lassa_backtest_tier.csv
python lassa_pipeline.py predict --dry-run     # 5. national projection apportioned to states (no write)
python lassa_pipeline.py predict               # 5b. upsert into risk_forecast (disease='lassa'; needs .env + migration 029)
```

Design specifics (updated 2026-12-20 — see
`docs/superpowers/plans/2026-12-20-seasonal-forecast-improvement.md`):

- **Data**: national weekly confirmed cases from NCDC sitreps (auto-downloaded with retry/backoff),
  paired with a **share-weighted average of the endemic states' climate**. Climate is refreshed
  automatically from NASA POWER when the cache is stale or missing columns and includes
  **soil wetness** (`GWETTOP`/`GWETROOT`), the top predictor in recent state-level Lassa studies,
  plus climate **anomalies vs the same-week-of-year normal** (prior years only).
- **Model selection**: every run compares **logistic regression**, **Platt-calibrated XGBoost** and
  a **smoothed seasonal-climatology baseline** on rolling-origin (walk-forward) predictions. Each
  fold recomputes the elevated/high thresholds from training rows only (no future leakage). The
  winner is chosen by **Brier score** and must beat the baseline; otherwise the baseline ships and
  no ML model is saved. On 2020–2026 data (336 trainable weeks) logistic regression wins
  (Brier 0.095 vs 0.103 baseline; calibration ECE 0.087; P@0.5 96% / R@0.5 73%).
- **Geography**: the latest NCDC report's page-1 highlight ("Ondo 37%, Bauchi 24%, …") is parsed
  into current state shares; the residual is spread over the other historically-endemic states.
  Big-share states carry the national level; smaller ones step down; `risk_score` is scaled by
  share so a 1%-share state is never shown as equal to Ondo.
- **Freshness & honesty**: the forecast window is anchored to the **data cutoff**
  (`period_start = cutoff + 1 week`, `valid_until = cutoff + 5 weeks`), not wall-clock "now". If
  the window has already passed, `predict` refuses to publish. `confidence` is calibration × skill
  × freshness (max 0.85), not AUC. Summaries state the NCDC epi week the data is from.
- **Not yet**: deep learning (LSTM/GRU) and state-specific models are deferred until machine-readable
  state-level weekly labels exist (NCDC Table 3 is an image today).

## The honest bottleneck: labels

The model is only as good as its **ground truth** — historical confirmed malaria cases per state
per week/month. That data is **not** in this repo and must be sourced and **verified** (NCDC Weekly
Epidemiological Report, and/or a vetted public dataset). See [`data/README.md`](data/README.md) for
the exact schema and sourcing notes. Until a trustworthy labels file exists, `train.py` runs the
**seasonal baseline only** and refuses to emit a model — it will not fabricate accuracy.

## Design choices (grounded in comparable work)

- **Model choice by evidence, not fashion** — gradient-boosted trees and regularised logistic
  regression are both evaluated on rolling-origin Brier; currently logistic ships because it
  generalises slightly better on ~340 national weekly rows. Interpretable coefficients /
  importances become the Brain's "driver factors". Deep learning is not justified at this data size
  (see the 2026-12-20 plan for the research review).
- **Lagged climate + soil moisture + anomalies** are the core predictive mechanism — rainfall,
  temperature, humidity and soil wetness lead cases by weeks, and deviations from the seasonal
  normal capture unusual seasons.
- **Walk-forward / temporal validation, never a random split** — time-series leakage is the #1
  failure mode, so each fold recomputes thresholds from training rows only. Every run is benchmarked
  against a **seasonal-climatology baseline**; if no model beats it on Brier, the baseline ships.
