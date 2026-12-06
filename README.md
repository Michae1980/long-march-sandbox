<div align="center">

# 红军长征路线沙盘 · Long March Sandbox

**简体中文 (Chinese)** · [English](./README_EN.md)

零依赖、纯静态开源的 1934—1936 红军长征高精度战术与地形推演沙盘，逐日还原四路红军机动、国军追堵态势与动态封锁线突破。

[**中文在线体验**](https://michae1980.github.io/long-march-sandbox/?lang=zh) · [**English Live Demo**](https://michae1980.github.io/long-march-sandbox/?lang=en) · [**GitHub 仓库**](https://github.com/Michae1980/long-march-sandbox)

</div>

> [!NOTE]
> **中英双语支持（`EN / 中文`）**：点击右上角 `EN / 中文` 按钮即可实时切换全站界面与历史数据包语言，也支持通过 `?lang=zh` 或 `?lang=en` 直接分享对应语言视图。全部 11 个战略阶段、27 支部队、357 个行军节点、17 位人物视角、24 份关键节点纪要与 13 道动态封锁线均已完整本地化。

## 为什么做这个沙盘？

传统长征示意图往往把历时两年的山地机动、抢渡江河与反围剿穿插压缩成几条静态箭头。**红军长征路线沙盘**将 1934—1936 年全过程重构为可交互、可逐日回放的地理空间推演系统：

- 中央红军如何在云贵川交界处四渡赤水、跳出重围？
- 同一天里，红一、红二、红四方面军与红二十五军各自位于何处？最近的国军追堵纵队距离多少公里？
- 翻越夹金山（4,114 m）与穿越若尔盖草地的真实海拔变化有多剧烈？当年的重要渡口与会师地今天分别属于哪个省、市、县？

## 核心功能与直达链接

### 1. 逐日战局推演与动态封锁线
支持从 `1934-10-10`（瑞金突围）到 `1936-10-22`（会宁—将台堡三大主力会师）逐日回放。同屏追踪 27 支敌我部队，支持自定义轨迹拖尾窗口（`7天 / 15天 / 30天 / 全程`）、13 道随日期从「封锁中」切换为「已突破」的动态封锁线，以及自动战区镜头跟随。
- [直达体验：四渡赤水机动阶段 →](https://michae1980.github.io/long-march-sandbox/?lang=zh&campaign=chishui-maneuver)
- [直达体验：湘江战役（第四道封锁线）→](https://michae1980.github.io/long-march-sandbox/?lang=zh&campaign=xiangjiang-battle)

### 2. 四路红军主力逐程导览
支持沿红一方面军、红四方面军、红二方面军、红二十五军四条主线逐节点行军推演，联动海拔剖面、兵力变化曲线、现代省县政区对照、诗史引文与原始史料出处。
- [直达体验：红一方面军（中央纵队）逐程行军 →](https://michae1980.github.io/long-march-sandbox/?lang=zh&tour=red-1-hq)
- [直达体验：红二方面军逐程行军 →](https://michae1980.github.io/long-march-sandbox/?lang=zh&tour=red-2)

### 3. 17 位历史人物亲历视角（红军与国军对照）
内置 57 个关键历史足迹，可从毛泽东、朱德、周恩来、彭德怀、刘伯承、贺龙、徐向前等 14 位红军将领视角，以及蒋介石、薛岳、周浑元 3 位国民党军追堵指挥官对照视角，复盘关键抉择。
- [直达体验：毛泽东亲历视角 →](https://michae1980.github.io/long-march-sandbox/?lang=zh&figure=mao-zedong)
- [直达体验：薛岳（国军追堵）对照视角 →](https://michae1980.github.io/long-march-sandbox/?lang=zh&figure=xue-yue)

### 4. 战情指挥台、剖面图表与双主题切换
右侧四栏指挥台实时计算当日敌我态势、最近追堵距离、直线与折合山地累计里程，提供可点击跳转日期的海拔/兵力/四路对比剖面图，并支持 **宣纸军图浅色（`☀ 宣纸`）** 与 **夜间指挥部暗色（`☾ 暗夜`）** 主题切换。
- [直达体验：翻越雪山与穿越草地阶段 →](https://michae1980.github.io/long-march-sandbox/?lang=zh&campaign=snow-grassland)

## 数据规模与覆盖

| 数据层 | 规模 | 说明 |
| --- | ---: | --- |
| **敌我部队** | 27 支 | 四路红军主力、中央纵队各军团及 17 支国军追堵纵队 |
| **轨迹与节点** | 26 条轨迹 · 357 节点 | 282 个海拔采样点，支持日间插值与史料来源溯源 |
| **战略阶段** | 11 个阶段 | 阶段综述、战区视野框、战例敌我对比与军团部署 |
| **动态封锁线** | 13 道 | 激活时间区间、守军番号、突破日期与突破口坐标 |
| **历史人物** | 17 位 · 57 足迹 | 14 位红军将领 + 3 位国军追堵指挥官关键抉择记录 |
| **关键节点纪要** | 24 份 | 危局背景、关键抉择、结果影响与关联人物芯片 |
| **战区水系与诗史** | 13 条河道 · 11 条引文 | 湘江、乌江、赤水河、金沙江、大渡河等核心水系与诗词 |
| **现代行政区划** | 34 省 · 2,179 县级单元 | 县级数据按需懒加载，支持悬停与节点现代政区实时对照 |

## 快捷键与可分享 URL 参数

| 快捷键 / 参数 | 功能说明 |
| --- | --- |
| `Space` | 播放 / 暂停逐日推演 |
| `←` / `→`（`Shift` + `←`/`→`） | 逐日步进（按住 `Shift` 步进 7 天）/ 路线与人物导览切换上下节点 |
| `/` 或 `Cmd/Ctrl + K` | 打开全图命令面板检索（阶段、部队、人物、地名、封锁线、水系） |
| `Esc` | 关闭弹窗/菜单，或退出当前路线/人物导览 |
| `?lang=zh` / `?lang=en` | 直接以中文或英文模式打开 |
| `?campaign=<id>&date=YYYY-MM-DD` | 定位到指定战略阶段与日期 |
| `?tour=<unit_id>` / `?figure=<fig_id>` | 直接进入指定主力路线或历史人物视角 |
| `?trail=7\|15\|30\|0` | 设置轨迹拖尾天数（`0` 为全程轨迹） |
| `?edit=1` | 开启内置浏览器标绘修订模式 |

## 本地快速启动

项目采用原生 ES Modules（`index.html` + `css/` + `js/` + `data/`），无需前端构建工具或第三方框架依赖。

```bash
git clone https://github.com/Michae1980/long-march-sandbox.git
cd long-march-sandbox

# 运行全量 JS 语法检查与数据包 Schema / 交叉引用校验
npm run check

# 启动本地静态服务器
python3 -m http.server 8080
```

浏览器访问 `http://localhost:8080/?lang=zh`（中文）或 `http://localhost:8080/?lang=en`（英文）。

> [!TIP]
> **常用脚本**：
> - `npm run check`：依次执行 `scripts/check-syntax.mjs`（全部 JS 模块语法检查）与 `scripts/validate.mjs`（坐标范围、日期时序、引用完整性校验）。
> - `npm run build:bundle`：从 `data/` 下的模块化源文件重新生成 `data/bundle.json`。

## 参与贡献与开源协议

欢迎通过 Pull Request 补充史料出处、优化英文历史术语或改进地图视觉表现。提交前请运行 `npm run check` 并确保 `failures=0, warnings=0`。

本项目基于 [MIT License](./LICENSE) 开源。
