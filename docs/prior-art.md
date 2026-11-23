# 新项目立项同类开源项目调研（Prior Art）

- **项目目标**：构建 MIT 许可、零第三方前端框架的红军长征高精度地形与敌我态势动态沙盘（首版聚焦中央红军，支持封锁线动态推演与持续更新）。
- **检索日期**：2026-11-23
- **检索方式**：Web 多轮概念词检索（`site:github.com`）+ 逐一访问候选仓库 GitHub 主页核验星数、License、最近提交与 README 原文。

## 一、检索台账

| 轮次 | 查询词 | 检索焦点 | 有效候选 |
| --- | --- | --- | --- |
| 1 | `site:github.com 长征 地图 OR 路线 OR 沙盘` | 中文长征专题 | 无高契合沙盘 |
| 2 | `site:github.com "long march" map OR geojson OR route` | 英文长征路线与历史地图 | `youxuels/long-march-map`、`DeanChensj/jiangshan-map` |
| 3 | `site:github.com "红军长征" OR "长征路线" map OR geojson OR echarts OR cesium OR leaflet` | 中文 GIS/长征专项补查 | `youxuels/long-march-map`（另见单点 3D 遗址项目，不入短名单） |
| 4 | `site:github.com military campaign map timeline OR "troop movement" map` | 历史军事战役时间轴 | `DeanChensj/jiangshan-map` |
| 5 | `site:github.com "orbat-mapper" OR "military" "map" "scenario" timeline open source` | 军事编制与敌我态势推演 | `orbat-mapper/orbat-mapper` |
| 6 | `site:github.com "frontline" OR "battle" "map" "timeline" geojson OR svg OR canvas` | 战线演变、纯静态战役引擎 | `keithligh/cinematic-3d-battle-engine`、`leafsy/wwi-explorer` |

## 二、候选仓库核验对比（2026-11-23 主页实测）

| 仓库 | ⭐ | 最近提交 | License | 技术栈与数据源 | 契合度 | 建议动作 |
| --- | --- | --- | --- | --- | --- | --- |
| [youxuels/long-march-map](https://github.com/youxuels/long-march-map) | 4 | 约 5 个月前（1 commit） | README 写 MIT（无独立 LICENSE 文件） | 单 HTML + Leaflet.js + 高德在线瓦片（WGS-84→GCJ-02）；14 个简化点位 | 低 | 只读思路（不复用） |
| [orbat-mapper/orbat-mapper](https://github.com/orbat-mapper/orbat-mapper) | 182 | 4 天前（v1.31.0） | MIT | TypeScript + Vue + MapLibre GL + milsymbol；支持离线 PMTiles 与高程设色底图 | 中 | 只读架构与建模思路 |
| [keithligh/cinematic-3d-battle-engine](https://github.com/keithligh/cinematic-3d-battle-engine) | 12 | 2 个月前（31 commits） | MIT（示例文案 CC BY 4.0） | 零构建纯静态 + Three.js；离线抓取 AWS Terrarium（SRTM 公有领域）+ EOX Sentinel-2 | 中高 | 重点借鉴取数管道与校验思路 |
| [DeanChensj/jiangshan-map](https://github.com/DeanChensj/jiangshan-map) | 8.9k | 16 小时前（512 commits） | GPL-3.0（含 CHGIS 条款） | 零打包纯静态 + VLQ 矢量；v1.4.0 含长征双阵营故事线与 Ghost Diff | 中低 | 严守红线：仅看交互理念，零复用 |
| [leafsy/wwi-explorer](https://github.com/leafsy/wwi-explorer) | 4 | 7 年前（已停更） | MIT | D3.js + TSV/GeoJSON（`events.tsv`、`battles.geojson`） | 低 | 仅作参考（停更 >12 个月） |

## 三、调研结论与吸收要点

- **立项结论**：**自建**（核心代码与精修数据全部以 MIT 原创编写，不直接依赖或 fork 上述仓库）。直接做长征的仓库仅停留在 14 个简化点位 + 高德商业瓦片；成熟军事推演项目要么重度绑定 Vue/MapLibre，要么采用与 MIT 冲突的 GPL-3.0。
- **直接吸收的 3 项工程思路**：
  1. **免密钥高精地形取数**：采用 AWS Terrain Tiles（Terrarium PNG，SRTM/USGS 公有领域）离线抓取长征走廊高程并本地合成 Hillshade WebP 瓦片。
  2. **编制与编辑会话模型**：吸收 `orbat-mapper` 的「阶段绑定视口（`bbox`）」「编制树显隐」「编辑会话 `commit-on-settle`」设计。
  3. **硬性史料出处门禁**：吸收 `cinematic-3d-battle-engine` 将 `source` 设为质量门必填校验的实践，无出处数据拒绝通过门禁。
