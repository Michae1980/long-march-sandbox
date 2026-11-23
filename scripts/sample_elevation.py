#!/usr/bin/env python3
"""
Offline SRTM elevation sampler for long-march-sandbox (MIT).

Reads local cached AWS Terrarium PNG tiles under tiles_cache/terrarium/{z}/{x}/{y}.png
and backfills accurate `elev_m` values for every waypoint in data/tracks/*.json.

Usage:
  .venv/bin/python scripts/sample_elevation.py
  .venv/bin/python scripts/sample_elevation.py --dry-run
"""
from __future__ import annotations

import argparse
import json
import math
import pathlib

import numpy as np
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
TERRARIUM_CACHE = ROOT / "tiles_cache" / "terrarium"
TRACKS_DIR = ROOT / "data" / "tracks"


def lonlat_to_tile_float(lon: float, lat: float, z: int) -> tuple[int, int, float, float]:
    n = 1 << z
    fx = (lon + 180.0) / 360.0 * n
    lat_c = max(-85.0511, min(85.0511, lat))
    lat_rad = math.radians(lat_c)
    fy = (1.0 - math.asinh(math.tan(lat_rad)) / math.pi) / 2.0 * n
    tx = max(0, min(n - 1, int(fx)))
    ty = max(0, min(n - 1, int(fy)))
    px = max(0.0, min(255.0, (fx - tx) * 256.0))
    py = max(0.0, min(255.0, (fy - ty) * 256.0))
    return tx, ty, px, py


def decode_tile(path: pathlib.Path, cache: dict[pathlib.Path, np.ndarray]) -> np.ndarray:
    arr = cache.get(path)
    if arr is None:
        with Image.open(path) as img:
            rgb = np.asarray(img.convert("RGB"), dtype=np.float32)
        arr = (rgb[:, :, 0] * 256.0 + rgb[:, :, 1] + rgb[:, :, 2] / 256.0) - 32768.0
        cache[path] = arr
    return arr


def sample_elev_m(lon: float, lat: float, activity: str, cache: dict[pathlib.Path, np.ndarray]) -> tuple[int | None, int | None]:
    for z in (9, 8, 7, 6, 5):
        tx, ty, px, py = lonlat_to_tile_float(lon, lat, z)
        p = TERRARIUM_CACHE / str(z) / str(tx) / f"{ty}.png"
        if not p.is_file():
            continue
        grid = decode_tile(p, cache)
        ix = min(255, max(0, int(round(px))))
        iy = min(255, max(0, int(round(py))))
        if activity == "mountain":
            # For mountain passes, take the local 3x3 ridge maximum to avoid valley averaging
            y0, y1 = max(0, iy - 1), min(256, iy + 2)
            x0, x1 = max(0, ix - 1), min(256, ix + 2)
            val = float(np.max(grid[y0:y1, x0:x1]))
        else:
            x0 = min(254, int(math.floor(px)))
            y0 = min(254, int(math.floor(py)))
            dx = px - x0
            dy = py - y0
            val = (
                grid[y0, x0] * (1 - dx) * (1 - dy)
                + grid[y0, x0 + 1] * dx * (1 - dy)
                + grid[y0 + 1, x0] * (1 - dx) * dy
                + grid[y0 + 1, x0 + 1] * dx * dy
            )
            val = float(val)
        return max(0, int(round(val))), z
    return None, None


def main() -> int:
    parser = argparse.ArgumentParser(description="Backfill elev_m on data/tracks/*.json from local Terrarium cache.")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    tile_cache: dict[pathlib.Path, np.ndarray] = {}
    total = updated = skipped = 0
    z_counts: dict[int, int] = {}

    for path in sorted(TRACKS_DIR.glob("*.json")):
        doc = json.loads(path.read_text(encoding="utf-8"))
        changed = False
        for pt in doc.get("points", []):
            total += 1
            elev, z = sample_elev_m(float(pt["lon"]), float(pt["lat"]), str(pt.get("activity", "")), tile_cache)
            if elev is None:
                skipped += 1
                continue
            z_counts[z] = z_counts.get(z, 0) + 1
            if pt.get("elev_m") != elev:
                pt["elev_m"] = elev
                updated += 1
                changed = True
        if changed and not args.dry_run:
            path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    z_summary = ", ".join(f"z{z}:{c}" for z, c in sorted(z_counts.items()))
    print(f"Sampled {total} track points (updated={updated}, skipped={skipped}; {z_summary})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
