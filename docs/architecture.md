# 技术架构与实施设计（Architecture）

## 一、定位与约束

- **历史范围**：完整覆盖 `1934-10-10` 至 `1936-10-22`（743 天）四路红军长征与三大主力会师全过程：红一方面军（中央纵队及红一、三、五、八、九军团）、红二方面军、红四方面军、红二十五军，以及 17 支国民党军追堵纵队。
- **核心能力**：高精度地形水系底图、现代省县边界空间网格实时对照、逐日机动与动态封锁线突破推演、全局防碰撞标签引擎、宣纸浅色 / 夜间指挥部双主题、战役自动巡演、四路兵力对比剖面与 `?edit=1` 在线标绘直存。
- **技术与许可约束**：全栈 MIT 兼容；零第三方前端框架、零打包器、原生 ES Modules 纯静态可部署。

## 二、三层零依赖渲染与脏标记架构

| 层级 | DOM 载体 | 核心模块 | 设计要点 |
| --- | --- | --- | --- |
| **L1 高精地形底图** | 原生 `<canvas>` | `js/map/tile-engine.js` | 离线预渲染 `tiles/{z}/{x}/{y}.webp`（Hillshade + 分层设色 + 1:10m 水系）；内置 `flyTo` / `fitBboxAnimated` 三次缓动运镜；夜间模式通过 CSS 滤镜与暗色基底融合 |
| **L2 现代政区层** | 原生 `<canvas>` | `js/map/admin-layer.js`、`js/data/admin-index.js` | `provinces.json` 随首屏包加载；2.1 MB `counties.json` 仅在缩放 `zoom >= 6.2` 或查询详情时懒加载，并建 `1°×1°` 空间网格桶索引实现 O(1) 悬停识别 |
| **L3 态势沙盘层** | 原生 `<svg>` | `js/map/tactical-layer.js`、`js/map/label-placer.js` | 5 级兵力自适应贝塞尔曲线箭头、动态封锁线、分化图符；`LabelPlacer` 按优先级（高亮部队 > 关键战役 > 活跃单位 > 封锁线 > 箭头 > 普通节点 > 水系）做多方位屏幕碰撞避让 |

**三层脏标记调度（`js/core/store.js`）**：

- `viewport`（平移、缩放、运镜）：仅重绘 L1/L2/L3 画布与比例尺，**绝不触碰右侧指挥台、图例或时间轴 DOM**，保证拖拽帧率稳定且列表滚动位置不丢失。
- `time`（日期推进、阶段跳转）：同步更新态势层、时间轴游标、顶部阶段胶囊及当前窗口指标。
- `ui`（切换 Tab、筛选部队、点击选点）：局部刷新 4-Tab 指挥台（`态势` / `部署` / `大事` / `详情`）与底部图例。
- `theme`（切换宣纸 / 暗夜主题）：写入 `localStorage('lm-theme')` 并触发画布重绘。

## 三、数据单一事实源与质量门

所有权威数据以 JSON 存于 `data/`，受 9 份 `schema/*.schema.json` 与 `scripts/validate.mjs` 双重约束：

1. `data/units.json`：27 支敌我编制树、分期将领 `command_periods`、曲率偏置 `curve_bias` 与线路备注 `route_note`。
2. `data/tracks/<unit_id>.json`：26 条轨迹共 282 个实采 SRTM 高程节点。
3. `data/campaigns.json`：11 个连续阶段、`corps_deployments`（阶段部署）、`battle_comparison`（重点战例敌我对比）与 `maneuvers`（战术态势箭头）。
4. `data/barriers.json` / `data/hydro.json` / `data/quotes.json` / `data/figures.json` / `data/key-events.json` / `data/references.json`。
5. `data/bundle.json`：由 `scripts/build_bundle.mjs` 合包生成，将首屏核心数据请求合并为 1 次；`scripts/serve.mjs` 在 `?edit=1` 直接保存后自动同步重建该包。
