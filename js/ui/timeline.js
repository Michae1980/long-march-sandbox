/* Long March Sandbox — Proportional Timeline, Stage Bands & Hover Tooltip (MIT) */
import { BAND_COLORS, dateToOffset, MAJOR_ACTIVITIES, MAIN_ROUTES, offsetToDate, TOTAL_DAYS } from '../core/geo.js';
import { actLabel, isEn, t } from '../core/i18n.js';
import { findCampaign } from '../core/store.js';

function getProportionalTicks() {
  return [
    { date: '1934-10-10', label: t('tickRuijin'), edge: 'is-start' },
    { date: '1935-05-29', label: t('tickLuding') },
    { date: '1935-10-19', label: t('tickWuqi') },
    { date: '1936-10-22', label: t('tickHuining'), edge: 'is-end' },
  ];
}

export function buildChronicleAndTimeline(el, state) {
  if (el.stageBands) {
    el.stageBands.replaceChildren();
    state.campaigns.forEach((c, i) => {
      const sOff = dateToOffset(c.from_date);
      const eOff = dateToOffset(c.to_date);
      const leftPct = (sOff / Math.max(1, TOTAL_DAYS)) * 100;
      const widthPct = Math.max(1.2, ((eOff - sOff) / Math.max(1, TOTAL_DAYS)) * 100);
      const band = document.createElement('div');
      band.className = 'stage-band';
      band.style.left = `${leftPct}%`;
      band.style.width = `${widthPct}%`;
      band.style.background = BAND_COLORS[i % BAND_COLORS.length];
      band.title = `${c.name} (${c.from_date} — ${c.to_date})`;
      if (widthPct >= 6.5) {
        const clean = c.name.replace(/（.*?）|\(.*?\)/g, '').trim();
        band.textContent = isEn() ? clean.slice(0, 12) : clean.slice(0, 6);
      }
      el.stageBands.appendChild(band);
    });
  }

  if (el.railTicks) {
    el.railTicks.replaceChildren();
    for (const tk of getProportionalTicks()) {
      const pct = (dateToOffset(tk.date) / Math.max(1, TOTAL_DAYS)) * 100;
      const span = document.createElement('span');
      span.className = `rail-tick${tk.edge ? ' ' + tk.edge : ''}`;
      span.style.left = `${pct.toFixed(2)}%`;
      span.textContent = tk.label;
      el.railTicks.appendChild(span);
    }
  }

  const seenDates = new Set();
  const events = [];
  const chronicles = [];

  for (const tr of state.tracks) {
    if (!MAIN_ROUTES.has(tr.unit_id)) continue;
    const unit = state.unitsById.get(tr.unit_id);
    if (!unit) continue;
    for (const pt of tr.points) {
      if (!MAJOR_ACTIVITIES.has(pt.activity) && pt.activity !== 'forced_march') continue;
      chronicles.push({
        key: `${tr.unit_id}:${pt.date}:${pt.place}`,
        date: pt.date,
        place: pt.place,
        unit,
        unitShort: unit.short_name || unit.name,
        actLabel: actLabel(pt.activity),
        point: pt,
      });
      if (!seenDates.has(pt.date)) {
        seenDates.add(pt.date);
        events.push({
          date: pt.date,
          offset: dateToOffset(pt.date),
          label: pt.place,
          lon: pt.lon,
          lat: pt.lat,
        });
      }
    }
  }
  chronicles.sort((a, b) => a.date.localeCompare(b.date));
  events.sort((a, b) => a.offset - b.offset);
  state.chronicleItems = chronicles;
  state.majorEvents = events;

  if (el.eventDots) {
    el.eventDots.replaceChildren();
    for (const ev of events) {
      const dot = document.createElement('span');
      dot.className = 'event-dot';
      dot.style.left = `${(ev.offset / Math.max(1, TOTAL_DAYS)) * 100}%`;
      dot.title = `${ev.date} · ${ev.label}`;
      el.eventDots.appendChild(dot);
    }
  }
}

export function updateTimelineUI(el, state, currentDate, camp) {
  const pct = Math.max(0, Math.min(100, (state.dayOffset / Math.max(1, TOTAL_DAYS)) * 100));
  if (el.railHandle) el.railHandle.style.left = `${pct}%`;
  if (el.timelineRail) el.timelineRail.setAttribute('aria-valuenow', String(state.dayOffset));
  if (el.railBubble) {
    el.railBubble.textContent = camp ? `${currentDate} · ${camp.name}` : currentDate;
    el.railBubble.style.left = `${pct.toFixed(2)}%`;
    el.railBubble.style.transform = `translateX(${(-pct).toFixed(2)}%)`;
  }
  if (el.dateLabel) el.dateLabel.textContent = currentDate;
}

export function wireTimeline(el, state, onSetOffset) {
  if (!el.timelineRail) return;
  let scrubbing = false;
  const scrubFromEvent = (e) => {
    const rect = el.timelineRail.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    onSetOffset(Math.round(ratio * TOTAL_DAYS));
  };

  el.timelineRail.addEventListener('pointerdown', (e) => {
    scrubbing = true;
    try { el.timelineRail.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    scrubFromEvent(e);
  });

  el.timelineRail.addEventListener('pointermove', (e) => {
    if (scrubbing) scrubFromEvent(e);
    if (el.railHoverTip && e.pointerType !== 'touch') {
      const rect = el.timelineRail.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
      const hoverOff = Math.round(ratio * TOTAL_DAYS);
      const hoverDate = offsetToDate(hoverOff);
      const camp = findCampaign(hoverDate);
      const nearest = state.majorEvents.find((ev) => Math.abs(ev.offset - hoverOff) <= 3);
      el.railHoverTip.textContent = nearest
        ? `${hoverDate} · ${nearest.label.split(/[（(]/)[0].trim()}`
        : (camp ? `${hoverDate} · ${camp.name}` : hoverDate);
      el.railHoverTip.style.left = `${Math.max(10, Math.min(90, ratio * 100))}%`;
      el.railHoverTip.classList.remove('hidden');
    }
  });

  el.timelineRail.addEventListener('pointerleave', () => {
    if (el.railHoverTip) el.railHoverTip.classList.add('hidden');
  });
  el.timelineRail.addEventListener('pointerup', () => { scrubbing = false; });
  el.timelineRail.addEventListener('pointercancel', () => { scrubbing = false; });
}
