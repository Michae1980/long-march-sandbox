/* Long March Sandbox — Unified Perspective & Layer Filter Drawer (MIT) */
import { esc } from '../core/dom.js';
import { MAIN_ROUTES } from '../core/geo.js';
import { t } from '../core/i18n.js';
import { ensureOverlaysLoaded } from '../data/loader.js';

export function buildFilterDrawerContent(el, state, actions) {
  // 1. Main Routes (Step-by-step route tour)
  if (el.tourMenuList) {
    const mainUnits = state.units.filter((u) => MAIN_ROUTES.has(u.id));
    el.tourMenuList.innerHTML = mainUnits.map((u) => `
      <button type="button" class="menu-item-btn is-red" data-tour="${esc(u.id)}">
        <span class="tm-main">
          <span class="tm-title">${esc(u.short_name || u.name)}</span>
          <span class="tm-sub">${esc(u.route_note || u.name)}</span>
        </span>
        <span class="cm-dates">${esc(u.from_date.slice(0, 7).replace('-', '.'))} — ${esc(u.to_date.slice(0, 7).replace('-', '.'))}</span>
      </button>`).join('');
    el.tourMenuList.querySelectorAll('button[data-tour]').forEach((btn) => {
      btn.addEventListener('click', () => {
        actions.startTour(btn.dataset.tour, 0);
        actions.closeMenus();
      });
    });
  }

  // 2. Figures (Red + KMT grouped)
  if (el.figuresMenuList) {
    const redFigs = state.figures.filter((f) => f.faction !== 'kmt');
    const kmtFigs = state.figures.filter((f) => f.faction === 'kmt');
    const renderBtn = (fig) => `
      <button type="button" class="menu-item-btn ${fig.faction === 'kmt' ? 'is-kmt' : 'is-red'}" data-figure="${esc(fig.id)}">
        <span class="tm-main">
          <span class="tm-title">${esc(fig.name)}</span>
          <span class="tm-sub">${esc(fig.corps_label)} · ${esc(fig.route_label)}</span>
        </span>
        <span class="cm-dates">${esc(fig.span)}</span>
      </button>`;

    el.figuresMenuList.innerHTML = `
      <div class="fig-group-title">${esc(t('redFigGroup', { n: redFigs.length }))}</div>
      <div class="menu-list">${redFigs.map(renderBtn).join('')}</div>
      ${kmtFigs.length ? `
        <div class="fig-group-title">${esc(t('kmtFigGroup', { n: kmtFigs.length }))}</div>
        <div class="menu-list">${kmtFigs.map(renderBtn).join('')}</div>
      ` : ''}`;

    el.figuresMenuList.querySelectorAll('button[data-figure]').forEach((btn) => {
      btn.addEventListener('click', () => {
        actions.startFigureView(btn.dataset.figure, 0);
        actions.closeMenus();
      });
    });
  }

  // 3. Corps Filter dynamically from units.json
  if (el.corpsList) {
    const redUnits = state.units.filter((u) => u.faction === 'red' && u.id !== 'red-1');
    el.corpsList.innerHTML = redUnits.map((u) => {
      const checked = state.visibleUnits[u.id] !== false ? ' checked' : '';
      return `
        <label class="ctl-row ctl-route-row">
          <input type="checkbox" data-unit="${esc(u.id)}"${checked}>
          <span class="ctl-route-text">
            <span>${esc(u.name)}</span>
            <small>${esc(u.route_note || u.commander || '')}</small>
          </span>
        </label>`;
    }).join('');

    el.corpsList.querySelectorAll('input[data-unit]').forEach((cb) => {
      cb.addEventListener('change', () => {
        state.visibleUnits[cb.dataset.unit] = cb.checked;
        actions.markDirty('viewport', 'ui');
      });
    });
  }
}

export function wireFilterDrawer(el, state, actions) {
  // Sub-tabs inside unified drawer
  document.querySelectorAll('.fp-tab[data-fptab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.fptab;
      document.querySelectorAll('.fp-tab[data-fptab]').forEach((b) => b.classList.toggle('active', b === btn));
      document.querySelectorAll('.fp-pane[data-fppane]').forEach((p) => p.classList.toggle('active', p.dataset.fppane === target));
    });
  });

  // Layers checkboxes
  document.querySelectorAll('#filterPopover input[data-layer]').forEach((cb) => {
    cb.addEventListener('change', () => {
      const k = cb.dataset.layer;
      if (k in state.layers) state.layers[k] = cb.checked;
      if (k === 'deepOverlay' && cb.checked) {
        ensureOverlaysLoaded(state, () => actions.markDirty('viewport'));
      }
      actions.markDirty('viewport', 'ui');
    });
  });

  // Trail window buttons
  if (el.trailGroup) {
    el.trailGroup.querySelectorAll('button[data-trail]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.trailDays = Number(btn.dataset.trail);
        syncFilterDrawerUI(el, state);
        actions.markDirty('viewport', 'ui');
        actions.updateUrl();
      });
    });
  }

  // Corps quick presets
  const syncUnitCbs = () => {
    document.querySelectorAll('#corpsList input[data-unit]').forEach((cb) => {
      cb.checked = state.visibleUnits[cb.dataset.unit] !== false;
    });
  };
  if (el.corpsAllBtn) {
    el.corpsAllBtn.addEventListener('click', () => {
      for (const k of Object.keys(state.visibleUnits)) state.visibleUnits[k] = true;
      syncUnitCbs();
      actions.markDirty('viewport', 'ui');
    });
  }
  if (el.corpsCentralBtn) {
    el.corpsCentralBtn.addEventListener('click', () => {
      for (const k of Object.keys(state.visibleUnits)) state.visibleUnits[k] = k.startsWith('red-1');
      syncUnitCbs();
      actions.markDirty('viewport', 'ui');
    });
  }
}

export function syncFilterDrawerUI(el, state) {
  if (el.trailGroup) {
    el.trailGroup.querySelectorAll('button[data-trail]').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.trail) === state.trailDays);
    });
  }
  if (el.tourMenuList) {
    el.tourMenuList.querySelectorAll('button[data-tour]').forEach((btn) => {
      btn.classList.toggle('active', !!(state.tour && state.tour.unitId === btn.dataset.tour));
    });
  }
  if (el.figuresMenuList) {
    el.figuresMenuList.querySelectorAll('button[data-figure]').forEach((btn) => {
      btn.classList.toggle('active', !!(state.figureView && state.figureView.figureId === btn.dataset.figure));
    });
  }
}
