# Seasonal / AI Risk Forecast Improvement Plan (2026-12-20)

## 1. What the core idea actually is

MedGuard's core product is **reviewed warning → action guide → non-diagnostic urgency
check → verified response point → consented care handoff → partner acknowledgement**
(cholera first). Forecasting is a **supporting Research Lab signal**, not the core.

Per the product strategy already in the repo:

- Forecasts are surfaced as **projections**, never outbreak confirmations.
- A lone forecast is **capped at Moderate** in the Brain risk score and can never
  self-confirm an area (`calculateRiskScore.ts` projection cap).
- Forecasts **cannot trigger push notifications**; official NCDC/WHO verified
  reports and reviewed warnings are the only notification-grade signals.
- The differentiator is not "we use AI"; it is a trustworthy warning-to-care path.

So the right goal for this work is: **make the seasonal prediction honest, fresh,
calibrated, and reliable** — not chase a deep-learning model for its own sake.

## 2. Deep-research findings (external + repo evidence)

### 2.1 What the literature supports

- **State-level, weekly models** outperform national-only models for Lassa
  (Tadema et al., BMC Infect Dis 2026 — 6 endemic states, 2018–2025).
- **Soil moisture** was the top predictor in 5 of 6 states (rodent ecology / dry-season
  dynamics); rainfall/temperature/humidity matter but soil wetness carries the signal.
- **Model choice varies by state**: random forest beat SARIMA in some states, SARIMA in
  others; no single architecture dominates. With ~300 national weekly rows, a
  gradient-boosted tree with strong regularisation plus a linear/seasonal baseline is
  the right complexity ceiling.
- **Deep learning (LSTM/GRU/BiLSTM ensembles)** has been shown for Ondo/Edo at 8–12 week
  horizons (Adegun et al.) and cholera SARIMA+LSTM+DWT (Amshi et al. 2023), but those
  need longer, cleaner, state-level series. **Do not adopt DL now**; revisit only when
  machine-readable state-level weekly labels exist.
- **Forecast evaluation best practice**: rolling-origin temporal validation; ordered-tier
  metrics; calibration (Brier, ECE, reliability curve); PR-AUC; precision/recall at
  cost-based thresholds; lead-time distribution; comparison against seasonal/persistence
  baselines.

### 2.2 What is actually broken / weak in the repo today

| Area | Finding | Impact |
| --- | --- | --- |
| Ingestion freshness | Local labels end 2026 wk23 (2026-06-01); NCDC has wk48 (2026-11-23). Workflow disabled (`disabled_inactivity`), Oct 26 & Nov 2 runs failed with NCDC 403, no retry/backoff. | Model has been training on ~5-month-old data. |
| Cache | GitHub Actions cache key is static `lassa-pdfs-v1`; caches are immutable, so it never updates. | New PDFs are never persisted; every run re-downloads, and failures silently fall back to stale data. |
| Staleness semantics | `predict()` stamps `forecast_period_start = now + 4w` and `valid_until = now + 5w` regardless of data cutoff. | A model trained on old labels would publish a "current" forecast. |
| Prediction row | `_national_prob` uses `df.iloc[-1]`; with fresh weather (beyond last label week) that row has NaN case features. | Silent degradation when weather is fresher than labels. |
| Window bug | `period_start = now + horizon`, `valid_until = now + horizon + 1w`, but horizon is 4w → `valid_until` is **before** the forecast window ends. Same in cholera and malaria. | Rows expire while still inside their own forecast window. |
| Label leakage | `build()` computes elevated/high quantile thresholds on the full series, including test-period outcomes. | Backtest AUC (~0.95) is optimistic. |
| Calibration | Raw XGBoost probabilities are badly calibrated (0–0.1 bucket → 9% actual; 0.75–1 → 100% actual). | `risk_score` and probability-based levels overstate/understate. |
| Confidence | `confidence = clip(AUC, 0.4, 0.9)` = 0.90. | Presents discrimination as "90% model confidence"; misleading. |
| Features | No soil moisture (literature's top predictor), no climate anomalies vs normal, thin case-memory features. | Leaves the strongest documented signal unused. |
| State apportionment | Static 2023–24 shares in config; every state gets the same `risk_score`. NCDC 2026 wk48 report text gives current shares (Ondo 37%, Bauchi 24%, Taraba 11%, Edo 10%, Benue 5%). | Geographic overlay is outdated; a 1%-share state shows the same score as Ondo. |
| Weather cache | `_endemic_weather.csv` and `_cholera_weather.csv` end 2026-07-01; no auto-refresh or retry. | Features built on stale climate locally. |
| Cholera / malaria windows | Seasonal base uses *current* month, not the forecast window months; `valid_until` before window end. | Off-by-one-season and premature expiry. |
| Evaluation report | Only accuracy + ROC-AUC at 0.5; no PR-AUC, Brier, ECE, calibration table, per-year breakdown. | Can't judge warning quality or probability honesty. |

### 2.3 Verdict on "what should we improve?"

Priority order (highest ROI first):

1. **Data / ingestion** — freshness, retries, cache correctness, auto-refresh climate.
   Without this, model work is built on stale labels.
2. **Correctness** — data-cutoff-anchored forecast window, freshness guard, prediction
   row fix, window end = period_start + horizon.
3. **Evaluation & calibration** — leak-free rolling-origin backtest, calibrated
   probabilities, honest confidence, richer metrics, baseline comparison.
4. **Features / model** — soil moisture (`GWETTOP`/`GWETROOT`), climate anomalies,
   recent case memory; compare XGBoost (calibrated), logistic regression, seasonal
   baseline; ship the best on out-of-fold Brier; no deep learning yet.
5. **Geography** — parse latest NCDC report's state-share highlights dynamically.
6. **Cholera / malaria** — fix forecast-window semantics and fresh weather; keep
   them explicitly seasonal/baseline (labels don't support ML honestly).
7. **Automation** — fix workflow cache key; document merge + re-enable step.
8. **Docs** — update `ml/README.md` and this plan's execution log.

## 3. Implementation tasks

### Task 1 — Robust ingestion (`ml/ingest/download_lassa_reports.py`)
- Session with transparent research UA + browser-like Accept headers.
- `_get()` with exponential backoff + jitter (4 attempts), retry on network errors,
  timeouts, 403/429/5xx.
- Atomic PDF writes (`.part` → replace), `%PDF` magic + min-size validation, dedupe
  catalogue rows by (year, week), print latest available week.
- Verify by downloading the missing 2026 weeks (incl. wk27 that timed out).

### Task 2 — Fresh weather + soil moisture (`ml/fetch_weather.py`)
- Add `GWETTOP` (soil_top) and `GWETROOT` (soil_root) to NASA POWER params.
- Retry/backoff on fetch; incremental, freshness-aware `load_or_fetch(states, cache_path)`
  that refreshes when cache is missing columns or older than 4 days, overlapping 7 days.
- Lassa and cholera pipelines use it instead of blindly trusting stale caches.

### Task 3 — State shares from latest NCDC report (`ml/ingest/ncdc_lassa_pdf.py`)
- `parse_state_shares(text)` parses the "Of the N% confirmed cases, Ondo reported
  X% …" highlight clause into canonical state shares.
- `ingest()` writes `data/lassa_state_shares.csv` for the latest parsed report
  (never overwrites with an empty parse).
- Lassa pipeline prefers these shares, distributing the residual across other
  endemic states proportionally to the configured baseline.

### Task 4 — Lassa pipeline overhaul (`ml/lassa_pipeline.py`)
- `build()`: 5 climate variables + anomalies vs prior-years same-week climatology;
  extra case memory (`cases_lag_3`, `cases_roll_8`); store thresholds in
  `models/lassa_thresholds.json`.
- Leak-free walk-forward: fold thresholds from train `target_mean` only; pooled OOF
  predictions for XGBoost (Platt-calibrated via time-series CV), logistic regression,
  and smoothed seasonal baseline.
- `train()`: choose winner by out-of-fold Brier (must beat baseline), save calibrated
  bundle + metrics (`roc_auc`, `pr_auc`, `brier`, `brier_skill`, `ece`,
  calibration table, precision/recall at 0.3/0.5/0.7, per-year, episodes, importances).
- `backtest()`: same honest walk-forward; writes per-week CSV and prints scorecard.
- `predict()`: anchor to last observed week; `period_start = cutoff + 1w`,
  `valid_until = cutoff + 5w`; refuse to publish when window has passed (freshness
  guard, `--allow-stale` escape hatch for inspection); per-state `risk_score` scaled
  by share; summary states data cutoff; honest confidence (calibration × skill ×
  freshness); model version `lassa_v2`.

### Task 5 — Cholera & malaria window fixes
- Cholera: fresh weather, seasonal base from forecast-window months, valid_until =
  period_start + horizon, clearer summary.
- Malaria: seasonal bump from target-window midpoint month, valid_until =
  period_start + 28d.

### Task 6 — Workflow (`lassa-forecast.yml`)
- Rolling cache key (`lassa-pdfs-${{ github.run_id }}` + `restore-keys: lassa-pdfs-`).
- Build auto-refreshes weather (drop forced `rm`).
- Keep risk-change dispatch step `continue-on-error` (edge function is a no-op by design).

### Task 7 — Tests
- Python `unittest` suite (`ml/tests/test_pipeline.py`) covering:
  state-share parsing on real report text variants, freshness/window calculation,
  fold-threshold leak check, weather column mapping.
- Run with `ml/.venv/Scripts/python.exe -m unittest discover -s tests -v`.

### Task 8 — Execute locally & refresh production Research Lab rows
- Backfill PDFs to `ml/data/lassa_pdfs`, re-ingest labels through latest week,
  rebuild/train/backtest, dry-run predict, then upsert lassa/cholera/malaria rows
  to `risk_forecast` (normal pipeline write; no schema change).

## 4. Verification / acceptance criteria

- [ ] Labels cover NCDC's latest published week (wk48 at time of writing).
- [ ] Weather cache fresh through current week with soil columns.
- [ ] `train` reports calibrated, leak-free OOF metrics; chosen model beats or
      matches seasonal baseline on Brier; metrics JSON contains Brier, ECE, PR-AUC.
- [ ] `backtest` prints calibration table, PR-AUC, per-year metrics, episode lead times.
- [ ] `predict --dry-run` uses the last observed week (not a NaN-label row), prints
      honest window, confidence < 0.9.
- [ ] Stale-data guard refuses to publish expired forecasts.
- [ ] `risk_forecast` has active (`valid_until > now()`) lassa, cholera and malaria rows
      with `valid_until = period_start + horizon`.
- [ ] Python tests pass; no secrets printed or committed.

## 5. Execution log (2026-12-20)

- **Ingestion**: `download_lassa_reports.py` now retries 403/429/5xx/network errors with backoff
  + jitter, writes PDFs atomically, validates `%PDF` + min size, dedupes catalogue rows. Backfilled
  NCDC sitreps through **Epi Week 48 (2026-11-23)**; staging now has **342 weekly rows** (was 315,
  ended wk23). wk27 (which had timed out) downloaded successfully on retry.
- **Weather**: NASA POWER fetch now includes **GWETTOP/GWETROOT** (soil moisture), retries, and
  auto-refreshes stale/incomplete caches incrementally. `_endemic_weather.csv` refreshed to
  **2026-12-20**; `_cholera_weather.csv` refreshed to 2026-12-20 for 16 states.
- **State shares**: `ncdc_lassa_pdf.py` parses the page-1 highlight; latest report gives
  **Ondo 37%, Bauchi 24%, Taraba 11%, Edo 10%, Benue 5%** (residual 13% spread over the other
  seven endemic states).
- **Lassa features/model**: 55 columns (climate lags/rolls, anomalies vs prior-year same-week
  normal, soil wetness, case lags 1–4 + roll 4/8, seasonality). Leak-free rolling-origin
  evaluation over **224 held-out weeks** (2022-06-27..2026-10-26; 39% elevated):

  | candidate | ROC-AUC | PR-AUC | Brier | ECE | P@0.5 | R@0.5 |
  | --- | --- | --- | --- | --- | --- | --- |
  | logistic (winner) | 0.92 | 0.93 | 0.095 | 0.087 | 96% | 73% |
  | calibrated XGBoost | 0.90 | 0.92 | 0.106 | 0.138 | 89% | 80% |
  | seasonal baseline | 0.93 | 0.93 | 0.103 | 0.132 | 100% | 70% |

  Winner: **logistic regression** (`lassa_v2`), Brier skill +0.08 vs baseline. Four of five
  sustained elevated episodes were caught (72–84% of weeks flagged); the unusual out-of-season
  2026 summer surge (May–Jun 2026) was missed — a real limitation of a national seasonal model.
  Old `AUC 0.95` claim was inflated by global-quantile label leakage; the new number is honest.
- **Prediction**: anchored to data cutoff wk48 → period_start 2026-11-30, valid_until
  2026-12-28; national P(elevated)=0.90 → high; confidence 0.36 (27-day-old data halves it);
  drivers: seasonal pattern, humidity, soil moisture.
- **Cholera/malaria**: fixed `valid_until = period_start + horizon`, forecast-window month base,
  dry-season flood false-positive (requires >=60mm recent rain + >=1.3x anomaly), fresh weather.
  Cholera all low for Jan 17–Feb 14 window; malaria map_seasonal_v2 for target month January.
- **Production**: upserted **12 lassa + 16 cholera + 37 malaria** rows; verified 102 active rows
  via service role and anon (RLS) REST reads.
- **Tests**: `ml/tests/test_pipeline.py` — 8/8 passing.
- **Remaining**: workflow file fixes are local on `codex/medguard-audit-remediation`; merge to
  `main`, then `gh workflow enable "Weekly disease risk forecast"`. No git commit/push made.
  NCDC had not yet published weeks 49+ at time of run (age 27d); next weekly run will extend.
  Sentry EU token item and phone notification testing remain from the earlier task list.

## 6. P0 free automation follow-up (2026-12-20)

- **Daily watcher** (`.github/workflows/lassa-watch.yml` + `ml/ingest/watch_sources.py`):
  daily 05:23 UTC; compares newest NCDC/ReliefWeb Lassa report with published cutoff
  (`forecast_log.data_cutoff` → `risk_forecast.forecast_period_start - 7d` → local staging).
  Outputs `new_data=true` and calls the forecast workflow via `workflow_call` when newer;
  exits 1 (GitHub failure email) when latest data is older than 14 days.
- **ReliefWeb fallback**: `download_lassa_reports.py` queries ReliefWeb v2 reports
  (`RELIEFWEB_APPNAME` secret) for NCDC Lassa PDFs and downloads missing weeks; also survives an
  NCDC catalogue outage.
- **Prospective forecast log**: migration `20261220230000_forecast_log.sql` (applied to production)
  creates append-only service-role-only `public.forecast_log`; `predict_and_write.upsert` appends
  every published row with optional unscaled `probability` and `data_cutoff`. Verified 12 Lassa
  rows logged (probability 0.9022, cutoff 2026-11-23); anon access denied (401).
- **Prospective scorecard**: `ml/prospective_scorecard.py` scores completed logged forecasts vs
  NCDC actuals (Brier/accuracy); currently reports "no outcome window complete yet" (needs wk49–52).
  Promotion gate: ≥12 completed weekly forecasts and prospective Brier beating the seasonal baseline.
- **Tests**: 16/16 ML unit tests pass; mobile contracts 31/31 + typecheck clean.
- **Merge/enable**: branch merged to `main` (`c14d197`) and pushed; both workflows active.
  Manual forecast run `50645722218` succeeded (~12 min): 342 weekly rows through wk48,
  logistic winner, 12 Lassa + 16 cholera + 37 malaria rows upserted and logged; prospective
  scorecard ran ("no outcome window complete yet"). Watcher run `50647223406` read cutoff
  `2026-11-23` from `forecast_log`, detected no newer NCDC/ReliefWeb report, and exited 1 with
  the stale alert (27d > 14d) — expected until NCDC publishes wk49+; the scheduled daily
  watcher will auto-run the forecast when a newer report appears.
