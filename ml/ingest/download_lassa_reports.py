"""Auto-download the back-catalogue of NCDC Lassa Fever situation-report PDFs.

Scrapes the NCDC sitreps category page (cat=5 = Lassa), which lists every weekly
report as a table row with the week number, a date (year), and a direct hashed
PDF link under /themes/common/files/sitreps/<hash>.pdf. Downloads each PDF into
data/lassa_pdfs/ named lassa_<year>_wk<NN>.pdf (idempotent — skips existing).

Then run the parser over the folder:
  python -m ingest.ncdc_lassa_pdf data/lassa_pdfs/

Usage:
  python -m ingest.download_lassa_reports                 # all available
  python -m ingest.download_lassa_reports --limit 20      # newest N
  python -m ingest.download_lassa_reports --cat 6 --out data/csm_pdfs   # meningitis
"""

from __future__ import annotations

import argparse
import os
import random
import re
import sys
import time
from pathlib import Path

import requests

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from config import DATA_DIR  # noqa: E402

BASE = "https://ncdc.gov.ng"
CAT_URL = BASE + "/diseases/sitreps/?cat={cat}"
# Transparent research UA; browser-like Accept headers reduce WAF false positives.
HEADERS = {
    "User-Agent": "Mozilla/5.0 (MedGuard research; contact via app)",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,application/pdf,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
}
RETRY_STATUS = {403, 408, 425, 429, 500, 502, 503, 504}
MIN_PDF_BYTES = 5_000

# One catalogue row: "... for Week 23</td> <!--<td>06 June 2026</td>--> <td> <a href="/.../<hash>.pdf"
ROW_RE = re.compile(
    r"for Week\s*(\d+)\s*</td>\s*"           # week number
    r"<!--\s*<td>([^<]*?)</td>\s*-->\s*"     # commented date (has the year)
    r"<td>\s*<a[^>]*href=\"([^\"]+\.pdf)\"", # pdf href
    re.IGNORECASE | re.DOTALL,
)
YEAR_RE = re.compile(r"\b(20\d{2})\b")
WEEK_RE = re.compile(r"(?:epi[\s_-]*week|week)\s*[:\-]?\s*(\d{1,2})", re.IGNORECASE)
RELIEFWEB_API = "https://api.reliefweb.int/v2/reports"

_SESSION = requests.Session()
_SESSION.headers.update(HEADERS)


def _get(url: str, timeout: tuple[int, int] = (15, 90), attempts: int = 4) -> requests.Response:
    """GET with exponential backoff + jitter on transient network/HTTP failures.

    NCDC intermittently returns 403/5xx or stalls; retrying with backoff (and
    honoring Retry-After) is what turns those into a delayed success instead of
    a missing week that silently stales the model.
    """
    last_exc: Exception | None = None
    for attempt in range(attempts):
        try:
            resp = _SESSION.get(url, timeout=timeout)
            if resp.status_code in RETRY_STATUS and attempt < attempts - 1:
                retry_after = resp.headers.get("Retry-After")
                delay = float(retry_after) if (retry_after or "").isdigit() else 2.0 ** (attempt + 1)
                print(f"  ~ HTTP {resp.status_code} for {url} — retrying in {delay:.1f}s")
                time.sleep(delay + random.uniform(0, 0.5))
                continue
            resp.raise_for_status()
            return resp
        except (requests.RequestException, OSError) as exc:
            last_exc = exc
            if attempt >= attempts - 1:
                break
            delay = 2.0 ** (attempt + 1)
            print(f"  ~ {type(exc).__name__} for {url} — retrying in {delay:.1f}s")
            time.sleep(delay + random.uniform(0, 0.5))
    assert last_exc is not None
    raise last_exc


def discover(cat: int) -> list[tuple[int, int | None, str]]:
    """Return [(week, year, pdf_url)] from the catalogue page (newest first)."""
    resp = _get(CAT_URL.format(cat=cat), timeout=(15, 60))
    rows: list[tuple[int, int | None, str]] = []
    seen: set[tuple[int, int | None]] = set()
    for week, date_str, href in ROW_RE.findall(resp.text):
        ym = YEAR_RE.search(date_str)
        year = int(ym.group(1)) if ym else None
        key = (int(week), year)
        if key in seen:
            continue
        seen.add(key)
        url = href if href.startswith("http") else BASE + href
        rows.append((int(week), year, url))
    return rows


def reliefweb_reports(limit: int = 20, disease: str = "lassa") -> list[dict]:
    """Newest NCDC sitreps indexed on ReliefWeb (fallback when ncdc.gov.ng lags/blocks).

    Requires RELIEFWEB_APPNAME (free approved appname). Returns [] when unset or
    unavailable so callers can degrade gracefully.
    """
    appname = os.environ.get("RELIEFWEB_APPNAME")
    if not appname:
        return []
    query = {
        "lassa": "NCDC Lassa Fever Situation Report",
        "cholera": "NCDC Cholera Situation Report",
    }.get(disease, disease)
    body = {
        "query": {"value": query},
        "filter": {"field": "source.shortname", "value": "NCDC"},
        "fields": {"include": ["title", "date.created", "url", "url_alias", "file"]},
        "sort": ["date.created:desc"],
        "limit": limit,
    }
    try:
        resp = requests.post(f"{RELIEFWEB_API}?appname={appname}", json=body, timeout=60)
        resp.raise_for_status()
        data = resp.json().get("data", [])
    except Exception as exc:  # noqa: BLE001 - fallback must never crash
        print(f"  ~ ReliefWeb unavailable: {type(exc).__name__}: {exc}")
        return []

    out: list[dict] = []
    for item in data:
        fields = item.get("fields", {}) or {}
        title = str(fields.get("title", ""))
        created = str((fields.get("date") or {}).get("created", ""))[:10]
        wk = WEEK_RE.search(title)
        if not wk:
            continue
        week = int(wk.group(1))
        ym = YEAR_RE.search(title)
        year = int(ym.group(1)) if ym else (int(created[:4]) if created[:4].isdigit() else None)
        if not year or not (1 <= week <= 53):
            continue
        files = fields.get("file") or []
        if isinstance(files, dict):
            files = [files]
        pdf_url = ""
        for fl in files:
            if not isinstance(fl, dict):
                continue
            url = str(fl.get("url", ""))
            mime = str(fl.get("mimetype", "")).lower()
            if url and ("pdf" in mime or ".pdf" in url.lower()):
                pdf_url = url
                break
        if not pdf_url:
            for key in ("url", "url_alias"):
                url = str(fields.get(key, ""))
                if ".pdf" in url.lower():
                    pdf_url = url
                    break
        if pdf_url:
            out.append({
                "week": week, "year": year, "date": created,
                "title": title, "pdf_url": pdf_url,
            })
    return out


def reliefweb_fallback(out_dir: Path, prefix: str = "lassa") -> int:
    """Download any Lassa sitrep PDFs ReliefWeb has that are missing locally."""
    if prefix != "lassa":
        return 0
    reports = reliefweb_reports()
    got = 0
    for r in reports:
        dest = out_dir / f"{prefix}_{r['year']}_wk{r['week']:02d}.pdf"
        if dest.exists() and dest.stat().st_size >= MIN_PDF_BYTES:
            continue
        try:
            resp = _get(r["pdf_url"], timeout=(15, 120))
            content = resp.content
            if len(content) < MIN_PDF_BYTES or not content.startswith(b"%PDF"):
                print(f"  ! reliefweb {dest.name}: not a valid PDF (skipped)")
                continue
            tmp = dest.with_suffix(".pdf.part")
            tmp.write_bytes(content)
            tmp.replace(dest)
            got += 1
            print(f"  + {dest.name} (ReliefWeb)")
            time.sleep(0.4)
        except Exception as exc:  # noqa: BLE001
            print(f"  ! reliefweb {dest.name}: {exc}")
    if reports:
        print(f"ReliefWeb fallback: downloaded={got}, reports_listed={len(reports)}")
    return got


def download(cat: int, out_dir: Path, limit: int | None, prefix: str = "lassa") -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    rows: list[tuple[int, int | None, str]] = []
    try:
        rows = discover(cat)
    except Exception as exc:  # noqa: BLE001 - fall back to ReliefWeb
        print(f"  ! NCDC catalogue unavailable: {exc}")
    if rows:
        print(f"Latest report listed: week {rows[0][0]}, {rows[0][1]} ({len(rows)} reports total)")
        # Newest first is the page's natural order; honor --limit.
        if limit:
            rows = rows[:limit]
    else:
        print("  ~ NCDC catalogue returned no reports — trying ReliefWeb fallback")

    got = skipped = failed = 0
    for week, year, url in rows:
        name = f"{prefix}_{year or 'NA'}_wk{week:02d}.pdf"
        dest = out_dir / name
        if dest.exists() and dest.stat().st_size >= MIN_PDF_BYTES:
            skipped += 1
            continue
        try:
            r = _get(url, timeout=(15, 120))
            content = r.content
            if len(content) < MIN_PDF_BYTES or not content.startswith(b"%PDF"):
                print(f"  ! {name}: not a valid PDF (size={len(content)}; skipped)")
                failed += 1
                continue
            # Atomic write: a crash mid-download must not leave a truncated file
            # that later runs treat as "already downloaded".
            tmp = dest.with_suffix(".pdf.part")
            tmp.write_bytes(content)
            tmp.replace(dest)
            got += 1
            print(f"  + {name}")
            time.sleep(0.4)  # be polite
        except Exception as exc:  # noqa: BLE001
            print(f"  ! {name}: {exc}")
            failed += 1

    rw = reliefweb_fallback(out_dir, prefix)
    got += rw
    if not rows and rw == 0 and prefix == "lassa":
        # NCDC failed and ReliefWeb had nothing new/missing; only fatal if no
        # usable PDFs exist at all.
        if not list(out_dir.glob(f"{prefix}_*.pdf")):
            raise SystemExit(
                "No reports available from NCDC or ReliefWeb — check connectivity and "
                "RELIEFWEB_APPNAME, or inspect the NCDC catalogue markup (ROW_RE)."
            )

    print(f"\nDone. downloaded={got} skipped(existing)={skipped} failed={failed} -> {out_dir}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--cat", type=int, default=5, help="NCDC sitrep category (5=Lassa, 6=meningitis, 7=cholera)")
    ap.add_argument("--out", default=str(DATA_DIR / "lassa_pdfs"))
    ap.add_argument("--limit", type=int, default=None)
    ap.add_argument("--prefix", default="lassa", help="output filename prefix (e.g. cholera)")
    args = ap.parse_args()
    download(args.cat, Path(args.out), args.limit, args.prefix)
