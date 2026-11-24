#!/usr/bin/env python3
"""
Offline unified topographic & hydrographic tile builder for long-march-sandbox (MIT).

Merges public-domain AWS Terrain Tiles (Terrarium RGB PNG, USGS/SRTM) with
public-domain Natural Earth 1:10m ocean, lakes and detailed rivers into a single
rich parchment-style topographic layer: tiles/{z}/{x}/{y}.webp.

Usage:
  .venv/bin/python scripts/build_tiles.py --preset pilot
  .venv/bin/python scripts/build_tiles.py --preset pilot --rerender
"""
from __future__ import annotations

import argparse
import concurrent.futures
import json
import math
import os
import pathlib
import ssl
import sys
import urllib.error
import urllib.request

import numpy as np
from PIL import Image, ImageDraw

ROOT = pathlib.Path(__file__).resolve().parent.parent
CACHE_DIR = ROOT / "tiles_cache"
TERRARIUM_CACHE = CACHE_DIR / "terrarium"
NE_CACHE = CACHE_DIR / "ne10m"
OUT_DIR = ROOT / "tiles"

TERRARIUM_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
NE_BASE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson"
NE_FILES = {
    "rivers": "ne_10m_rivers_lake_centerlines.geojson",
    "lakes": "ne_10m_lakes.geojson",
    "ocean": "ne_10m_ocean.geojson",
}

# Broad China + Central/SW/NW presets so every stage shows full regional context
# and leaves room for 2nd/4th Front Armies & 25th Red Army.
PRESETS = {
    "pilot": [
        ("china_macro", [90.0, 18.0, 125.0, 43.0], [5, 6]),
        ("china_central", [98.0, 22.0, 118.5, 38.5], [7]),
        ("xiangjiang", [110.0, 25.0, 112.2, 26.5], [8, 9]),
        ("chishui", [104.5, 26.2, 107.8, 29.0], [8, 9]),
        ("jinsha_huili", [102.0, 25.9, 102.9, 26.9], [8, 9]),
        ("dadu_jiajin", [101.8, 29.1, 103.1, 31.0], [8, 9]),
        ("caodi_lazikou", [102.6, 33.1, 104.1, 34.3], [8, 9]),
    ],
    "full": [
        ("china_macro", [90.0, 18.0, 125.0, 43.0], [5, 6]),
        ("china_central", [97.0, 21.5, 119.5, 39.5], [7, 8]),
        ("xiangjiang", [110.0, 25.0, 112.2, 26.5], [9]),
        ("chishui", [104.5, 26.2, 107.8, 29.0], [9]),
        ("jinsha_huili", [102.0, 25.9, 102.9, 26.9], [9]),
        ("dadu_jiajin", [101.6, 29.0, 103.3, 31.2], [9]),
        ("caodi_lazikou", [102.5, 33.0, 104.2, 34.4], [9]),
    ],
}

# Richer hypsometric palette: clear basin/plain/plateau/alpine differentiation
COLOR_STOPS = np.array([
    [-200.0, 198, 215, 222],
    [0.0,    208, 221, 224],
    [80.0,   222, 229, 206],
    [250.0,  231, 232, 209],
    [600.0,  234, 225, 198],
    [1100.0, 224, 207, 175],
    [1800.0, 211, 187, 155],
    [2700.0, 196, 172, 146],
    [3600.0, 206, 194, 180],
    [4600.0, 236, 233, 226],
    [6200.0, 249, 248, 245],
], dtype=np.float32)

CLIP_BBOX = (86.0, 15.0, 128.0, 46.0)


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


def fetch_file(url: str, dest: pathlib.Path) -> None:
    if dest.exists() and dest.stat().st_size > 100:
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url, headers={"User-Agent": "long-march-sandbox/0.2 (MIT)"})
    with urllib.request.urlopen(req, timeout=45, context=SSL_CTX) as resp:
        dest.write_bytes(resp.read())


def lonlat_to_tile(lon: float, lat: float, z: int) -> tuple[int, int]:
    n = 1 << z
    x = int((lon + 180.0) / 360.0 * n)
    lat_rad = math.radians(lat)
    y = int((1.0 - math.asinh(math.tan(lat_rad)) / math.pi) / 2.0 * n)
    return max(0, min(n - 1, x)), max(0, min(n - 1, y))


def lonlat_to_tile_px(lon: float, lat: float, z: int, tx: int, ty: int) -> tuple[float, float]:
    n = 1 << z
    wx = (lon + 180.0) / 360.0 * n
    lat_c = max(-85.0511, min(85.0511, lat))
    lat_rad = math.radians(lat_c)
    wy = (1.0 - math.asinh(math.tan(lat_rad)) / math.pi) / 2.0 * n
    return (wx - tx) * 256.0, (wy - ty) * 256.0


def tile_bbox(z: int, x: int, y: int) -> tuple[float, float, float, float]:
    n = 1 << z
    min_lon = x / n * 360.0 - 180.0
    max_lon = (x + 1) / n * 360.0 - 180.0

    def y_to_lat(yy: int) -> float:
        r = math.pi - 2.0 * math.pi * yy / n
        return math.degrees(math.atan(0.5 * (math.exp(r) - math.exp(-r))))

    max_lat = y_to_lat(y)
    min_lat = y_to_lat(y + 1)
    return min_lon, min_lat, max_lon, max_lat


def bboxes_overlap(a: tuple[float, float, float, float], b: tuple[float, float, float, float]) -> bool:
    return not (a[2] < b[0] or a[0] > b[2] or a[3] < b[1] or a[1] > b[3])


def geom_bbox(coords) -> tuple[float, float, float, float]:
    xs, ys = [], []

    def walk(c):
        if not c:
            return
        if isinstance(c[0], (int, float)):
            xs.append(c[0])
            ys.append(c[1])
        else:
            for item in c:
                walk(item)

    walk(coords)
    if not xs:
        return (0.0, 0.0, 0.0, 0.0)
    return (min(xs), min(ys), max(xs), max(ys))


def load_natural_earth(rerender: bool) -> dict[str, list[dict]]:
    layers: dict[str, list[dict]] = {"ocean": [], "lakes": [], "rivers": []}
    for key, fname in NE_FILES.items():
        path = NE_CACHE / fname
        if not path.exists():
            if rerender:
                continue
            print(f"Downloading Natural Earth 1:10m {key}...")
            fetch_file(f"{NE_BASE}/{fname}", path)
        doc = json.loads(path.read_text(encoding="utf-8"))
        for feat in doc.get("features", []):
            geom = feat.get("geometry")
            if not geom:
                continue
            bb = geom_bbox(geom.get("coordinates"))
            if not bboxes_overlap(bb, CLIP_BBOX):
                continue
            props = feat.get("properties") or {}
            scalerank = props.get("scalerank")
            if scalerank is None:
                scalerank = 5
            layers[key].append({
                "type": geom["type"],
                "coords": geom["coordinates"],
                "bbox": bb,
                "rank": float(scalerank),
            })
        print(f"Loaded NE 1:10m {key}: {len(layers[key])} features in China region")
    return layers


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
    n = math.pi - 2.0 * math.pi * (y + 0.5) / (1 << z)
    lat = math.degrees(math.atan(0.5 * (math.exp(n) - math.exp(-n))))
    mpp = 156543.03392 * math.cos(math.radians(lat)) / (1 << z)

    z_factor = 3.4 if z <= 6 else (2.6 if z <= 8 else 2.0)
    dy, dx = np.gradient(elev * z_factor, mpp)

    # Multi-directional hillshade (primary NW + subtle NNE fill light for richer ridges)
    slope = np.arctan(np.hypot(dx, dy))
    aspect = np.arctan2(-dx, dy)
    az1, alt1 = math.radians(315.0), math.radians(42.0)
    az2, alt2 = math.radians(25.0), math.radians(55.0)
    shade1 = np.clip(math.sin(alt1) * np.cos(slope) + math.cos(alt1) * np.sin(slope) * np.cos(az1 - aspect), 0.0, 1.0)
    shade2 = np.clip(math.sin(alt2) * np.cos(slope) + math.cos(alt2) * np.sin(slope) * np.cos(az2 - aspect), 0.0, 1.0)
    shade = 0.78 * shade1 + 0.22 * shade2

    stops_e = COLOR_STOPS[:, 0]
    r = np.interp(elev, stops_e, COLOR_STOPS[:, 1])
    g = np.interp(elev, stops_e, COLOR_STOPS[:, 2])
    b = np.interp(elev, stops_e, COLOR_STOPS[:, 3])
    rgb = np.stack([r, g, b], axis=-1)

    light = 0.58 + 0.54 * shade
    out = np.clip(rgb * light[:, :, None], 0, 255)

    # Crisp subtle contour lines
    interval = 500.0 if z <= 6 else (250.0 if z <= 8 else 100.0)
    band = np.floor(elev / interval)
    edge = np.zeros_like(band, dtype=bool)
    edge[:-1, :] |= band[:-1, :] != band[1:, :]
    edge[:, :-1] |= band[:, :-1] != band[:, 1:]
    edge &= elev > 12.0
    out[edge] = out[edge] * 0.87

    return Image.fromarray(out.astype(np.uint8), mode="RGB")


# Supplemental tactical rivers absent from Natural Earth 1:10m (baked smoothly into tiles)
SUPPLEMENTAL_RIVERS = [
    {
        "name": "Chishui",
        "min_z": 6,
        "coords": [
            [104.88, 27.44], [105.05, 27.49], [105.22, 27.54], [105.40, 27.58],
            [105.58, 27.60], [105.76, 27.62], [105.94, 27.66], [106.10, 27.71],
            [106.24, 27.77], [106.34, 27.82], [106.375, 27.852], [106.35, 27.91],
            [106.28, 27.97], [106.21, 28.03], [106.15, 28.09], [106.11, 28.14],
            [106.122, 28.185], [106.17, 28.24], [106.192, 28.326], [106.13, 28.39],
            [106.04, 28.44], [105.92, 28.49], [105.81, 28.54], [105.70, 28.59],
            [105.73, 28.68], [105.79, 28.75], [105.84, 28.81],
        ],
    },
    {
        "name": "Yudu",
        "min_z": 6,
        "coords": [
            [116.02, 25.89], [115.88, 25.94], [115.73, 25.98], [115.58, 25.97],
            [115.415, 25.952], [115.26, 25.92], [115.10, 25.89], [114.94, 25.86],
        ],
    },
]


def catmull_rom_chain(points: list[list[float]], samples_per_seg: int = 8) -> list[tuple[float, float]]:
    """Smooth coarse valley control points into a natural winding river curve."""
    if len(points) < 2:
        return [(p[0], p[1]) for p in points]
    ext = [points[0]] + points + [points[-1]]
    out: list[tuple[float, float]] = []
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        for s in range(samples_per_seg):
            t = s / samples_per_seg
            t2, t3 = t * t, t * t * t
            lon = 0.5 * (
                (2 * p1[0])
                + (-p0[0] + p2[0]) * t
                + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2
                + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3
            )
            lat = 0.5 * (
                (2 * p1[1])
                + (-p0[1] + p2[1]) * t
                + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2
                + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3
            )
            out.append((lon, lat))
    out.append((points[-1][0], points[-1][1]))
    return out


SMOOTH_SUPP_RIVERS = [
    {
        "name": r["name"],
        "min_z": r["min_z"],
        "pts": catmull_rom_chain(r["coords"], samples_per_seg=10),
        "bbox": geom_bbox(r["coords"]),
    }
    for r in SUPPLEMENTAL_RIVERS
]


def bake_hydrography(img: Image.Image, z: int, x: int, y: int, ne: dict[str, list[dict]]) -> Image.Image:
    tb = tile_bbox(z, x, y)
    # Slight margin so thick lines/polygons near tile border don't clip abruptly
    pad = (tb[2] - tb[0]) * 0.15
    query_bb = (tb[0] - pad, tb[1] - pad, tb[2] + pad, tb[3] + pad)

    # Draw at 2x supersampling then downsample for crisp anti-aliased rivers & lakes
    hi = img.resize((512, 512), Image.Resampling.BILINEAR)
    draw = ImageDraw.Draw(hi, "RGBA")

    def to_hi(lon: float, lat: float) -> tuple[float, float]:
        px, py = lonlat_to_tile_px(lon, lat, z, x, y)
        return px * 2.0, py * 2.0

    # 1. Ocean polygons (clean sea/land separation)
    for feat in ne.get("ocean", []):
        if not bboxes_overlap(feat["bbox"], query_bb):
            continue
        polys = [feat["coords"]] if feat["type"] == "Polygon" else feat["coords"]
        for poly in polys:
            if not poly or len(poly[0]) < 3:
                continue
            pts = [to_hi(lon, lat) for lon, lat in poly[0]]
            draw.polygon(pts, fill=(184, 208, 222, 255), outline=(112, 152, 178, 255))

    # 2. Detailed Natural Earth 1:10m rivers (deepened rich water palette)
    max_rank = 6.0 if z <= 5 else (8.0 if z <= 6 else (10.0 if z <= 7 else 12.0))
    for feat in ne.get("rivers", []):
        if feat["rank"] > max_rank or not bboxes_overlap(feat["bbox"], query_bb):
            continue
        lines = [feat["coords"]] if feat["type"] == "LineString" else feat["coords"]
        base_w = 5 if feat["rank"] <= 3 else (4 if feat["rank"] <= 6 else 3)
        if z >= 8:
            base_w += 1
        bank_color = (108, 166, 202, 95) if feat["rank"] <= 5 else (126, 176, 206, 75)
        water_color = (26, 94, 146, 245) if feat["rank"] <= 5 else (44, 114, 162, 222)
        for line in lines:
            if len(line) < 2:
                continue
            pts = [to_hi(lon, lat) for lon, lat in line]
            draw.line(pts, fill=bank_color, width=base_w + 2, joint="curve")
            draw.line(pts, fill=water_color, width=base_w, joint="curve")

    # 2b. Supplemental tactical rivers (Chishui, Yudu) rendered smoothly with tapered width
    for sr in SMOOTH_SUPP_RIVERS:
        if z < sr["min_z"] or not bboxes_overlap(sr["bbox"], query_bb):
            continue
        pts = [to_hi(lon, lat) for lon, lat in sr["pts"]]
        n_pts = len(pts)
        if n_pts < 2:
            continue
        segs = 3
        for s_idx in range(segs):
            i0 = (s_idx * (n_pts - 1)) // segs
            i1 = ((s_idx + 1) * (n_pts - 1)) // segs + 1
            chunk = pts[i0:i1]
            if len(chunk) < 2:
                continue
            w = (2 if z <= 6 else (3 if z == 7 else 4)) + (1 if s_idx == 2 else 0)
            draw.line(chunk, fill=(108, 166, 202, 92), width=w + 2, joint="curve")
            draw.line(chunk, fill=(32, 102, 152, 238), width=w, joint="curve")

    # 3. Lakes
    lake_rank = 5.0 if z <= 5 else (8.0 if z <= 6 else 12.0)
    for feat in ne.get("lakes", []):
        if feat["rank"] > lake_rank or not bboxes_overlap(feat["bbox"], query_bb):
            continue
        polys = [feat["coords"]] if feat["type"] == "Polygon" else feat["coords"]
        for poly in polys:
            if not poly or len(poly[0]) < 3:
                continue
            pts = [to_hi(lon, lat) for lon, lat in poly[0]]
            draw.polygon(pts, fill=(154, 196, 220, 240), outline=(56, 118, 160, 232))

    return hi.resize((256, 256), Image.Resampling.LANCZOS)


def process_tile(tile: tuple[int, int, int], ne: dict[str, list[dict]], rerender: bool) -> str:
    z, x, y = tile
    cache_path = TERRARIUM_CACHE / str(z) / str(x) / f"{y}.png"
    out_path = OUT_DIR / str(z) / str(x) / f"{y}.webp"

    if not cache_path.exists():
        if rerender:
            return "missing-cache"
        fetch_file(TERRARIUM_URL.format(z=z, x=x, y=y), cache_path)

    with Image.open(cache_path) as raw:
        elev = decode_terrarium(raw)
    shaded = render_hillshade(elev, z, y)
    merged = bake_hydrography(shaded, z, x, y, ne)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    merged.save(out_path, format="WEBP", quality=84, method=4)
    return "rendered"


def main() -> int:
    parser = argparse.ArgumentParser(description="Build unified hillshade + Natural Earth 1:10m hydrography WebP tiles.")
    parser.add_argument("--preset", choices=sorted(PRESETS.keys()), default="pilot")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--rerender", action="store_true")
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

    ne = load_natural_earth(args.rerender)

    rendered = failed = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        futs = {pool.submit(process_tile, t, ne, args.rerender): t for t in tiles}
        for fut in concurrent.futures.as_completed(futs):
            tile = futs[fut]
            try:
                status = fut.result()
                if status == "rendered":
                    rendered += 1
                else:
                    failed += 1
                    print(f"WARN {tile}: {status}", file=sys.stderr)
            except (urllib.error.URLError, OSError, ValueError) as exc:
                failed += 1
                print(f"ERR  {tile}: {exc}", file=sys.stderr)

    total_bytes = sum(p.stat().st_size for p in OUT_DIR.rglob("*.webp")) if OUT_DIR.exists() else 0
    print(f"Done: rendered={rendered}, failed={failed}, total={total_bytes / 1024 / 1024:.2f} MB")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
