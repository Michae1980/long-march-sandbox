# 第三方数据与许可声明（THIRD_PARTY_NOTICES）

本项目全部原创代码、样式、构建与校验脚本、文档及原创整理的行军轨迹/态势数据均以 **MIT License**（见根目录 `LICENSE`）发布。

为保障全栈可商用与自由再分发，本项目在引入任何第三方地理底图、高程数据或行政区划时严格执行**许可白名单**，仅允许引入公有领域（Public Domain / PDDL）、CC0、MIT、BSD、Apache-2.0 或 CC BY 4.0（非 NC、非 SA）来源，**禁止混入 GPL、ODbL 或 CC BY-NC-SA 传染性数据**。

## 已引入的第三方公开数据源

| 数据层 | 来源 | 许可 | 用途与处理说明 |
| --- | --- | --- | --- |
| **高程与多向山体阴影底图（DEM）** | [AWS Terrain Tiles（Terrarium PNG）](https://registry.opendata.aws/terrain-tiles/)，陆地高程主源为 NASA/USGS SRTM 30m | 公有领域（SRTM/USGS Public Domain） | 构建期离线抓取，本地计算双光源山体阴影（Hillshade）、分层高程设色与等高线，合并水系输出至 `tiles/{z}/{x}/{y}.webp`；原始缓存不入库 |
| **真实精细水系、湖泊与海洋** | [Natural Earth 1:10m Physical Vectors](https://www.naturalearthdata.com/)（`ne_10m_rivers_lake_centerlines`、`ne_10m_lakes`、`ne_10m_ocean`） | 公有领域（Public Domain） | 与高程山体阴影离线烘焙合并为单一高精地形底图图层（`tiles/{z}/{x}/{y}.webp`），还原中国中东部与西南西北真实曲折河道、湖泊与海岸线 |
| **现代中国行政区划（省级）** | [geoBoundaries gbOpen CHN ADM1](https://www.geoboundaries.org/)（William & Mary geoLab） | 公有领域（Public Domain） / CC BY 4.0 署名 | 经 `scripts/build_admin.py` 简化并匹配规范中文省名，输出至 `data/admin/provinces.json` |
| **现代中国行政区划（县 / 县级市）** | [geoBoundaries gbOpen CHN ADM2](https://www.geoboundaries.org/)（William & Mary geoLab） | ODC PDDL v1.0（Public Domain） / CC BY 4.0 署名 | 包含 2,179 个县与县级市边界，经 `scripts/build_admin.py` 简化并输出至 `data/admin/counties.json`（故意排除采用 ODbL 1.0 的 ADM3） |
| **中国县/县级市中文地名索引** | [Administrative-divisions-of-China](https://github.com/modood/Administrative-divisions-of-China)（民政部/国家统计局公开区划名录） | WTFPL（公有领域等效，MIT 兼容） | 构建期通过 `scripts/enrich_admin_zh.py` 结合省级多边形消歧，将 `data/admin/counties.json` 的县/县级市名称全量补全为规范中文；原始缓存不入库 |
| **长征行军轨迹、封锁线与战术态势** | 本项目依据公开权威史料原创整理 | MIT | 每条记录均在 `source` 字段标注史料出处与 `confidence` 可信度 |

## 明确排除的来源

- **不引入** OpenStreetMap 原始数据库切片及 geoBoundaries CHN ADM3（ODbL 1.0 具有 Share-Alike 衍生数据库约束）。
- **不引入** 高德/百度/腾讯等商业在线地图瓦片（存在商用授权与坐标系偏移限制）。
- **不引入** 任何 GPL / AGPL / CC BY-NC-SA 数据集。
