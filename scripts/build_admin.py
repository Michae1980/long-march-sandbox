#!/usr/bin/env python3
"""
Build modern China administrative boundary layers (province + county/county-level city)
strictly from Public Domain / PDDL sources in geoBoundaries gbOpen (100% MIT-compatible):
  - CHN ADM1: Public Domain (34 provinces / autonomous regions / municipalities)
  - CHN ADM2: ODC PDDL v1.0 Public Domain (2,179 counties & county-level cities)

Note: CHN ADM3 is intentionally excluded because its upstream source uses ODbL 1.0.

Outputs compact JSON files under data/admin/:
  - provinces.json  (ADM1)
  - counties.json   (ADM2, county & county-level city boundaries)
"""
from __future__ import annotations

import json
import os
import pathlib
import ssl
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
CACHE_DIR = ROOT / "tiles_cache" / "geoboundaries"
OUT_DIR = ROOT / "data" / "admin"

API_BASE = "https://www.geoboundaries.org/api/current/gbOpen/CHN/{level}/"
CLIP_BBOX = (88.0, 17.0, 126.0, 44.0)

PROVINCE_ZH = {
    "Anhui Province": "安徽省",
    "Beijing Municipality": "北京市",
    "Chongqing Municipality": "重庆市",
    "Fujian Province": "福建省",
    "Gansu Province": "甘肃省",
    "Guangdong Province": "广东省",
    "Guangxi Zhuang Autonomous Region": "广西壮族自治区",
    "Guizhou Province": "贵州省",
    "Hainan Province": "海南省",
    "Hebei Province": "河北省",
    "Heilongjiang Province": "黑龙江省",
    "Henan Province": "河南省",
    "Hong Kong Special Administrative Region": "香港特别行政区",
    "Hubei Province": "湖北省",
    "Hunan Province": "湖南省",
    "Inner Mongolia Autonomous Region": "内蒙古自治区",
    "Jiangsu Province": "江苏省",
    "Jiangxi Province": "江西省",
    "Jilin Province": "吉林省",
    "Liaoning Province": "辽宁省",
    "Macau Special Administrative Region": "澳门特别行政区",
    "Ningxia Hui Autonomous Region": "宁夏回族自治区",
    "Qinghai Province": "青海省",
    "Shaanxi Province": "陕西省",
    "Shandong Province": "山东省",
    "Shanghai Municipality": "上海市",
    "Shanxi Province": "山西省",
    "Sichuan Province": "四川省",
    "Taiwan Province": "台湾省",
    "Tianjin Municipality": "天津市",
    "Tibet Autonomous Region": "西藏自治区",
    "Xinjiang Uyghur Autonomous Region": "新疆维吾尔自治区",
    "Yunnan Province": "云南省",
    "Zhejiang Province": "浙江省",
}

# Key county / county-level city Chinese name overrides along Long March corridors & Central China
COUNTY_ZH = {
    "Ruijinshi": "瑞金市", "Yuduxian": "于都县", "Xinfengxian": "信丰县", "Anyuanxian": "安远县",
    "Ruchengxian": "汝城县", "Guidongxian": "桂东县", "Yizhangxian": "宜章县", "Linwuxian": "临武县",
    "Daoxian": "道县", "Jianghuayaozuzizhixian": "江华县", "Quanzhouxian": "全州县", "Xinganxian": "兴安县",
    "Guanyangxian": "灌阳县", "Ziyuanxian": "资源县", "Tongdaodongzuzizhixian": "通道县",
    "Lipingxian": "黎平县", "Huangpingxian": "黄平县", "Yuqingxian": "余庆县", "Wenganxian": "瓮安县",
    "Zunyixian": "遵义县", "Zunyishi": "遵义市", "Tongzixian": "桐梓县", "Xishuixian": "习水县",
    "Chishuishi": "赤水市", "Renhuai": "仁怀市", "Renhuaishi": "仁怀市", "Gulinxian": "古蔺县",
    "Xuyongxian": "叙永县", "Weixinxian": "威信县", "Xifengxian": "息烽县", "Longlixian": "龙里县",
    "Guiyangshi": "贵阳市", "Kunmingshi": "昆明市", "Xundianhuizuyizuzizhixian": "寻甸县",
    "Luquanyizumiaozuzizhixian": "禄劝县", "Huilixian": "会理县", "Dechangxian": "德昌县",
    "Xichangshi": "西昌市", "Mianningxian": "冕宁县", "Shimianxian": "石棉县", "Ludingxian": "泸定县",
    "Baoxingxian": "宝兴县", "Xiaojinxian": "小金县", "Songpanxian": "松潘县", "Ruoergaixian": "若尔盖县",
    "Diebuxian": "迭部县", "Tanchangxian": "宕昌县", "Tongweixian": "通渭县", "Huiningxian": "会宁县",
    "Wuqixian": "吴起县", "Zhidanxian": "志丹县", "Yananshi": "延安市", "Wuhanshi": "武汉市",
    "Changshashi": "长沙市", "Nanchangshi": "南昌市", "Chengdushi": "成都市", "Chongqingshi": "重庆市",
    "Xianshi": "西安市", "Zhengzhoushi": "郑州市", "Hefeishi": "合肥市", "Lanzhoushi": "兰州市",
}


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


def fetch_json(url: str) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": "long-march-sandbox/0.2 (MIT)"})
    with urllib.request.urlopen(req, timeout=60, context=SSL_CTX) as resp:
        return json.loads(resp.read().decode("utf-8"))


def download_level(level: str) -> pathlib.Path:
    cache_path = CACHE_DIR / f"CHN-{level}.geojson"
    if cache_path.exists() and cache_path.stat().st_size > 1000:
        return cache_path
    meta = fetch_json(API_BASE.format(level=level))
    gj_url = meta.get("simplifiedGeometryGeoJSON") or meta.get("gjDownloadURL")
    if not gj_url:
        raise RuntimeError(f"No GeoJSON URL returned by geoBoundaries for {level}")
    print(f"Downloading geoBoundaries CHN {level} ({meta.get('boundaryLicense', '')})...")
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(gj_url, headers={"User-Agent": "long-march-sandbox/0.2 (MIT)"})
    with urllib.request.urlopen(req, timeout=120, context=SSL_CTX) as resp:
        cache_path.write_bytes(resp.read())
    return cache_path


def simplify_ring(ring: list[list[float]], tol: float) -> list[list[float]]:
    if len(ring) <= 4:
        return [[round(p[0], 3), round(p[1], 3)] for p in ring]
    out = [ring[0]]
    tol2 = tol * tol
    for pt in ring[1:-1]:
        dx = pt[0] - out[-1][0]
        dy = pt[1] - out[-1][1]
        if dx * dx + dy * dy >= tol2:
            out.append(pt)
    out.append(ring[-1])
    if len(out) < 4:
        return []
    return [[round(p[0], 3), round(p[1], 3)] for p in out]


def process_level(level: str, out_name: str, tol: float, license_label: str) -> None:
    src_path = download_level(level)
    doc = json.loads(src_path.read_text(encoding="utf-8"))
    items = []

    for feat in doc.get("features", []):
        geom = feat.get("geometry")
        if not geom:
            continue
        props = feat.get("properties") or {}
        raw_name = str(props.get("shapeName") or "").strip()
        if not raw_name:
            continue
        if level == "ADM1":
            name = PROVINCE_ZH.get(raw_name, raw_name)
        else:
            name = COUNTY_ZH.get(raw_name, raw_name)

        polys = [geom["coordinates"]] if geom["type"] == "Polygon" else (
            geom["coordinates"] if geom["type"] == "MultiPolygon" else []
        )
        rings = []
        min_x = min_y = 999.0
        max_x = max_y = -999.0
        best_ring = None
        best_span = -1.0

        for poly in polys:
            if not poly or not poly[0]:
                continue
            r = simplify_ring(poly[0], tol)
            if len(r) < 4:
                continue
            xs = [p[0] for p in r]
            ys = [p[1] for p in r]
            rx0, rx1, ry0, ry1 = min(xs), max(xs), min(ys), max(ys)
            span = (rx1 - rx0) * (ry1 - ry0)
            if span > best_span:
                best_span = span
                best_ring = (rx0, ry0, rx1, ry1)
            min_x, min_y = min(min_x, rx0), min(min_y, ry0)
            max_x, max_y = max(max_x, rx1), max(max_y, ry1)
            rings.append(r)

        if not rings or best_ring is None:
            continue
        if max_x < CLIP_BBOX[0] or min_x > CLIP_BBOX[2] or max_y < CLIP_BBOX[1] or min_y > CLIP_BBOX[3]:
            continue

        at = [round((best_ring[0] + best_ring[2]) / 2.0, 3), round((best_ring[1] + best_ring[3]) / 2.0, 3)]
        items.append({
            "n": name,
            "b": [round(min_x, 3), round(min_y, 3), round(max_x, 3), round(max_y, 3)],
            "c": at,
            "r": rings,
        })

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    out_path = OUT_DIR / out_name
    payload = {
        "source": f"geoBoundaries gbOpen CHN {level} ({license_label})",
        "level": level,
        "count": len(items),
        "items": items,
    }
    out_path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    kb = out_path.stat().st_size / 1024
    print(f"Wrote {out_path.relative_to(ROOT)}: {len(items)} units ({kb:.1f} KB)")


def main() -> int:
    # Remove any legacy ODbL or unused intermediate files
    legacy_pref = OUT_DIR / "prefectures.json"
    if legacy_pref.exists():
        legacy_pref.unlink()
    process_level("ADM1", "provinces.json", tol=0.04, license_label="Public Domain")
    process_level("ADM2", "counties.json", tol=0.02, license_label="ODC PDDL v1.0 Public Domain")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
