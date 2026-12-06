/* Long March Sandbox — Compact Bottom-Left Interactive Legend Pill (MIT) */
import { MAIN_ROUTES } from '../core/geo.js';
import { t } from '../core/i18n.js';
import { getCurrentDate, resolveCommander } from '../core/store.js';

export function renderLegend(el, state, camp, livePositions, onToggleHighlight) {
  if (!el.legendUnits) return;
  const campIdx = camp ? state.campaigns.findIndex((c) => c.id === camp.id) + 1 : 0;
  if (el.legendStageKicker) {
    el.legendStageKicker.textContent = camp
      ? t('legendStageFmt', { idx: campIdx, total: state.campaigns.length, name: camp.name })
      : t('legendDefault');
  }

  el.legendUnits.replaceChildren();
  const groups = [
    { label: t('legendMain'), items: livePositions.filter((lp) => MAIN_ROUTES.has(lp.unit.id)) },
    { label: t('legendCorps'), items: livePositions.filter((lp) => lp.unit.faction === 'red' && !MAIN_ROUTES.has(lp.unit.id)) },
    { label: t('legendEnemy'), items: livePositions.filter((lp) => lp.unit.faction === 'kmt') },
  ];
  const currentDate = getCurrentDate();
  const frag = document.createDocumentFragment();
  for (const grp of groups) {
    if (!grp.items.length) continue;
    const row = document.createElement('div');
    row.className = 'legend-group';
    const tag = document.createElement('span');
    tag.className = 'legend-group-tag';
    tag.textContent = grp.label;
    const chipsWrap = document.createElement('div');
    chipsWrap.className = 'legend-group-chips';

    for (const lp of grp.items) {
      const u = lp.unit;
      const isSelected = state.highlightUnitId === u.id;
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `legend-chip${isSelected ? ' is-hl' : ''}`;
      chip.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
      const curCmd = resolveCommander(u, currentDate);
      const cmdNote = curCmd ? t('legendCmdNote', { cmd: curCmd }) : '';
      const routeNote = u.route_note ? ` (${u.route_note})` : '';
      chip.title = isSelected
        ? t('legendSelectedTip', { name: u.name, cmd: cmdNote, route: routeNote })
        : t('legendUnselectedTip', { name: u.name, cmd: cmdNote, route: routeNote });

      const swatch = document.createElement('span');
      swatch.className = `legend-swatch${u.faction === 'kmt' ? ' is-dashed' : ''}`;
      swatch.style.backgroundColor = u.color;
      swatch.style.color = u.color;
      chip.appendChild(swatch);
      chip.appendChild(document.createTextNode(u.short_name || u.name));

      chip.addEventListener('click', () => onToggleHighlight(u.id));
      chipsWrap.appendChild(chip);
    }
    row.appendChild(tag);
    row.appendChild(chipsWrap);
    frag.appendChild(row);
  }
  el.legendUnits.appendChild(frag);
}
