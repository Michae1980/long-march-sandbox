/* Long March Sandbox — Command Palette Search Modal (/, Cmd/Ctrl+K) (MIT) */
import { esc } from '../core/dom.js';
import { t } from '../core/i18n.js';

const FEATURED_DATES = new Set([
  '1934-11-27', // Xiangjiang
  '1935-01-15', // Zunyi
  '1935-01-29', // Four Crossings of Chishui
  '1935-05-29', // Luding Bridge
  '1935-06-12', // Jiajin Mountain
  '1936-10-09', // Huining Linkup
]);

export function createSearchModal(el, state) {
  let activeCat = 'all';
  let activeIdx = 0;
  let currentHits = [];

  function isOpen() {
    return el.searchBackdrop && !el.searchBackdrop.classList.contains('hidden');
  }

  function close() {
    if (!el.searchBackdrop) return;
    el.searchBackdrop.classList.add('hidden');
    if (el.cmdSearchInput) el.cmdSearchInput.blur();
  }

  function renderResults() {
    if (!el.cmdSearchResults || !el.cmdSearchInput) return;
    const q = el.cmdSearchInput.value.trim().toLowerCase();
    const pool = activeCat === 'all'
      ? state.searchIndex
      : state.searchIndex.filter((it) => it.category === activeCat);

    if (!q) {
      if (activeCat === 'all') {
        const featured = pool.filter((it) => it.category === 'keyEvent' && FEATURED_DATES.has(it.meta));
        currentHits = (featured.length ? featured : pool).slice(0, 8);
      } else {
        currentHits = pool.slice(0, 12);
      }
    } else {
      const terms = q.split(/\s+/).filter(Boolean);
      currentHits = pool.filter((it) => terms.every((term) => it.keywords.includes(term))).slice(0, 16);
    }

    if (activeIdx >= currentHits.length) activeIdx = Math.max(0, currentHits.length - 1);

    el.cmdSearchResults.replaceChildren();
    if (!currentHits.length) {
      const li = document.createElement('li');
      li.className = 'sr-empty';
      li.textContent = t('searchEmpty');
      el.cmdSearchResults.appendChild(li);
      return;
    }

    currentHits.forEach((hit, idx) => {
      const li = document.createElement('li');
      if (idx === activeIdx) li.classList.add('active');
      li.innerHTML = `<span class="sr-title">${esc(hit.title)}</span><span class="sr-meta">${esc(hit.kind)} · ${esc(hit.meta)}</span>`;
      li.addEventListener('click', () => {
        hit.action();
        close();
      });
      el.cmdSearchResults.appendChild(li);
    });
  }

  function open() {
    if (!el.searchBackdrop) return;
    el.searchBackdrop.classList.remove('hidden');
    activeIdx = 0;
    renderResults();
    requestAnimationFrame(() => {
      if (el.cmdSearchInput) {
        el.cmdSearchInput.focus();
        el.cmdSearchInput.select();
      }
    });
  }

  if (el.searchTriggerBtn) {
    el.searchTriggerBtn.addEventListener('click', () => open());
  }
  if (el.searchCloseBtn) {
    el.searchCloseBtn.addEventListener('click', () => close());
  }
  if (el.searchBackdrop) {
    el.searchBackdrop.addEventListener('click', (e) => {
      if (e.target === el.searchBackdrop) close();
    });
  }
  document.querySelectorAll('.sm-cat[data-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeCat = btn.dataset.cat;
      activeIdx = 0;
      document.querySelectorAll('.sm-cat[data-cat]').forEach((b) => b.classList.toggle('active', b === btn));
      renderResults();
    });
  });

  if (el.cmdSearchInput) {
    el.cmdSearchInput.addEventListener('input', () => {
      activeIdx = 0;
      renderResults();
    });
    el.cmdSearchInput.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (currentHits.length) {
          activeIdx = (activeIdx + 1) % currentHits.length;
          renderResults();
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (currentHits.length) {
          activeIdx = (activeIdx - 1 + currentHits.length) % currentHits.length;
          renderResults();
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const chosen = currentHits[activeIdx];
        if (chosen) {
          chosen.action();
          close();
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    });
  }

  return { open, close, isOpen };
}
