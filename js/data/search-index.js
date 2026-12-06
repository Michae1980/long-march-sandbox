/* Long March Sandbox — Unified Command Palette Search Index (MIT) */
import { MAIN_ROUTES, dateToOffset, expandBboxForContext } from '../core/geo.js';
import { t } from '../core/i18n.js';

export function buildSearchIndex(state, actions) {
  const idx = [];

  for (const c of state.campaigns) {
    idx.push({
      category: 'campaign',
      kind: t('kindCampaign'),
      title: c.name,
      meta: c.from_date.slice(0, 7),
      keywords: `${c.name} ${c.summary} ${c.from_date}`.toLowerCase(),
      action: () => {
        if (state.tour) actions.exitTour();
        if (state.figureView) actions.exitFigureView();
        state.activeCampaignId = c.id;
        actions.flyToBbox(expandBboxForContext(c.bbox));
        actions.setDayOffset(dateToOffset(c.from_date));
      },
    });
  }

  for (const ev of state.keyEvents) {
    idx.push({
      category: 'keyEvent',
      kind: t('kindKeyEvent'),
      title: ev.title,
      meta: ev.date,
      keywords: `${ev.title} ${ev.tag} ${ev.place} ${ev.corps_involved} ${ev.decision_or_mission}`.toLowerCase(),
      action: () => {
        state.dismissedKeyEventId = null;
        actions.setDayOffset(dateToOffset(ev.date));
        actions.flyTo(ev.lon, ev.lat, 7.6);
        actions.openKeyEventDossier(ev);
      },
    });
  }

  for (const fig of state.figures) {
    idx.push({
      category: 'figure',
      kind: fig.faction === 'kmt' ? t('kindKmtFigure') : t('kindRedFigure'),
      title: fig.name,
      meta: fig.corps_label,
      keywords: `${fig.name} ${fig.role} ${fig.route_label} ${fig.corps_label} ${fig.bio}`.toLowerCase(),
      action: () => actions.startFigureView(fig.id, 0),
    });
  }

  for (const tr of state.tracks) {
    const unit = state.unitsById.get(tr.unit_id);
    if (!unit) continue;
    const isMainRoute = MAIN_ROUTES.has(unit.id);
    const unitKind = isMainRoute ? t('kindMainRoute') : (unit.faction === 'red' ? t('kindCorps') : t('kindEnemy'));
    idx.push({
      category: 'unit',
      kind: unitKind,
      title: unit.name,
      meta: unit.short_name || '',
      keywords: `${unit.name} ${unit.short_name || ''} ${unit.commander || ''} ${(unit.command_periods || []).map((cp) => cp.commander).join(' ')} ${unit.route_note || ''}`.toLowerCase(),
      action: () => {
        if (isMainRoute) {
          actions.startTour(unit.id, 0);
          return;
        }
        const first = tr.points[0];
        if (!first) return;
        state.highlightUnitId = unit.id;
        actions.setDayOffset(dateToOffset(first.date));
        actions.flyTo(first.lon, first.lat, 6.8);
        actions.openTraceDetail({ type: 'point', unit, data: first });
      },
    });

    for (const pt of tr.points) {
      idx.push({
        category: 'place',
        kind: unit.short_name || unit.name,
        title: pt.place,
        meta: pt.date,
        keywords: `${pt.place} ${pt.date} ${pt.summary} ${unit.short_name || ''}`.toLowerCase(),
        action: () => {
          actions.setDayOffset(dateToOffset(pt.date));
          actions.flyTo(pt.lon, pt.lat, 7.8);
          actions.openTraceDetail({ type: 'point', unit, data: pt });
        },
      });
    }
  }

  for (const b of state.barriers) {
    idx.push({
      category: 'barrier',
      kind: t('kindBarrier'),
      title: b.name,
      meta: b.breach_date || b.from_date,
      keywords: `${b.name} ${b.defender} ${b.summary}`.toLowerCase(),
      action: () => {
        const targetDate = b.breach_date || b.from_date;
        actions.setDayOffset(dateToOffset(targetDate));
        if (b.breach_point) actions.flyTo(b.breach_point[0], b.breach_point[1], 8.2);
        actions.openTraceDetail({ type: 'barrier', data: { ...b, breached: !!b.breach_date } });
      },
    });
  }

  for (const r of state.rivers) {
    idx.push({
      category: 'place',
      kind: t('kindRiver'),
      title: r.name,
      meta: t('metaRiver'),
      keywords: `${r.name} ${r.note || ''}`.toLowerCase(),
      action: () => {
        actions.flyTo(r.label_at[0], r.label_at[1], 7.8);
        actions.openTraceDetail({ type: 'river', data: r });
      },
    });
  }

  state.searchIndex = idx;
}
