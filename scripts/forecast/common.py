"""Shared paths, team codes and download helpers for the forecasting research scripts.

Everything under scripts/forecast is offline research and model fitting. Nothing here runs during a page request. Raw nflverse files
are cached outside the repository (default ~/.cache/raiders-rundown/nflverse, or FORECAST_CACHE) because they are large and can be
downloaded again at any time; only small, reviewed artifacts are written into data/ and docs/.
"""

from __future__ import annotations

import os
import sys
import time
import urllib.request
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
CACHE = Path(os.environ.get("FORECAST_CACHE", Path.home() / ".cache" / "raiders-rundown" / "nflverse"))

RELEASE = "https://github.com/nflverse/nflverse-data/releases/download"
GAMES_URL = "https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv"

# One code per franchise across relocations, matching the site (lib/nfl.ts).
SITE_ABBR = {"LA": "LAR", "STL": "LAR", "OAK": "LV", "SD": "LAC"}
TEAMS = sorted(
    ["ARI", "ATL", "BAL", "BUF", "CAR", "CHI", "CIN", "CLE", "DAL", "DEN", "DET", "GB", "HOU", "IND", "JAX", "KC",
     "LAC", "LAR", "LV", "MIA", "MIN", "NE", "NO", "NYG", "NYJ", "PHI", "PIT", "SEA", "SF", "TB", "TEN", "WAS"]
)

# Divisions since the 2002 realignment.
DIVISIONS = {
    "AFC East": ["BUF", "MIA", "NE", "NYJ"], "AFC North": ["BAL", "CIN", "CLE", "PIT"],
    "AFC South": ["HOU", "IND", "JAX", "TEN"], "AFC West": ["DEN", "KC", "LAC", "LV"],
    "NFC East": ["DAL", "NYG", "PHI", "WAS"], "NFC North": ["CHI", "DET", "GB", "MIN"],
    "NFC South": ["ATL", "CAR", "NO", "TB"], "NFC West": ["ARI", "LAR", "SEA", "SF"],
}
DIVISION_OF = {t: d for d, ts in DIVISIONS.items() for t in ts}
CONFERENCE_OF = {t: d.split()[0] for t, d in DIVISION_OF.items()}


def abbr(code: str) -> str:
    return SITE_ABBR.get(code, code)


def fetch(url: str, dest: Path, max_age_hours: float | None = None, retries: int = 3) -> Path:
    """Downloads url to dest unless a copy newer than max_age_hours is already there. A failed download never replaces a good file."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 0:
        if max_age_hours is None or (time.time() - dest.stat().st_mtime) < max_age_hours * 3600:
            return dest
    tmp = dest.with_suffix(dest.suffix + ".part")
    last: Exception | None = None
    for attempt in range(retries):
        try:
            with urllib.request.urlopen(url, timeout=120) as r, open(tmp, "wb") as out:  # noqa: S310 - fixed https hosts
                while chunk := r.read(1 << 20):
                    out.write(chunk)
            if tmp.stat().st_size == 0:
                raise OSError("empty download")
            tmp.replace(dest)
            return dest
        except Exception as err:  # noqa: BLE001
            last = err
            time.sleep(2 * (attempt + 1))
    if dest.exists() and dest.stat().st_size > 0:
        print(f"warning: could not refresh {dest.name} ({last}); using the cached copy from {time.ctime(dest.stat().st_mtime)}", file=sys.stderr)
        return dest
    raise RuntimeError(f"could not download {url}: {last}")


def games_file(max_age_hours: float | None = None) -> Path:
    return fetch(GAMES_URL, CACHE / "games.csv", max_age_hours)


def release_file(tag: str, name: str, max_age_hours: float | None = None) -> Path:
    return fetch(f"{RELEASE}/{tag}/{name}", CACHE / name, max_age_hours)
