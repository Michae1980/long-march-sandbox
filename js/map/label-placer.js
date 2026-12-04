/* Long March Sandbox — Unified SVG Screen-Space Label Collision Engine (MIT) */
import { svgEl } from '../core/dom.js';

const CJK_RE = /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/;

function estimateTextWidth(text, fontSize = 11) {
  let w = 0;
  for (let i = 0; i < text.length; i += 1) {
    w += CJK_RE.test(text[i]) ? fontSize * 1.02 : fontSize * 0.58;
  }
  return Math.max(12, w);
}

export class LabelPlacer {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.candidates = [];
    this.occupied = [];
    // Reserve small safe margins for UI edges
    this.padX = 12;
    this.padTop = 18;
    this.padBottom = 26;
  }

  add(item) {
    if (!item || !item.text) return;
    if (item.x < -30 || item.x > this.width + 30 || item.y < -20 || item.y > this.height + 20) return;
    this.candidates.push(item);
  }

  _fits(x0, y0, x1, y1) {
    if (x0 < this.padX || y0 < this.padTop || x1 > this.width - this.padX || y1 > this.height - this.padBottom) {
      return false;
    }
    for (let i = 0; i < this.occupied.length; i += 1) {
      const b = this.occupied[i];
      if (!(x1 < b[0] || x0 > b[2] || y1 < b[1] || y0 > b[3])) return false;
    }
    return true;
  }

  renderInto(container) {
    container.replaceChildren();
    if (!this.candidates.length) return;

    this.candidates.sort((a, b) => (b.priority || 0) - (a.priority || 0));
    const frag = document.createDocumentFragment();

    for (const c of this.candidates) {
      const fontSize = c.fontSize || 11;
      const w = estimateTextWidth(c.text, fontSize);
      const h = fontSize + 4;
      const r = c.anchorRadius || 6;

      const probes = c.centered
        ? [
          { dx: 0, dy: -r - 2, anchor: 'middle' },
          { dx: 0, dy: r + h * 0.75, anchor: 'middle' },
          { dx: r + 4, dy: 4, anchor: 'start' },
          { dx: -r - 4, dy: 4, anchor: 'end' },
        ]
        : [
          { dx: r + 5, dy: -4, anchor: 'start' },
          { dx: r + 5, dy: 12, anchor: 'start' },
          { dx: -(r + 5), dy: -4, anchor: 'end' },
          { dx: -(r + 5), dy: 12, anchor: 'end' },
          { dx: 0, dy: -(r + 8), anchor: 'middle' },
          { dx: 0, dy: r + 14, anchor: 'middle' },
        ];

      let placed = null;
      if (c.badge) {
        const padX = 5;
        const padY = 2.5;
        const accentW = 2.8;
        const totalW = w + padX * 2 + accentW;
        const totalH = fontSize + padY * 2 + 1;

        for (const p of probes) {
          const tx = c.x + p.dx;
          const ty = c.y + p.dy;
          let boxX;
          if (p.anchor === 'start') boxX = tx;
          else if (p.anchor === 'end') boxX = tx - totalW;
          else boxX = tx - totalW / 2;
          const boxY = ty - totalH * 0.62;
          const box = [boxX - 2, boxY - 2, boxX + totalW + 2, boxY + totalH + 2];
          if (this._fits(box[0], box[1], box[2], box[3])) {
            placed = { boxX, boxY, totalW, totalH, accentW, padX, box };
            break;
          }
        }

        if (!placed) continue;
        this.occupied.push(placed.box);

        const g = svgEl('g', {
          class: c.badge.boosted ? 'unit-label-group is-boosted' : 'unit-label-group',
          opacity: c.opacity ?? 1,
        });
        g.appendChild(svgEl('rect', {
          x: placed.boxX.toFixed(1),
          y: placed.boxY.toFixed(1),
          width: placed.totalW.toFixed(1),
          height: placed.totalH.toFixed(1),
          rx: 3.5,
          fill: c.badge.bg,
          stroke: c.badge.border,
          'stroke-width': c.badge.boosted ? 1.4 : 0.85,
          'stroke-dasharray': c.badge.dashed ? '3 2' : null,
          class: 'unit-label-bg',
        }));
        g.appendChild(svgEl('rect', {
          x: placed.boxX.toFixed(1),
          y: placed.boxY.toFixed(1),
          width: placed.accentW.toFixed(1),
          height: placed.totalH.toFixed(1),
          rx: 1.4,
          fill: c.badge.accent,
          class: 'unit-label-accent',
        }));
        const txtAttrs = {
          x: (placed.boxX + placed.accentW + placed.padX).toFixed(1),
          y: (placed.boxY + placed.totalH / 2 + 0.5).toFixed(1),
          'text-anchor': 'start',
          'dominant-baseline': 'central',
          class: c.className || 'unit-label',
        };
        if (c.fill) txtAttrs.fill = c.fill;
        if (c.fontWeight) txtAttrs['font-weight'] = c.fontWeight;
        const txt = svgEl('text', txtAttrs);
        txt.textContent = c.text;
        g.appendChild(txt);
        if (c.onClick) g.addEventListener('click', c.onClick);
        frag.appendChild(g);
        continue;
      }

      for (const p of probes) {
        const tx = c.x + p.dx;
        const ty = c.y + p.dy;
        let x0;
        let x1;
        if (p.anchor === 'start') {
          x0 = tx - 2;
          x1 = tx + w + 2;
        } else if (p.anchor === 'end') {
          x0 = tx - w - 2;
          x1 = tx + 2;
        } else {
          x0 = tx - w / 2 - 2;
          x1 = tx + w / 2 + 2;
        }
        const y0 = ty - h * 0.82;
        const y1 = ty + h * 0.28;
        if (this._fits(x0, y0, x1, y1)) {
          placed = { tx, ty, anchor: p.anchor, box: [x0, y0, x1, y1] };
          break;
        }
      }

      if (!placed) continue;
      this.occupied.push(placed.box);

      const attrs = {
        x: placed.tx.toFixed(1),
        y: placed.ty.toFixed(1),
        'text-anchor': placed.anchor,
        class: c.className || 'map-label',
        opacity: c.opacity ?? 1,
      };
      if (c.fill) attrs.fill = c.fill;
      if (c.fontWeight) attrs['font-weight'] = c.fontWeight;
      const node = svgEl('text', attrs);
      node.textContent = c.text;
      if (c.onClick) node.addEventListener('click', c.onClick);
      frag.appendChild(node);
    }

    container.appendChild(frag);
  }
}
