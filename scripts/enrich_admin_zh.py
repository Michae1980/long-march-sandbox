#!/usr/bin/env python3
"""
Enrich data/admin/counties.json with official Chinese county / county-level city names
by matching geoBoundaries CHN ADM2 pinyin names against modood/Administrative-divisions-of-China
(WTFPL / Public-Domain equivalent, MIT-compatible) with province-polygon disambiguation
and macOS CoreFoundation ICU transliteration (zero third-party Python packages).

Usage:
  .venv/bin/python scripts/enrich_admin_zh.py
"""
from __future__ import annotations

import ctypes
import ctypes.util
import difflib
import json
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIV_DIR = ROOT / "tiles_cache" / "china_divisions"
PROV_PATH = ROOT / "data" / "admin" / "provinces.json"
COUNTIES_PATH = ROOT / "data" / "admin" / "counties.json"

ASCII_CLEAN_RE = re.compile(r"[^a-z0-9]+")
SUFFIX_TOKENS = (
    "zizhixian", "zizhizhou", "zizhiqi", "zizixian", "diqu", "meng",
    "xian", "shi", "qu", "qi",
)

# Common polyphonic Chinese characters in place names where ICU defaults to the non-toponym reading
POLYPHONIC_FIX = {
    "长": "chang", "重": "chong", "乐": "le", "都": "du", "单": "shan",
    "六": "lu", "厦": "xia", "番": "pan", "蚌": "beng", "泌": "bi",
    "莘": "shen", "睢": "sui", "柘": "zhe", "藁": "gao", "蠡": "li",
    "句": "ju", "歙": "she", "黟": "yi", "筠": "jun", "犍": "qian",
    "涪": "fu", "綦": "qi", "蔚": "yu", "朝": "chao", "沈": "shen",
    "区": "qu", "宁": "ning", "宿": "su", "藏": "zang", "阿": "a",
}

# macOS CoreFoundation CFStringTransform ("Any-Latin; Latin-ASCII")
_cf = ctypes.CDLL(ctypes.util.find_library("CoreFoundation"))
_kCFStringEncodingUTF8 = 0x08000100
_cf.CFStringCreateWithCString.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_uint32]
_cf.CFStringCreateWithCString.restype = ctypes.c_void_p
_cf.CFStringCreateMutableCopy.argtypes = [ctypes.c_void_p, ctypes.c_long, ctypes.c_void_p]
_cf.CFStringCreateMutableCopy.restype = ctypes.c_void_p
_cf.CFStringTransform.argtypes = [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_bool]
_cf.CFStringTransform.restype = ctypes.c_bool
_cf.CFStringGetCString.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_long, ctypes.c_uint32]
_cf.CFStringGetCString.restype = ctypes.c_bool
_cf.CFRelease.argtypes = [ctypes.c_void_p]
_TRANSFORM = _cf.CFStringCreateWithCString(None, b"Any-Latin; Latin-ASCII", _kCFStringEncodingUTF8)


def _icu_pinyin(text: str) -> str:
    s_ref = _cf.CFStringCreateWithCString(None, text.encode("utf-8"), _kCFStringEncodingUTF8)
    m_ref = _cf.CFStringCreateMutableCopy(None, 0, s_ref)
    _cf.CFStringTransform(m_ref, None, _TRANSFORM, False)
    buf = ctypes.create_string_buffer(256)
    _cf.CFStringGetCString(m_ref, buf, 256, _kCFStringEncodingUTF8)
    _cf.CFRelease(m_ref)
    _cf.CFRelease(s_ref)
    return ASCII_CLEAN_RE.sub("", buf.value.decode("utf-8", errors="ignore").lower())


def to_pinyin_keys(text: str) -> list[str]:
    k1 = _icu_pinyin(text)
    replaced = "".join(POLYPHONIC_FIX.get(ch, ch) for ch in text)
    k2 = _icu_pinyin(replaced)
    return [k1] if k1 == k2 else [k1, k2]


def strip_suffix(key: str) -> str:
    for suf in SUFFIX_TOKENS:
        if key.endswith(suf) and len(key) > len(suf) + 2:
            return key[: -len(suf)]
    return key


def point_in_ring(x: float, y: float, ring: list[list[float]]) -> bool:
    inside = False
    n = len(ring)
    j = n - 1
    for i in range(n):
        xi, yi = ring[i]
        xj, yj = ring[j]
        if ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / ((yj - yi) or 1e-12) + xi):
            inside = not inside
        j = i
    return inside


def find_province_name(lon: float, lat: float, provinces: list[dict]) -> str | None:
    for prov in provinces:
        b = prov["b"]
        if not (b[0] <= lon <= b[2] and b[1] <= lat <= b[3]):
            continue
        for ring in prov["r"]:
            if point_in_ring(lon, lat, ring):
                return prov["n"]
    return None


def main() -> int:
    prov_geo = json.loads(PROV_PATH.read_text(encoding="utf-8"))["items"]
    counties_doc = json.loads(COUNTIES_PATH.read_text(encoding="utf-8"))

    provs_raw = json.loads((DIV_DIR / "provinces.json").read_text(encoding="utf-8"))
    cities_raw = json.loads((DIV_DIR / "cities.json").read_text(encoding="utf-8"))
    areas_raw = json.loads((DIV_DIR / "areas.json").read_text(encoding="utf-8"))

    prov_by_code = {p["code"]: p["name"] for p in provs_raw}

    by_prov_full: dict[tuple[str, str], str] = {}
    by_prov_stem: dict[tuple[str, str], str] = {}
    prov_keys_map: dict[str, dict[str, str]] = {}
    by_global_full: dict[str, list[str]] = {}
    by_global_stem: dict[str, list[str]] = {}

    def register(zh_name: str, prov_name: str) -> None:
        for k_full in to_pinyin_keys(zh_name):
            if not k_full:
                continue
            k_stem = strip_suffix(k_full)
            by_prov_full.setdefault((prov_name, k_full), zh_name)
            prov_keys_map.setdefault(prov_name, {}).setdefault(k_full, zh_name)
            by_global_full.setdefault(k_full, []).append(zh_name)
            if k_stem and k_stem != k_full:
                by_prov_stem.setdefault((prov_name, k_stem), zh_name)
                prov_keys_map.setdefault(prov_name, {}).setdefault(k_stem, zh_name)
                by_global_stem.setdefault(k_stem, []).append(zh_name)

    for a in areas_raw:
        pname = prov_by_code.get(a.get("provinceCode", ""), "")
        register(a["name"], pname)
    for c in cities_raw:
        pname = prov_by_code.get(c.get("provinceCode", ""), "")
        register(c["name"], pname)

    total = zh_before = zh_after = 0
    unmatched_sample = []

    for item in counties_doc.get("items", []):
        total += 1
        raw_name = item["n"]
        if any("\u4e00" <= ch <= "\u9fff" for ch in raw_name):
            zh_before += 1
            zh_after += 1
            continue

        k_full = ASCII_CLEAN_RE.sub("", raw_name.lower())
        k_stem = strip_suffix(k_full)
        prov_name = find_province_name(item["c"][0], item["c"][1], prov_geo) or ""

        matched = (
            by_prov_full.get((prov_name, k_full))
            or by_prov_stem.get((prov_name, k_stem))
            or (by_global_full.get(k_full)[0] if by_global_full.get(k_full) else None)
            or (by_global_stem.get(k_stem)[0] if by_global_stem.get(k_stem) else None)
        )

        # Within-province high-confidence fuzzy match for minor romanization typos
        if not matched and prov_name in prov_keys_map:
            cand_map = prov_keys_map[prov_name]
            hits = difflib.get_close_matches(k_full, cand_map.keys(), n=1, cutoff=0.84)
            if not hits and len(k_stem) >= 4:
                hits = difflib.get_close_matches(k_stem, cand_map.keys(), n=1, cutoff=0.86)
            if hits:
                matched = cand_map[hits[0]]

        if matched:
            item["n"] = matched
            zh_after += 1
        elif len(unmatched_sample) < 20:
            unmatched_sample.append((raw_name, prov_name))

    counties_doc["source"] = "geoBoundaries gbOpen CHN ADM2 (ODC PDDL v1.0 Public Domain) + China MCA/NBS Names (WTFPL)"
    COUNTIES_PATH.write_text(
        json.dumps(counties_doc, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    pct = (zh_after / total * 100.0) if total else 0.0
    print(f"Enriched {COUNTIES_PATH.relative_to(ROOT)}: {zh_before} -> {zh_after}/{total} ({pct:.1f}%) Chinese names")
    if unmatched_sample:
        print(f"Sample unmatched ({total - zh_after} left): {unmatched_sample[:10]}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
