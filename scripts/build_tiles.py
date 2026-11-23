#!/usr/bin/env python3
"""
Offline topographic tile builder for long-march-sandbox (MIT).

Downloads public-domain AWS Terrain Tiles (Terrarium RGB PNG, USGS/SRTM) into
tiles_cache/terrarium/ and renders parchment-style hypsometric hillshade tiles
with subtle contour lines into tiles/{z}/{x}/{y}.webp.

Usage:
  .venv/bin/python scripts/build_tiles.py --preset pilot
  .venv/bin/python scripts/build_tiles.py --preset pilot --dry-run
  .venv/bin/python scripts/build_tiles.py --preset pilot --rerender
"""
from __future__ import annotations

import argparse
import concurrent.futures
import math
import os
import pathlib
import ssl
import sys
import urllib.error
import urllib.request

import numpy as np
from PIL import Image


def make_ssl_context() -> ssl.SSLContext:
    for candidate in (
        os.environ.get("SSL_CERT_FILE"),
        "/etc/ssl/cert.pem",
        "/opt/homebrew/etc/openssl@3/cert.pem",
    ):
        if candidate and pathlib.Path(candidate).is_file():
            return ssl.create_default_context(cafile=candidate)
    return ssl.create_default_context()


SSL_CTX = make_ssl_context()

ROOT = pathlib.Path(__file__).resolve().parent.parent
CACHE_DIR = ROOT / "tiles_cache" / "terrarium"
OUT_DIR = ROOT / "tiles"
TERRARIUM_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"

# Presets: list of (name, bbox [minLon, minLat, maxLon, maxLat], zooms)
PRESETS = {
    "overview": [
        ("overview", [98.0, 22.0, 118.0, 39.0], [5, 6]),
    ],
    "pilot": [
        ("overview", [98.0, 22.0, 118.0, 39.0], [5, 6]),
        ("xiangjiang", [110.0, 25.0, 112.2, 26.5], [7, 8, 9]),
        ("chishui", [104.5, 26.2, 107.8, 29.0], [7, 8, 9]),
    ],
    "full": [
        ("overview", [98.0, 22.0, 118.0, 39.0], [5, 6]),
        ("corridor_south", [101.0, 24.5, 116.5, 31.5], [7, 8]),
        ("corridor_north", [101.5, 30.5, 109.5, 37.8], [7, 8]),
        ("xiangjiang", [110.0, 25.0, 112.2, 26.5], [9]),
        ("chishui", [104.5, 26.2, 107.8, 29.0], [9]),
        ("dadu_jiajin", [101.6, 29.0, 103.3, 31.2], [9]),
    ],
}

# Hypsometric color stops: (elevation_m, R, G, B) — warm parchment cartography palette
COLOR_STOPS = np.array([
    [-200.0, 206, 219, 224],
    [0.0,    214, 224, 225],
    [150.0,  228, 231, 213],
    [450.0,  233, 226, 204],
    [900.0,  226, 212, 184],
    [1600.0, 214, 194, 165],
    [2600.0, 198, 179, 156],
    [3600.0, 207, 198, 187],
    [4600.0, 236, 233, 227],
    [6000.0, 248, 247, 244],
], dtype=np.float32)


def lonlat_to_tile(lon: float, lat: float, z: int) -> tuple[int, int]:
    n = 1 << z
    x = int((lon + 180.0) / 360.0 * n)
    lat_rad = math.radians(lat)
    y = int((1.0 - math.asinh(math.tan(lat_rad)) / math.pi) / 2.0 * n)
    return max(0, min(n - 1, x)), max(0, min(n - 1, y))


def tile_center_lat(y: int, z: int) -> float:
    n = math.pi - 2.0 * math.pi * (y + 0.5) / (1 << z)
    return math.degrees(math.atan(0.5 * (math.exp(n) - math.exp(-n))))


def collect_tiles(preset: str) -> list[tuple[int, int, int]]:
    tiles: set[tuple[int, int, int]] = set()
    for _, (min_lon, min_lat, max_lon, max_lat), zooms in PRESETS[preset]:
        for z in zooms:
            x0, y0 = lonlat_to_tile(min_lon, max_lat, z)
            x1, y1 = lonlat_to_tile(max_lon, min_lat, z)
            for x in range(min(x0, x1), max(x0, x1) + 1):
                for y in range(min(y0, y1), max(y0, y1) + 1):
                    tiles.add((z, x, y))
    return sorted(tiles)


def decode_terrarium(img: Image.Image) -> np.ndarray:
    arr = np.asarray(img.convert("RGB"), dtype=np.float32)
    return (arr[:, :, 0] * 256.0 + arr[:, :, 1] + arr[:, :, 2] / 256.0) - 32768.0


def render_hillshade(elev: np.ndarray, z: int, y: int) -> Image.Image:
    # Meters per pixel at tile center latitude
    lat = tile_center_lat(y, z)
    mpp = 156543.03392 * math.cos(math.radians(lat)) / (1 << z)

    # Vertical exaggeration tuned per zoom so ridges read clearly on a 2D map
    z_factor = 3.2 if z <= 6 else (2.4 if z <= 8 else 1.8)
    dy, dx = np.gradient(elev * z_factor, mpp)

    # Classic NW illumination (azimuth 315 deg, altitude 45 deg)
    az = math.radians(315.0)
    alt = math.radians(45.0)
    slope = np.arctan(np.hypot(dx, dy))
    aspect = np.arctan2(-dx, dy)
    shade = (
        math.sin(alt) * np.cos(slope)
        + math.cos(alt) * np.sin(slope) * np.cos(az - aspect)
    )
    shade = np.clip(shade, 0.0, 1.0)

    # Hypsometric RGB interpolation
    stops_e = COLOR_STOPS[:, 0]
    r = np.interp(elev, stops_e, COLOR_STOPS[:, 1])
    g = np.interp(elev, stops_e, COLOR_STOPS[:, 2])
    b = np.interp(elev, stops_e, COLOR_STOPS[:, 3])
    rgb = np.stack([r, g, b], axis=-1)

    # Soft multiply hillshade onto parchment colors (avoid muddy dark shadows)
    light = 0.62 + 0.50 * shade
    out = np.clip(rgb * light[:, :, None], 0, 255)

    # Subtle contour lines for topographic reading
    interval = 500.0 if z <= 6 else (250.0 if z <= 8 else 100.0)
    band = np.floor(elev / interval)
    edge = np.zeros_like(band, dtype=bool)
    edge[:-1, :] |= band[:-1, :] != band[1:, :]
    edge[:, :-1] |= band[:, :-1] != band[:, 1:]
    edge &= elev > 10.0
    out[edge] = out[edge] * 0.87

    return Image.fromarray(out.astype(np.uint8), mode="RGB")


def process_tile(tile: tuple[int, int, int], rerender: bool) -> str:
    z, x, y = tile
    cache_path = CACHE_DIR / str(z) / str(x) / f"{y}.png"
    out_path = OUT_DIR / str(z) / str(x) / f"{y}.webp"

    if out_path.exists() and not rerender:
        return "cached"

    if not cache_path.exists():
        if rerender:
            return "missing-cache"
        cache_path.parent.mkdir(parents=True, exist_ok=True)
        url = TERRARIUM_URL.format(z=z, x=x, y=y)
        req = urllib.request.Request(url, headers={"User-Agent": "long-march-sandbox/0.1 (MIT)"})
        with urllib.request.urlopen(req, timeout=25, context=SSL_CTX) as resp:
            cache_path.write_bytes(resp.read())

    with Image.open(cache_path) as raw:
        elev = decode_terrarium(raw)
    shaded = render_hillshade(elev, z, y)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    shaded.save(out_path, format="WEBP", quality=82, method=4)
    return "rendered"


def main() -> int:
    parser = argparse.ArgumentParser(description="Build offline hillshade WebP tiles from AWS Terrarium DEM.")
    parser.add_argument("--preset", choices=sorted(PRESETS.keys()), default="pilot")
    parser.add_argument("--dry-run", action="store_true", help="Print tile counts without downloading")
    parser.add_argument("--rerender", action="store_true", help="Re-render WebP tiles from local cache")
    parser.add_argument("--workers", type=int, default=6)
    args = parser.parse_args()

    tiles = collect_tiles(args.preset)
    by_z: dict[int, int] = {}
    for z, _, _ in tiles:
        by_z[z] = by_z.get(z, 0) + 1
    summary = ", ".join(f"z{z}:{c}" for z, c in sorted(by_z.items()))
    print(f"Preset '{args.preset}': {len(tiles)} tiles ({summary})")
    if args.dry_run:
        return 0

    rendered = cached = failed = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        futs = {pool.submit(process_tile, t, args.rerender): t for t in tiles}
        for fut in concurrent.futures.as_completed(futs):
            tile = futs[fut]
            try:
                status = fut.result()
                if status == "rendered":
                    rendered += 1
                elif status == "cached":
                    cached += 1
                else:
                    failed += 1
                    print(f"WARN {tile}: {status}", file=sys.stderr)
            except (urllib.error.URLError, OSError, ValueError) as exc:
                failed += 1
                print(f"ERR  {tile}: {exc}", file=sys.stderr)

    total_bytes = sum(p.stat().st_size for p in OUT_DIR.rglob("*.webp")) if OUT_DIR.exists() else 0
    print(f"Done: rendered={rendered}, cached={cached}, failed={failed}, total={total_bytes / 1024 / 1024:.2f} MB")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
