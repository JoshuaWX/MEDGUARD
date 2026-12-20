"""Unit tests for the Lassa / climate forecasting pipeline.

Run from ml/:
  python -m unittest discover -s tests -v
"""

from __future__ import annotations

import json
import os
import sys
import unittest
from datetime import date, datetime, timezone
from pathlib import Path
from unittest.mock import patch

import numpy as np
import pandas as pd

ML_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ML_ROOT))

import fetch_weather  # noqa: E402
import lassa_pipeline  # noqa: E402
import predict_and_write  # noqa: E402
from ingest import download_lassa_reports, watch_sources  # noqa: E402
from ingest.ncdc_lassa_pdf import parse_state_shares  # noqa: E402


class StateShareParsingTests(unittest.TestCase):
    def test_latest_report_format(self):
        text = (
            "Eighty-seven percent (87%) of all confirmed Lassa fever cases were reported from 5 states "
            "(Ondo, Bauchi, Taraba, Edo and Benue) while thirteen percent (13%) were reported from 21 "
            "states with confirmed Lassa fever cases. Of the 87% confirmed cases, Ondo reported 37%, "
            "Bauchi 24%, Taraba 11%, Edo 10% and Benue 5%."
        )
        shares = parse_state_shares(text)
        self.assertEqual(set(shares), {"Ondo", "Bauchi", "Taraba", "Edo", "Benue"})
        self.assertAlmostEqual(shares["Ondo"], 0.37)
        self.assertAlmostEqual(sum(shares.values()), 0.87, places=2)

    def test_older_four_state_format(self):
        text = (
            "Of the 89% confirmed cases, Ondo reported 35%, Bauchi 26%, Edo 16% and Taraba 12%."
        )
        shares = parse_state_shares(text)
        self.assertEqual(len(shares), 4)
        self.assertAlmostEqual(shares["Edo"], 0.16)

    def test_rejects_missing_or_implausible(self):
        self.assertEqual(parse_state_shares(""), {})
        self.assertEqual(parse_state_shares("No share sentence here."), {})
        self.assertEqual(parse_state_shares("Of the 50% confirmed cases, Ondo reported 2%."), {})


class ForecastWindowTests(unittest.TestCase):
    def test_window_anchored_to_data_cutoff(self):
        cutoff = pd.Timestamp("2026-11-23")  # Monday of Epi Week 48
        period_start, valid_until, end_dt = lassa_pipeline.forecast_window(cutoff)
        self.assertEqual(period_start, "2026-11-30")  # week 49 Monday
        self.assertEqual(valid_until, "2026-12-28T00:00:00+00:00")  # end of week 52
        self.assertEqual(end_dt, datetime(2026, 12, 28, tzinfo=timezone.utc))
        self.assertGreater(end_dt, datetime(2026, 11, 23, tzinfo=timezone.utc))


class LeakageTests(unittest.TestCase):
    def _frame(self):
        dates = pd.date_range("2024-01-01", periods=20, freq="7D")
        return pd.DataFrame({
            "date": dates,
            "target_mean": [5, 10, 15, 20, 25, 30, 35, 40, 45, 50,
                            5, 10, 15, 20, 25, 30, 35, 40, 45, 50],
        })

    def test_fold_thresholds_use_train_only(self):
        df = self._frame()
        tr = df.iloc[:12]
        thr_before, _ = lassa_pipeline._fold_thresholds(tr)
        # Appending future rows with extreme targets must not move the threshold.
        df_future = df.copy()
        df_future.loc[12:, "target_mean"] = 1000.0
        thr_after, _ = lassa_pipeline._fold_thresholds(df_future.iloc[:12])
        self.assertEqual(thr_before, thr_after)
        self.assertAlmostEqual(thr_before, float(tr["target_mean"].quantile(lassa_pipeline.ELEVATED_Q)))

    def test_season_baseline_ignores_test_labels(self):
        train = self._frame().iloc[:12].copy()
        train["elevated_bin"] = (train["target_mean"] >= 20).astype(int)
        test = self._frame().iloc[12:].copy()
        test["elevated_bin"] = 0
        y_train = train["elevated_bin"]
        p1 = lassa_pipeline._season_prob(train, test, y_train)
        test2 = test.copy()
        test2["elevated_bin"] = 1 - test2["elevated_bin"]
        p2 = lassa_pipeline._season_prob(train, test2, y_train)
        np.testing.assert_allclose(p1, p2)


class StateShareResidualTests(unittest.TestCase):
    def test_residual_spread_across_other_endemic_states(self):
        with patch.object(lassa_pipeline, "STATE_SHARES_CSV", Path("__missing__.csv")):
            base = lassa_pipeline._current_state_shares()
            self.assertAlmostEqual(sum(base.values()), 1.0, places=6)

        tmp = ML_ROOT / "tests" / "_shares_tmp.csv"
        try:
            pd.DataFrame({
                "state": ["Ondo", "Bauchi", "Taraba", "Edo", "Benue"],
                "share": [0.37, 0.24, 0.11, 0.10, 0.05],
            }).to_csv(tmp, index=False)
            with patch.object(lassa_pipeline, "STATE_SHARES_CSV", tmp):
                shares = lassa_pipeline._current_state_shares()
            self.assertAlmostEqual(shares["Ondo"], 0.37)
            self.assertAlmostEqual(sum(shares.values()), 1.0, places=6)
            self.assertGreater(shares["Ebonyi"], 0.0)
        finally:
            tmp.unlink(missing_ok=True)


class WeatherMappingTests(unittest.TestCase):
    def test_fetch_state_maps_soil_moisture_and_fill_values(self):
        class FakeResp:
            status_code = 200

            def raise_for_status(self):
                return None

            def json(self):
                return {
                    "properties": {
                        "parameter": {
                            "T2M": {"20261201": 30.0, "20261202": -999.0},
                            "RH2M": {"20261201": 70.0, "20261202": 60.0},
                            "PRECTOTCORR": {"20261201": 0.0, "20261202": 3.5},
                            "GWETTOP": {"20261201": 0.6, "20261202": 0.7},
                            "GWETROOT": {"20261201": 0.55, "20261202": 0.65},
                        }
                    }
                }

        with patch.object(fetch_weather.requests, "get", return_value=FakeResp()) as mock_get:
            df = fetch_weather.fetch_state("Ondo", 7.1, 4.84, "20261201", "20261202")
        self.assertEqual(list(df.columns), ["state", "date"] + fetch_weather.DATA_COLUMNS)
        self.assertTrue(mock_get.call_args.kwargs["params"]["parameters"].count("GWETTOP") == 1)
        self.assertTrue(pd.isna(df.loc[1, "temp"]))
        self.assertAlmostEqual(df.loc[1, "soil_top"], 0.7)


class ReliefWebFallbackTests(unittest.TestCase):
    def test_parses_report_with_pdf_attachment(self):
        class FakeResp:
            status_code = 200

            def raise_for_status(self):
                return None

            def json(self):
                return {"data": [{"fields": {
                    "title": "Nigeria: Lassa Fever Situation Report Epi Week 49, 2026",
                    "date": {"created": "2026-12-15T10:00:00+00:00"},
                    "url": "https://reliefweb.int/report/nigeria/lassa-49",
                    "file": [{
                        "url": "https://reliefweb.int/attachments/abc/lassa_wk49.pdf",
                        "mimetype": "application/pdf",
                        "filename": "lassa_wk49.pdf",
                    }],
                }}]}

        with patch.dict(os.environ, {"RELIEFWEB_APPNAME": "test-app"}):
            with patch.object(download_lassa_reports.requests, "post", return_value=FakeResp()):
                reports = download_lassa_reports.reliefweb_reports(limit=5)
        self.assertEqual(len(reports), 1)
        self.assertEqual(reports[0]["week"], 49)
        self.assertEqual(reports[0]["year"], 2026)
        self.assertTrue(reports[0]["pdf_url"].endswith(".pdf"))

    def test_returns_empty_without_appname(self):
        with patch.dict(os.environ, {"RELIEFWEB_APPNAME": ""}):
            self.assertEqual(download_lassa_reports.reliefweb_reports(), [])


class WatcherDecisionTests(unittest.TestCase):
    def test_new_when_source_newer_than_published(self):
        status, _ = watch_sources.decide(date(2026, 12, 14), date(2026, 11, 23), date(2026, 12, 20), 14)
        self.assertEqual(status, "new")

    def test_stale_when_no_new_data_and_too_old(self):
        status, _ = watch_sources.decide(date(2026, 11, 23), date(2026, 11, 23), date(2026, 12, 20), 14)
        self.assertEqual(status, "stale")

    def test_ok_when_recent(self):
        status, _ = watch_sources.decide(date(2026, 12, 14), date(2026, 12, 14), date(2026, 12, 20), 14)
        self.assertEqual(status, "ok")

    def test_new_when_nothing_published_yet(self):
        status, _ = watch_sources.decide(date(2026, 11, 23), None, date(2026, 11, 25), 14)
        self.assertEqual(status, "new")

    def test_monday_from_iso_week(self):
        self.assertEqual(watch_sources._monday(2026, 48), date(2026, 11, 23))


class ForecastLogTests(unittest.TestCase):
    def test_append_log_posts_probability_and_cutoff(self):
        rows = [{
            "state": "Ondo", "disease": "lassa", "model_version": "lassa_v2",
            "forecast_period_start": "2026-11-30", "forecast_horizon_days": 28,
            "projected_risk_level": "high", "risk_score": 0.9, "confidence": 0.36,
            "driver_factors": ["soil moisture"], "summary": "s",
            "generated_at": "2026-12-20T00:00:00+00:00",
            "valid_until": "2026-12-28T00:00:00+00:00",
        }]

        class FakeResp:
            status_code = 201
            text = ""

        with patch.object(predict_and_write, "SUPABASE_URL", "https://example.supabase.co"), \
             patch.object(predict_and_write, "SUPABASE_SERVICE_ROLE_KEY", "test-key"), \
             patch.object(predict_and_write.requests, "post", return_value=FakeResp()) as post:
            predict_and_write.append_log(rows, probability=0.9, data_cutoff="2026-11-23")
        self.assertEqual(post.call_args.args[0], "https://example.supabase.co/rest/v1/forecast_log")
        payload = json.loads(post.call_args.kwargs["data"])
        self.assertEqual(payload[0]["probability"], 0.9)
        self.assertEqual(payload[0]["data_cutoff"], "2026-11-23")


if __name__ == "__main__":
    unittest.main()
