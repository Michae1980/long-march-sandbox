<div align="center">

# Long March Sandbox · 红军长征路线沙盘

**English** · [简体中文 (Chinese)](./README_ZH.md)

An interactive, zero-dependency tactical & terrain sandbox reconstructing the daily maneuvers of all four Red Army routes, Nationalist pursuit columns, and dynamic blockade lines (1934.10 — 1936.10).

[**Launch English Demo**](https://michae1980.github.io/long-march-sandbox/?lang=en) · [**中文在线体验**](https://michae1980.github.io/long-march-sandbox/?lang=zh) · [**GitHub Repository**](https://github.com/Michae1980/long-march-sandbox)

</div>

> [!NOTE]
> **Bilingual Edition (`EN / 中文`)**: Switch languages anytime from the top-right `EN / 中文` toggle button, or link directly to `?lang=en` / `?lang=zh`. All 11 strategic stages, 27 military units, 357 waypoints, 17 historical figure perspectives, 24 key event dossiers, and 13 blockade lines are fully localized.

## Why This Sandbox?

Traditional Long March maps flatten two years of mountain warfare, river crossings, and counter-encirclement maneuvers into static red arrows. **Long March Sandbox** turns the entire 1934–1936 campaign into a playable, day-by-day geographic simulation:

- How did the Central Red Army maneuver across the Chishui River four times to break out of encirclement in Guizhou and Yunnan?
- Where exactly were the 1st, 2nd, 4th Front Armies, and the 25th Army on the same day—and how far away was the nearest Nationalist pursuit column?
- How much elevation did the Red Army climb crossing Jiajin Mountain (4,114 m) and the Zoige marshlands, and what modern counties do those historic crossings belong to today?

## Interactive Features & Live Deep Links

### 1. Day-by-Day Tactical Theater & Dynamic Blockades
Scrub any date from `1934-10-10` (Ruijin breakout) to `1936-10-22` (Huining–Jiangtaibao grand linkup). Track 27 opposing units simultaneously with configurable trail windows (`7d / 15d / 30d / Full`), 13 dynamic blockade lines that flip from *Active* to *Breached* on their historical dates, and automatic battlefield camera framing.
- [Try It Live: Four Crossings of the Chishui River →](https://michae1980.github.io/long-march-sandbox/?lang=en&campaign=chishui-maneuver)
- [Try It Live: Battle of the Xiangjiang River (4th Blockade) →](https://michae1980.github.io/long-march-sandbox/?lang=en&campaign=xiangjiang-battle)

### 2. Four Main Route Step-by-Step Tours
Follow any of the four major Red Army routes stop by stop—with elevation profiles, troop strength trajectories, modern province/county lookup, historical poems & quotes, and primary source citations.
- [Try It Live: 1st Front Army (Central Column) Tour →](https://michae1980.github.io/long-march-sandbox/?lang=en&tour=red-1-hq)
- [Try It Live: 2nd Front Army Route Tour →](https://michae1980.github.io/long-march-sandbox/?lang=en&tour=red-2)

### 3. 17 Historical Figure Perspectives (Red Army & Nationalist Commanders)
Step through 57 curated historical milestones from both sides of the conflict—comparing decision-making across Red Army leaders (Mao Zedong, Zhu De, Zhou Enlai, Peng Dehuai, Liu Bocheng, He Long, Xu Xiangqian, etc.) and Nationalist pursuit commanders (Chiang Kai-shek, Xue Yue, Zhou Hunyuan).
- [Try It Live: Mao Zedong Perspective →](https://michae1980.github.io/long-march-sandbox/?lang=en&figure=mao-zedong)
- [Try It Live: Xue Yue (Nationalist Pursuit) Perspective →](https://michae1980.github.io/long-march-sandbox/?lang=en&figure=xue-yue)

### 4. Command Console, Elevation/Strength Charts & Cartographic Themes
Inspect live unit deployments, nearest enemy distance, cumulative direct vs. mountain mileage, clickable elevation & 4-route strength comparison charts, and toggle between **Cartographic Paper (`☀ Paper`)** and **Night Command (`☾ Night`)** themes.
- [Try It Live: Snow Mountains & Marshlands Stage →](https://michae1980.github.io/long-march-sandbox/?lang=en&campaign=snow-grassland)

## Dataset Coverage

| Layer / Dataset | Scale | Notes |
| --- | ---: | --- |
| **Military Units** | 27 units | 4 main Red Army routes, Central Column corps, and 17 Nationalist pursuit/blocking columns |
| **Daily Tracks & Waypoints** | 26 tracks · 357 waypoints | 282 elevation-sampled nodes with daily interpolation and primary source attribution |
| **Strategic Stages** | 11 campaigns | Stage summaries, bounding boxes, force comparisons, and corps deployments |
| **Dynamic Blockade Lines** | 13 lines | Active date windows, defenders, breach dates, and breach coordinates |
| **Historical Figures** | 17 figures · 57 milestones | 14 Red Army + 3 Nationalist commanders with key decisions and roles |
| **Key Event Dossiers** | 24 dossiers | Background, key decision, historical outcome, and linked figures |
| **Hydrology & Quotes** | 13 rivers · 11 quotes | Theater waterways (Xiang, Wu, Chishui, Jinsha, Dadu, etc.) & historical poems |
| **Modern Admin Boundaries** | 34 provinces · 2,179 counties | Lazy-loaded county index for real-time hover & waypoint modern-admin lookup |

## Keyboard Shortcuts & Shareable URL Parameters

| Shortcut / Parameter | Action |
| --- | --- |
| `Space` | Play / Pause daily simulation |
| `←` / `→` (`Shift` + `←`/`→`) | Step 1 day (or 7 days with `Shift`) / Prev & Next stop in Tour or Figure mode |
| `/` or `Cmd/Ctrl + K` | Open Command Palette Search (stages, units, figures, places, blockades, rivers) |
| `Esc` | Close menus/search or exit active Tour / Figure perspective |
| `?lang=en` / `?lang=zh` | Launch directly in English or Simplified Chinese |
| `?campaign=<id>&date=YYYY-MM-DD` | Jump to a specific campaign stage and date |
| `?tour=<unit_id>` / `?figure=<fig_id>` | Open a step-by-step route tour or historical figure perspective |
| `?trail=7\|15\|30\|0` | Set track trail window in days (`0` = full route) |
| `?edit=1` | Enable the built-in browser waypoint & barrier calibration editor |

## Local Quickstart

Pure static ES Modules (`index.html` + `css/` + `js/` + `data/`)—no frontend build step or runtime bundler required.

```bash
git clone https://github.com/Michae1980/long-march-sandbox.git
cd long-march-sandbox

# Run syntax check + full dataset schema & integrity validation
npm run check

# Serve locally (any static HTTP server works)
python3 -m http.server 8080
```

Open `http://localhost:8080/?lang=en` (English) or `http://localhost:8080/?lang=zh` (Chinese).

> [!TIP]
> **Scripts**:
> - `npm run check` — Runs `scripts/check-syntax.mjs` (all JS modules) and `scripts/validate.mjs` (schema, coordinate bounds, date chronology, and cross-reference checks).
> - `npm run build:bundle` — Rebuilds `data/bundle.json` from the modular source files under `data/`.

## Contributing & License

Contributions improving historical precision, primary source citations, English terminology, or cartographic rendering are welcome via pull requests. Please run `npm run check` and ensure `failures=0, warnings=0` before submitting.

Released under the [MIT License](./LICENSE).
