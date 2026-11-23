# 红军长征路线沙盘 · Long March Sandbox

面向 **1934 年 10 月—1936 年 10 月** 红军长征的高精度地形与敌我态势动态可视化沙盘。首版聚焦**中央红军（红一方面军，1934-10-10 至 1935-10-19）**逐日机动、敌我追堵纵队位置、动态封锁线突破与重点战区微观推演，数据结构原生预留红二/四方面军与红二十五军扩展接口。

核心工程原则：
- **MIT 全栈许可**：原创代码、样式、脚本与数据均为 MIT；地理底图与高程仅使用公有领域（Public Domain）或 MIT 兼容公开来源，详见 `THIRD_PARTY_NOTICES.md`。
- **零第三方前端框架**：离线预渲染走廊高精地形瓦片（原生 `<canvas>`）+ 原生 `<svg>` 地理骨架与敌我态势层，无打包器、无运行时外部依赖。
- **史料可追溯与可持续更新**：每条行军节点、封锁线与战例均强制带 `source`（出处）与 `confidence`（可信度），由 `scripts/validate.mjs` 守卫数据契约；规划内置浏览器 `?edit=1` 沙盘标绘导出模式，降低持续勘误成本。

## 目录结构

```text
long-march-sandbox/
├── LICENSE                     # MIT 许可证
├── THIRD_PARTY_NOTICES.md      # 第三方地理数据与许可声明
├── package.json                # 校验与本地任务脚本
├── docs/
│   ├── prior-art.md            # 立项同类开源项目调研留痕
│   └── architecture.md         # 技术架构、数据模型与里程碑设计
├── schema/                     # JSON Schema 契约（units / track / barriers / campaigns）
├── data/                       # 人类可读的单一事实源
│   ├── units.json              # 敌我编制树（红一方面军 + 主要追堵国军）
│   ├── barriers.json           # 动态封锁线与包围圈
│   ├── campaigns.json          # 战略阶段、微距视口与态势箭头
│   └── tracks/                 # 逐日机动轨迹（按部队拆文件）
└── scripts/
    └── validate.mjs            # 零依赖数据契约、地理距离与合规质量门
```

## 快速校验

需要 Node.js 18+：

```bash
npm run validate
# 或直接执行：node scripts/validate.mjs
```

## 当前阶段

- **M0（已完成）**：同类开源项目调研留痕、MIT 仓库初始化、架构文档、核心 JSON Schema、中央红军最小骨架数据与 `scripts/validate.mjs` 质量门。
- **M1（下一步）**：离线走廊高精地形瓦片管道（AWS Terrarium SRTM → Hillshade WebP）+ 湘江战役与四渡赤水双战区可运行原型。
