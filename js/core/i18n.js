/* Long March Sandbox — Bilingual i18n Engine (zh / en) (MIT) */
import { state } from './store.js';

export const ACT_LABELS_I18N = {
  zh: {
    march: '常规行军',
    forced_march: '昼夜急行军',
    crossing: '江河抢渡',
    battle: '重大战斗',
    mountain: '翻越雪山',
    grassland: '穿越草地',
    meeting: '重要会议',
    rest: '休整整编',
    join: '胜利会师',
    blocking: '阻击掩护',
    pursuit: '追剿堵截',
  },
  en: {
    march: 'March',
    forced_march: 'Forced March',
    crossing: 'River Crossing',
    battle: 'Major Battle',
    mountain: 'Snow Mountain',
    grassland: 'Marshlands',
    meeting: 'Key Conference',
    rest: 'Rest & Regroup',
    join: 'Forces Linkup',
    blocking: 'Blocking Action',
    pursuit: 'Pursuit & Interception',
  },
};

export const STRINGS = {
  zh: {
    pageTitle: '红军长征路线沙盘 · Long March Sandbox',
    pageDesc: '1934—1936 四路红军长征高精度地形水系、现代行政区划与敌我态势、动态封锁线推演沙盘（MIT 开源）',
    brandTitle: '红军长征路线沙盘',
    brandSub: '1934.10 — 1936.10 · 四路红军逐日机动与三大主力会师推演（MIT）',
    currentStageKicker: '当前阶段',
    defaultStageName: '长征机动阶段',
    searchBtn: '检索',
    filterBtn: '视角与图层',
    tabRoutes: '主力路线',
    tabFigures: '人物视角',
    tabCorps: '军团筛选',
    tabLayers: '图层底图',
    routesTitle: '选择主力路线逐程推演',
    corpsTitle: '红军军团独立显隐',
    corpsAll: '全选',
    corpsCentral: '仅中央纵队',
    layersBattleTitle: '战局态势图层',
    layerRed: '红军轨迹驻地',
    layerKmt: '国军追堵态势',
    layerBarriers: '动态封锁线',
    layerManeuvers: '战术态势箭头',
    layersBaseTitle: '底图与专题参照',
    layerTerrain: '地形水系融合',
    layerAdmin: '省 · 县级市界',
    layerGrid: '经纬网标尺',
    layerDeepOverlay: '深度战役叠加层',
    layerVideoRef: '视频推演参考',
    trailTitle: '轨迹拖尾窗口',
    trail7: '7天',
    trail15: '15天',
    trail30: '30天',
    trailAll: '全程',
    modeCommand: '推演',
    modeMinimal: '看图',
    modeAutoTour: '巡演',
    themeLightBtn: '☀ 宣纸',
    themeDarkBtn: '☾ 暗夜',
    themeToLightTitle: '切换为宣纸军图浅色主题',
    themeToDarkTitle: '切换为夜间指挥部暗色主题',
    langToggleTitle: 'Switch to English',
    keyNodeTag: '关键节点',
    keyNodeHint: '查看纪要 ›',
    legendCollapse: '收起',
    legendExpand: '展开',
    glyphMeeting: '★ 会议',
    glyphBattle: '◆ 激战',
    glyphCrossing: '◎ 抢渡',
    glyphMountain: '▲ 雪山/草地',
    glyphJoin: '✦ 会师',
    resetViewBtn: '中国全景',
    sideFullMap: '全图',
    sideSituation: '态势',
    tileStatusHint: '滚轮缩放 · 拖拽平移 · 悬停查现行政区 · / 检索 · 点击节点查溯源 · ← → 逐日',
    tileStatusVector: '当前为矢量沙盘基底（离线地形瓦片 tiles/ 生成后自动加载）',
    sideSheetTitle: '长征战情指挥台',
    sideTabSituation: '态势',
    sideTabDeploy: '部署',
    sideTabChronicle: '大事',
    sideTabDetail: '详情',
    sitKicker: '当日敌我态势',
    sitFallbackSummary: '拖动底部时间轴或切换阶段查看四路红军与国军追堵态势。',
    profileKicker: '主力剖面（点击跳转日期）',
    chartElev: '海拔',
    chartStrength: '兵力',
    chartCompare: '四路对比',
    activeBarriersKicker: '活跃封锁线',
    deployKicker: '阶段军团部署与将领',
    factionAll: '全部',
    factionRed: '红军',
    factionKmt: '国军',
    chronicleKicker: '编年大事流',
    scopeStage: '本阶段',
    scopeAll: '全线',
    playAria: '播放',
    pauseAria: '暂停',
    speedFmt: '{n}天/秒',
    mobileSideBtn: '指挥台',
    editModeBtn: '标绘修订',
    searchPlaceholder: '搜阶段 / 主线 / 军团 / 人物 / 关键节点 / 渡口 / 封锁线…',
    catAll: '全部',
    catCampaign: '阶段',
    catKeyEvent: '关键节点',
    catFigure: '人物',
    catUnit: '部队',
    catBarrier: '封锁线',
    catPlace: '地名/水系',
    searchEmpty: '未找到匹配的阶段、部队、人物或地名',
    hoverAdminPrefix: '今属：',
    hoverLmBadge: '长征相关',
    loadError: '数据加载失败：{msg}',
    legendStageFmt: '阶段 {idx}/{total} · {name}',
    legendDefault: '长征图例',
    legendMain: '主线',
    legendCorps: '军团',
    legendEnemy: '敌军',
    legendCmdNote: ' · 当时将领：{cmd}',
    legendSelectedTip: '已选中（再次单击取消）· {name}{cmd}{route}',
    legendUnselectedTip: '单击选中并开启动态箭头 · {name}{cmd}{route}',
    redFigGroup: '红军将领亲历视角（{n} 位）',
    kmtFigGroup: '国民党军追堵指挥官对照（{n} 位）',
    autoTourStageToast: '阶段巡演：{name}',
    kindCampaign: '阶段',
    kindKeyEvent: '关键节点',
    kindKmtFigure: '国军人物',
    kindRedFigure: '红军人物',
    kindMainRoute: '主线',
    kindCorps: '军团',
    kindEnemy: '敌军',
    kindBarrier: '封锁线',
    kindRiver: '水系',
    metaRiver: '战区河道',
    vrefPrefix: '▶ 参考视频：',
    strengthTbd: '兵力待补',
    strengthRange: '约 {lo}—{hi} 人',
    nearestEnemyNone: '当前窗口无追踪敌军',
    nearestEnemyFmt: '{name}（直线约 {km} km）',
    elevTbd: '待采样',
    posInactive: '未出发 / 已汇合',
    redMainFallback: '红军主力',
    metricElev: '参考海拔',
    metricDist: '累计里程',
    metricDistVal: '直线约 {direct} km（折合山地约 {mountain} km）',
    metricNearest: '最近追堵',
    barriersEmpty: '当日无激活封锁线',
    barrierBreached: '已突破',
    barrierActive: '封锁中',
    battleCmpKicker: '战例敌我对比',
    battleCmpRed: '红军兵力',
    battleCmpKmt: '国民党军',
    battleCmpTerrain: '地形条件：',
    battleCmpOutcome: '战局得失：',
    sourcePrefix: '来源：',
    deployCountFmt: '当日活跃：红军 {red} 支 · 国军追堵 {kmt} 支（单击定位溯源）',
    deployEmpty: '当前筛选下无活跃部队',
    deployFallback: '按本阶段战局机动部署',
    routeTagKmt: '国军追堵',
    routeTagCentral: '属中央纵队',
    routeTagMain: '红军主线',
    stageKmFmt: '本阶段已行约 {km} km',
    stageKmStart: '本阶段布防/起始位置',
    cmdAtTime: '当时将领：',
    currentPlace: '当前：',
    tourKicker: '{name} · 逐程行军 ({idx}/{total})',
    tourOverview: '全程视野',
    exitBtn: '退出',
    elevInline: '海拔 {val}',
    cmdInline: '当时指挥：{cmd}',
    modernAdminPrefix: '现代政区：',
    confSourceFmt: '可信度：{conf} · 来源：{src}',
    prevStop: '‹ 上一节点',
    nextStop: '下一节点 ›',
    figKicker: '{name} · {side} ({idx}/{total})',
    figSideKmt: '国军对照视角',
    figSideRed: '红军人物视角',
    figOverview: '全程足迹',
    figDecision: '关键抉择 / 职责：',
    riverKicker: '水系溯源 · 核心战区河道',
    clearBtn: '清除',
    confPrefix: '可信度：',
    barrierKicker: '动态封锁线 · 突破考据',
    barrierBreachedDate: '已突破（{date}）',
    barrierGuarding: '封锁警戒中',
    barrierDefender: '守军：',
    barrierActiveWindow: '激活区间：{from} 至 {to}',
    pointKicker: '节点溯源 · {act}',
    roleMain: '主线',
    roleCorps: '军团（属中央纵队主线）',
    roleEnemy: '追堵敌军',
    interpNote: '（日间推算）',
    cmdMajorInline: '当时主要将领：{cmd}',
    strengthEstInline: ' · 兵力估计：{val}',
    startTourBtn: '逐节点推演 {name} 行军 ›',
    dossierKicker: '关键节点纪要 · {tag}',
    dossierRouteLine: '主线：{route} · 关联：{corps}',
    dossierBg: '危局背景：',
    dossierDecision: '关键抉择：',
    dossierOutcome: '结果影响：',
    dossierFigures: '关联人物：',
    detailEmptyKicker: '节点溯源与纪要',
    detailEmptyText: '单击地图上的行军节点、渡口、封锁线或水系名称，即可在此查看精确坐标、现代政区对照、诗史引文与原始史料出处。',
    noStrengthData: '{name} 暂无连续兵力节点',
    cmpRed1: '红一方面军',
    cmpRed4: '红四方面军',
    cmpRed2: '红二方面军',
    cmpRed25: '红二十五军',
    tickRuijin: '1934.10 瑞金',
    tickLuding: '1935.05 泸定',
    tickWuqi: '1935.10 吴起镇',
    tickHuining: '1936.10 会宁',
    interpSummary: '行军途中（自 {date} {from} 向 {to} 机动）',
    breachedParen: '{name}（已突破）',
  },
  en: {
    pageTitle: 'Long March Sandbox · Interactive Tactical & Terrain Atlas (1934–1936)',
    pageDesc: 'Interactive 1934–1936 Long March tactical sandbox with terrain relief, modern administrative boundaries, four Red Army routes, Nationalist pursuit lines, and dynamic blockades (MIT).',
    brandTitle: 'Long March Sandbox',
    brandSub: '1934.10 — 1936.10 · Daily Maneuvers of Four Red Army Routes & Grand Linkup (MIT)',
    currentStageKicker: 'Stage',
    defaultStageName: 'Long March Maneuver',
    searchBtn: 'Search',
    filterBtn: 'Views & Layers',
    tabRoutes: 'Routes',
    tabFigures: 'Figures',
    tabCorps: 'Corps',
    tabLayers: 'Layers',
    routesTitle: 'Step-by-Step Main Route Tour',
    corpsTitle: 'Toggle Individual Red Army Corps',
    corpsAll: 'All',
    corpsCentral: 'Central Only',
    layersBattleTitle: 'Tactical Layers',
    layerRed: 'Red Army Tracks & Positions',
    layerKmt: 'KMT Pursuit & Blocking',
    layerBarriers: 'Dynamic Blockade Lines',
    layerManeuvers: 'Tactical Arrows',
    layersBaseTitle: 'Basemap & Overlays',
    layerTerrain: 'Terrain & Rivers',
    layerAdmin: 'Provinces & Counties',
    layerGrid: 'Lat/Lon Graticule',
    layerDeepOverlay: 'Deep Campaign Overlays',
    layerVideoRef: 'Video References',
    trailTitle: 'Track Trail Window',
    trail7: '7d',
    trail15: '15d',
    trail30: '30d',
    trailAll: 'Full',
    modeCommand: 'Command',
    modeMinimal: 'Map',
    modeAutoTour: 'Tour',
    themeLightBtn: '☀ Paper',
    themeDarkBtn: '☾ Night',
    themeToLightTitle: 'Switch to light cartographic paper theme',
    themeToDarkTitle: 'Switch to dark night command theme',
    langToggleTitle: '切换为中文界面',
    keyNodeTag: 'Key Event',
    keyNodeHint: 'Dossier ›',
    legendCollapse: 'Hide',
    legendExpand: 'Show',
    glyphMeeting: '★ Conf.',
    glyphBattle: '◆ Battle',
    glyphCrossing: '◎ Crossing',
    glyphMountain: '▲ Peak/Marsh',
    glyphJoin: '✦ Linkup',
    resetViewBtn: 'Full View',
    sideFullMap: 'Map',
    sideSituation: 'Console',
    tileStatusHint: 'Scroll to zoom · Drag to pan · Hover for modern county · / Search · Click nodes for sources · ← → Daily step',
    tileStatusVector: 'Vector sandbox basemap active (offline tiles/ auto-load when generated)',
    sideSheetTitle: 'Command Console',
    sideTabSituation: 'Situation',
    sideTabDeploy: 'Deploy',
    sideTabChronicle: 'Chronicle',
    sideTabDetail: 'Detail',
    sitKicker: 'Daily Tactical Situation',
    sitFallbackSummary: 'Scrub the timeline or switch stages to inspect the four Red Army routes and KMT pursuit lines.',
    profileKicker: 'Main Route Profile (Click to Jump)',
    chartElev: 'Elevation',
    chartStrength: 'Strength',
    chartCompare: '4-Route',
    activeBarriersKicker: 'Active Blockade Lines',
    deployKicker: 'Stage Corps Deployment & Commanders',
    factionAll: 'All',
    factionRed: 'Red Army',
    factionKmt: 'KMT',
    chronicleKicker: 'Chronological Stream',
    scopeStage: 'Stage',
    scopeAll: 'All',
    playAria: 'Play',
    pauseAria: 'Pause',
    speedFmt: '{n}d/s',
    mobileSideBtn: 'Console',
    editModeBtn: 'Editor',
    searchPlaceholder: 'Search stages, routes, corps, figures, events, crossings, blockades…',
    catAll: 'All',
    catCampaign: 'Stage',
    catKeyEvent: 'Key Event',
    catFigure: 'Figure',
    catUnit: 'Unit',
    catBarrier: 'Blockade',
    catPlace: 'Place/River',
    searchEmpty: 'No matching stage, unit, figure, or place found',
    hoverAdminPrefix: 'Modern: ',
    hoverLmBadge: 'Long March Site',
    loadError: 'Failed to load data: {msg}',
    legendStageFmt: 'Stage {idx}/{total} · {name}',
    legendDefault: 'Legend',
    legendMain: 'Main',
    legendCorps: 'Corps',
    legendEnemy: 'KMT',
    legendCmdNote: ' · Commander: {cmd}',
    legendSelectedTip: 'Selected (click to clear) · {name}{cmd}{route}',
    legendUnselectedTip: 'Click to highlight & animate · {name}{cmd}{route}',
    redFigGroup: 'Red Army Commanders ({n})',
    kmtFigGroup: 'Nationalist Commanders ({n})',
    autoTourStageToast: 'Stage Tour: {name}',
    kindCampaign: 'Stage',
    kindKeyEvent: 'Key Event',
    kindKmtFigure: 'KMT Figure',
    kindRedFigure: 'Red Figure',
    kindMainRoute: 'Main Route',
    kindCorps: 'Corps',
    kindEnemy: 'KMT Unit',
    kindBarrier: 'Blockade',
    kindRiver: 'River',
    metaRiver: 'Theater Waterway',
    vrefPrefix: '▶ Video Ref: ',
    strengthTbd: 'Est. N/A',
    strengthRange: '~{lo}–{hi}',
    nearestEnemyNone: 'No tracked KMT units in window',
    nearestEnemyFmt: '{name} (~{km} km direct)',
    elevTbd: 'N/A',
    posInactive: 'Not departed / Merged',
    redMainFallback: 'Red Army Main',
    metricElev: 'Elevation',
    metricDist: 'Cumulative Dist.',
    metricDistVal: '~{direct} km direct (~{mountain} km mountain)',
    metricNearest: 'Nearest Pursuit',
    barriersEmpty: 'No active blockade lines on this date',
    barrierBreached: 'Breached',
    barrierActive: 'Active',
    battleCmpKicker: 'Force Comparison',
    battleCmpRed: 'Red Army',
    battleCmpKmt: 'Nationalist Forces',
    battleCmpTerrain: 'Terrain: ',
    battleCmpOutcome: 'Outcome: ',
    sourcePrefix: 'Source: ',
    deployCountFmt: 'Active today: {red} Red · {kmt} KMT (click to inspect)',
    deployEmpty: 'No active units under current filter',
    deployFallback: 'Maneuvering per stage operational plan',
    routeTagKmt: 'KMT Pursuit',
    routeTagCentral: 'Central Column',
    routeTagMain: 'Main Route',
    stageKmFmt: '~{km} km marched this stage',
    stageKmStart: 'Stage starting / garrison position',
    cmdAtTime: 'Commander: ',
    currentPlace: 'Current: ',
    tourKicker: '{name} · Route Tour ({idx}/{total})',
    tourOverview: 'Full Route',
    exitBtn: 'Exit',
    elevInline: 'Elev. {val}',
    cmdInline: 'Commander: {cmd}',
    modernAdminPrefix: 'Modern Admin: ',
    confSourceFmt: 'Confidence: {conf} · Source: {src}',
    prevStop: '‹ Prev Stop',
    nextStop: 'Next Stop ›',
    figKicker: '{name} · {side} ({idx}/{total})',
    figSideKmt: 'KMT Perspective',
    figSideRed: 'Red Army Perspective',
    figOverview: 'Full Track',
    figDecision: 'Key Decision / Role: ',
    riverKicker: 'Hydrology · Theater Waterway',
    clearBtn: 'Clear',
    confPrefix: 'Confidence: ',
    barrierKicker: 'Dynamic Blockade · Breach Analysis',
    barrierBreachedDate: 'Breached ({date})',
    barrierGuarding: 'Active Blockade',
    barrierDefender: 'Defender: ',
    barrierActiveWindow: 'Active: {from} to {to}',
    pointKicker: 'Waypoint Source · {act}',
    roleMain: 'Main Route',
    roleCorps: 'Corps (Central Column)',
    roleEnemy: 'KMT Pursuit',
    interpNote: ' (interpolated)',
    cmdMajorInline: 'Commander: {cmd}',
    strengthEstInline: ' · Est. Strength: {val}',
    startTourBtn: 'Step-by-step tour: {name} ›',
    dossierKicker: 'Key Event Dossier · {tag}',
    dossierRouteLine: 'Route: {route} · Forces: {corps}',
    dossierBg: 'Background: ',
    dossierDecision: 'Key Decision: ',
    dossierOutcome: 'Outcome & Impact: ',
    dossierFigures: 'Key Figures: ',
    detailEmptyKicker: 'Waypoint Sources & Dossiers',
    detailEmptyText: 'Click any waypoint, river crossing, blockade line, or river label on the map to inspect coordinates, modern administrative divisions, historical quotes, and primary sources.',
    noStrengthData: 'No continuous strength series for {name}',
    cmpRed1: '1st Front Army',
    cmpRed4: '4th Front Army',
    cmpRed2: '2nd Front Army',
    cmpRed25: '25th Army',
    tickRuijin: '1934.10 Ruijin',
    tickLuding: '1935.05 Luding',
    tickWuqi: '1935.10 Wuqi',
    tickHuining: '1936.10 Huining',
    interpSummary: 'En route (advancing from {from} [{date}] toward {to})',
    breachedParen: '{name} (Breached)',
  },
};

export function isEn() {
  return state.lang === 'en';
}

export function initLangFromUrl() {
  const params = new URLSearchParams(location.search);
  const q = params.get('lang');
  if (q === 'en' || q === 'zh') {
    state.lang = q;
  } else {
    try {
      const saved = localStorage.getItem('lm-lang');
      state.lang = saved === 'en' ? 'en' : 'zh';
    } catch {
      state.lang = 'zh';
    }
  }
  return state.lang;
}

export function setLang(lang) {
  state.lang = lang === 'en' ? 'en' : 'zh';
  try { localStorage.setItem('lm-lang', state.lang); } catch { /* ignore */ }
}

export function t(key, params = null) {
  const dict = STRINGS[state.lang] || STRINGS.zh;
  let str = dict[key] !== undefined ? dict[key] : (STRINGS.zh[key] || key);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      str = str.replaceAll(`{${k}}`, String(v));
    }
  }
  return str;
}

export function actLabel(code) {
  const map = ACT_LABELS_I18N[state.lang] || ACT_LABELS_I18N.zh;
  return map[code] || code;
}

export function fmtCount(n) {
  if (isEn()) {
    if (n >= 1000) return `${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 1)}k`;
    return n.toLocaleString();
  }
  if (n >= 10000) return `${(n / 10000).toFixed(n % 10000 === 0 ? 0 : 1)}万`;
  return n.toLocaleString();
}

export function applyStaticI18n() {
  document.documentElement.lang = isEn() ? 'en' : 'zh-CN';
  document.title = t('pageTitle');
  const metaDesc = document.querySelector('meta[name="description"]');
  if (metaDesc) metaDesc.setAttribute('content', t('pageDesc'));

  document.querySelectorAll('[data-i18n]').forEach((node) => {
    const key = node.getAttribute('data-i18n');
    if (key) node.textContent = t(key);
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((node) => {
    const key = node.getAttribute('data-i18n-placeholder');
    if (key) node.setAttribute('placeholder', t(key));
  });
  document.querySelectorAll('[data-i18n-title]').forEach((node) => {
    const key = node.getAttribute('data-i18n-title');
    if (key) node.setAttribute('title', t(key));
  });

  const langBtn = document.getElementById('langToggleBtn');
  if (langBtn) {
    langBtn.textContent = isEn() ? '中文' : 'EN';
    langBtn.title = t('langToggleTitle');
  }
  const speedBtn = document.getElementById('speedBtn');
  if (speedBtn) speedBtn.textContent = t('speedFmt', { n: state.speedDaysPerSec });

  const toggleSideBtn = document.getElementById('toggleSideBtn');
  if (toggleSideBtn) {
    const lbl = toggleSideBtn.querySelector('.ts-label');
    if (lbl) lbl.textContent = state.sideCollapsed ? t('sideSituation') : t('sideFullMap');
  }
  const legendCollapseBtn = document.getElementById('legendCollapseBtn');
  const mapLegend = document.getElementById('mapLegend');
  if (legendCollapseBtn && mapLegend) {
    const collapsed = mapLegend.classList.contains('is-collapsed');
    legendCollapseBtn.textContent = collapsed ? t('legendExpand') : t('legendCollapse');
  }
  const themeBtn = document.getElementById('themeToggleBtn');
  if (themeBtn) {
    themeBtn.textContent = state.theme === 'dark' ? t('themeLightBtn') : t('themeDarkBtn');
    themeBtn.title = state.theme === 'dark' ? t('themeToLightTitle') : t('themeToDarkTitle');
  }
}
