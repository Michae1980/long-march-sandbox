# 第三方数据与许可声明（THIRD_PARTY_NOTICES）

本项目全部原创代码、样式、构建与校验脚本、文档及原创整理的行军轨迹/态势数据均以 **MIT License**（见根目录 `LICENSE`）发布。

为保障全栈可商用与自由再分发，本项目在引入任何第三方地理底图、高程数据或工具时严格执行**许可白名单**，仅允许引入公有领域（Public Domain）、CC0、MIT、BSD、Apache-2.0 或 CC BY 4.0（非 NC、非 SA）来源，**禁止混入 GPL、ODbL 或 CC BY-NC-SA 传染性数据**。

## 计划与已引入的第三方公开数据源

| 数据层 | 来源 | 许可 | 用途与处理说明 |
| --- | --- | --- | --- |
| **高程与山体阴影底图（DEM）** | [AWS Terrain Tiles（Terrarium PNG）](https://registry.opendata.aws/terrain-tiles/)，陆地高程主源为 NASA/USGS SRTM 30m | 公有领域（SRTM/USGS Public Domain） | 构建期按长征走廊缓冲区离线抓取，本地计算光照山体阴影（Hillshade）与分层设色，输出为静态 `tiles/{z}/{x}/{y}.webp` 并用于轨迹海拔采样；原始缓存不入库 |
| **宏观省界与地理基底** | [Natural Earth 1:10m Cultural & Physical Vectors](https://www.naturalearthdata.com/) | 公有领域（Public Domain） | 提供长征沿线现代省界参照与宏观地理轮廓；构建期按视野裁剪简化，原始下载物不入库 |
| **核心战区水系、关隘与行军态势** | 本项目依据公开权威史料原创整理与矢量化 | MIT | 湘江、乌江、赤水河、金沙江、大渡河等关键水系及红军/国军态势数据，每条记录均在 `source` 字段标注史料出处 |

## 明确排除的来源

- **不引入** OpenStreetMap 原始数据库切片（ODbL 1.0 具有 Share-Alike 衍生数据库约束）。
- **不引入** 高德/百度/腾讯等商业在线地图瓦片（存在商用授权与坐标系偏移限制）。
- **不引入** 任何 GPL / AGPL / CC BY-NC-SA 数据集。
