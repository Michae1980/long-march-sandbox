# 红军长征路线沙盘 · Long March Sandbox

面向 **1934 年 10 月—1936 年 10 月** 红军长征的高精度地形水系、现代行政区划对照与敌我态势动态可视化沙盘。完整覆盖**红一方面军（中央纵队及红一、三、五、八、九军团）、红二方面军、红四方面军、红二十五军**四路红军全线逐日机动、17 支国民党军追堵纵队位置、动态封锁线突破、17 位红军与国军对照人物视角及 24 篇关键节点纪要。

核心工程原则：
- **MIT 全栈许可**：原创代码、样式、脚本与数据均为 MIT；地理底图、高程与行政区划仅使用公有领域（Public Domain / PDDL）或 MIT 兼容公开来源，详见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。
- **零第三方前端框架、零打包器**：原生 ES Modules（`js/main.js`）+ 离线预渲染走廊高精地形瓦片（原生 `<canvas>`）+ 现代省县边界空间网格索引（原生 `<canvas>`）+ 原生 `<svg>` 态势与全局防碰撞标注层，纯静态可部署。
- **单一事实源与质量门闭环**：所有行军节点、封锁线、阶段部署、战役对比与引文均存于 `data/`，强制携带 `source`（史料出处）与 `confidence`（可信度），由 `scripts/validate.mjs` 与 `scripts/check-syntax.mjs` 守卫数据契约；内置按需懒加载的浏览器 `?edit=1` 沙盘标绘修订工具。

## 目录结构

```text
long-march-sandbox/
├── LICENSE                     # MIT 许可证
├── THIRD_PARTY_NOTICES.md      # 第三方地理数据与许可声明
├── package.json                # 校验、合包与本地预览脚本
├── index.html                  # 主入口（原生 ES Modules + 模块化 CSS）
├── css/                        # 设计令牌与双主题 / 布局 / 地图 / 组件 / 响应式样式
├── js/
│   ├── main.js                 # 应用协调器与三层脏标记渲染调度
│   ├── core/                   # 投影时间计算、DOM 工具与状态机
│   ├── data/                   # bundle 单请求加载器、县界空间网格索引、指令面板检索
│   ├── map/                    # 瓦片缓动运镜引擎、政区 Canvas、防碰撞标注、SVG 态势层
│   ├── ui/                     # 4-Tab 指挥台、剖面对比图、视角抽屉、指令搜索、比例时间轴
│   └── editor/                 # ?edit=1 按需懒加载标绘编辑器
├── schema/                     # 9 份 JSON Schema 契约
├── data/                       # 人类可读的单一事实源 + 合包产物 bundle.json
│   ├── units.json              # 27 支敌我编制树与时变将领
│   ├── campaigns.json          # 11 战略阶段、微距视口、军团部署、战例对比与态势箭头
│   ├── barriers.json           # 13 条动态封锁线与包围圈
│   ├── hydro.json              # 13 条核心战区水系
│   ├── figures.json            # 17 位历史人物视角（14 位红军将领 + 3 位国军追堵对照）
│   ├── key-events.json         # 24 篇关键节点纪要
│   ├── quotes.json             # 11 条地标诗词与史料引文
│   ├── tracks/                 # 26 条逐日/关键日机动轨迹（282 个实采海拔节点）
│   └── bundle.json             # npm run build:bundle 生成的静态首屏合包
└── scripts/                    # 语法检查、数据契约质量门、合包、高程采样与本地直存服务
```

## 快速命令

需要 Node.js 18+（Python `.venv` 仅在重新采样高程或离线重切地形瓦片时需要）：

```bash
# 重新生成首屏数据包 data/bundle.json
npm run build:bundle

# 递归语法检查 + 全量数据契约、外键、距离与合规质量门
npm run check

# 启动本地预览与 ?edit=1 直接保存服务（默认 http://127.0.0.1:8090/）
npm run serve
```
