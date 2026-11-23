/* Long March Sandbox — In-Browser ?edit=1 Sandbox Editor with Direct Save & Patch Export (MIT) */
(function () {
  'use strict';

  const LM = (window.LM = window.LM || {});
  const SVG_NS = 'http://www.w3.org/2000/svg';

  function svgEl(tag, attrs = {}) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v !== undefined && v !== null) node.setAttribute(k, String(v));
    }
    return node;
  }

  function round3(n) {
    return Math.round(n * 1000) / 1000;
  }

  function downloadJson(filename, obj) {
    const blob = new Blob([JSON.stringify(obj, null, 2) + '\n'], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  class SandboxEditor {
    constructor(opts) {
      this.gEditor = opts.gEditor;
      this.mapBox = opts.mapBox;
      this.engine = opts.engine;
      this.onMutate = opts.onMutate;
      this.onExit = opts.onExit;
      this.enabled = false;
      this.saving = false;
      this.undoStack = [];
      this.modifiedTracks = new Map();   // unit_id -> Map(date -> { date, place, old, new })
      this.modifiedBarriers = new Map(); // barrier_id -> { id, name, originalCoords, originalBreach }
      this.dragState = null;
      this.barEl = null;
      this.statusEl = null;
      this.lastCtx = null;

      this._bindGlobalEvents();
    }

    setEnabled(on) {
      this.enabled = !!on;
      document.body.classList.toggle('edit-mode', this.enabled);
      if (this.enabled) {
        this._ensureToolbar();
        this.barEl.classList.remove('hidden');
      } else {
        if (this.barEl) this.barEl.classList.add('hidden');
        this.gEditor.replaceChildren();
      }
      this._updateToolbar();
    }

    _ensureToolbar() {
      if (this.barEl) return;
      const bar = document.createElement('div');
      bar.className = 'edit-bar hidden';
      bar.setAttribute('role', 'region');
      bar.setAttribute('aria-label', '沙盘标绘编辑工具条');
      bar.innerHTML = `
        <span class="edit-pill">标绘模式</span>
        <span id="editCount" class="edit-status">拖动圆点改驻地 · 拖动方块改封锁线 · Cmd/Ctrl+S 直接保存</span>
        <div class="edit-actions">
          <button type="button" id="editSave" class="btn-save" disabled>直接保存</button>
          <button type="button" id="editUndo" disabled>撤销</button>
          <button type="button" id="editReset" disabled>重置</button>
          <button type="button" id="editExportPatch" disabled>导出补丁</button>
          <button type="button" id="editExit">退出</button>
        </div>`;
      this.mapBox.appendChild(bar);
      this.barEl = bar;
      this.statusEl = bar.querySelector('#editCount');

      bar.querySelector('#editSave').addEventListener('click', () => this.saveDirect());
      bar.querySelector('#editUndo').addEventListener('click', () => this.undo());
      bar.querySelector('#editReset').addEventListener('click', () => this.resetAll());
      bar.querySelector('#editExportPatch').addEventListener('click', () => this.exportPatch());
      bar.querySelector('#editExit').addEventListener('click', () => {
        if (this.onExit) this.onExit();
      });
    }

    _bindGlobalEvents() {
      window.addEventListener('pointermove', (e) => {
        if (!this.dragState) return;
        const rect = this.mapBox.getBoundingClientRect();
        const [rawLon, rawLat] = this.engine.screenToLonLat(e.clientX - rect.left, e.clientY - rect.top);
        const lon = round3(Math.max(95, Math.min(120, rawLon)));
        const lat = round3(Math.max(22, Math.min(40, rawLat)));
        const ds = this.dragState;
        ds.moved = true;
        if (ds.kind === 'track_point') {
          ds.point.lon = lon;
          ds.point.lat = lat;
        } else if (ds.kind === 'barrier_vertex') {
          ds.coords[ds.index] = [lon, lat];
        } else if (ds.kind === 'barrier_breach') {
          ds.barrier.breach_point = [lon, lat];
        }
        if (this.statusEl) {
          this.statusEl.textContent = `${ds.label} → ${lon.toFixed(3)}°E, ${lat.toFixed(3)}°N`;
        }
        this.onMutate();
      });

      const settle = () => {
        if (!this.dragState) return;
        const ds = this.dragState;
        this.dragState = null;
        if (!ds.moved) return;

        // Commit-on-settle: record exactly one undoable step when drag finishes
        if (ds.kind === 'track_point') {
          const after = [ds.point.lon, ds.point.lat];
          if (after[0] !== ds.before[0] || after[1] !== ds.before[1]) {
            this.undoStack.push({ kind: 'track_point', track: ds.track, point: ds.point, before: ds.before });
            if (!this.modifiedTracks.has(ds.track.unit_id)) {
              this.modifiedTracks.set(ds.track.unit_id, new Map());
            }
            const m = this.modifiedTracks.get(ds.track.unit_id);
            const prevRec = m.get(ds.point.date);
            m.set(ds.point.date, {
              date: ds.point.date,
              place: ds.point.place,
              old: prevRec ? prevRec.old : ds.before,
              new: after,
            });
          }
        } else if (ds.kind === 'barrier_vertex') {
          const after = ds.coords[ds.index];
          if (after[0] !== ds.before[0] || after[1] !== ds.before[1]) {
            this.undoStack.push({ kind: 'barrier_vertex', barrier: ds.barrier, coords: ds.coords, index: ds.index, before: ds.before });
            if (!this.modifiedBarriers.has(ds.barrier.id)) {
              this.modifiedBarriers.set(ds.barrier.id, {
                id: ds.barrier.id,
                name: ds.barrier.name,
                originalCoords: ds.snapshotCoords,
                originalBreach: ds.snapshotBreach,
              });
            }
          }
        } else if (ds.kind === 'barrier_breach') {
          const after = ds.barrier.breach_point;
          if (after[0] !== ds.before[0] || after[1] !== ds.before[1]) {
            this.undoStack.push({ kind: 'barrier_breach', barrier: ds.barrier, before: ds.before });
            if (!this.modifiedBarriers.has(ds.barrier.id)) {
              this.modifiedBarriers.set(ds.barrier.id, {
                id: ds.barrier.id,
                name: ds.barrier.name,
                originalCoords: ds.snapshotCoords,
                originalBreach: ds.snapshotBreach,
              });
            }
          }
        }
        this._updateToolbar();
        this.onMutate();
      };

      window.addEventListener('pointerup', settle);
      window.addEventListener('pointercancel', settle);
      document.addEventListener('keydown', (e) => {
        if (!this.enabled) return;
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
          e.preventDefault();
          this.undo();
        } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
          e.preventDefault();
          if (this.undoStack.length > 0 && !this.saving) this.saveDirect();
        }
      });
    }

    _updateToolbar(customStatus) {
      if (!this.barEl) return;
      const trackEdits = [...this.modifiedTracks.values()].reduce((sum, m) => sum + m.size, 0);
      const barrierEdits = this.modifiedBarriers.size;
      const hasEdits = this.undoStack.length > 0;
      const saveBtn = this.barEl.querySelector('#editSave');
      saveBtn.disabled = !hasEdits || this.saving;
      saveBtn.textContent = this.saving ? '保存中…' : '直接保存';
      this.barEl.querySelector('#editUndo').disabled = !hasEdits || this.saving;
      this.barEl.querySelector('#editReset').disabled = !hasEdits || this.saving;
      this.barEl.querySelector('#editExportPatch').disabled = !hasEdits || this.saving;
      if (this.statusEl) {
        if (customStatus) {
          this.statusEl.textContent = customStatus;
        } else {
          this.statusEl.textContent = hasEdits
            ? `未保存：${trackEdits} 处驻地 · ${barrierEdits} 条封锁线（共 ${this.undoStack.length} 步）`
            : '拖动圆点改驻地 · 拖动方块改封锁线 · Cmd/Ctrl+S 直接保存';
        }
      }
    }

    async saveDirect() {
      if (!this.lastCtx || this.undoStack.length === 0 || this.saving) return;
      const tracksToSave = [];
      for (const unitId of this.modifiedTracks.keys()) {
        const tr = this.lastCtx.tracks.find((x) => x.unit_id === unitId);
        if (tr) tracksToSave.push(tr);
      }
      const payload = {
        tracks: tracksToSave,
        barriers: this.modifiedBarriers.size > 0 ? this.lastCtx.barriers : null,
      };

      this.saving = true;
      this._updateToolbar('正在写入本地数据文件…');
      try {
        const resp = await fetch('/api/save-edits', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const result = await resp.json().catch(() => null);
        if (!resp.ok || !result || !result.ok) {
          throw new Error((result && result.error) || `HTTP ${resp.status}`);
        }
        this.undoStack = [];
        this.modifiedTracks.clear();
        this.modifiedBarriers.clear();
        this.saving = false;
        this._updateToolbar(`✓ 已直接保存至 ${result.saved.join('、')}`);
        this.onMutate();
      } catch (err) {
        this.saving = false;
        this._updateToolbar(`直存失败（${err.message}），请确认通过 npm run serve 启动或点「导出补丁」`);
      }
    }

    undo() {
      const step = this.undoStack.pop();
      if (!step) return;
      if (step.kind === 'track_point') {
        step.point.lon = step.before[0];
        step.point.lat = step.before[1];
        const m = this.modifiedTracks.get(step.track.unit_id);
        if (m) {
          const rec = m.get(step.point.date);
          if (rec && rec.old[0] === step.before[0] && rec.old[1] === step.before[1]) {
            m.delete(step.point.date);
            if (m.size === 0) this.modifiedTracks.delete(step.track.unit_id);
          } else if (rec) {
            rec.new = step.before;
          }
        }
      } else if (step.kind === 'barrier_vertex') {
        step.coords[step.index] = step.before;
        this._pruneBarrierIfUnchanged(step.barrier);
      } else if (step.kind === 'barrier_breach') {
        step.barrier.breach_point = step.before;
        this._pruneBarrierIfUnchanged(step.barrier);
      }
      this._updateToolbar();
      this.onMutate();
    }

    _pruneBarrierIfUnchanged(barrier) {
      const rec = this.modifiedBarriers.get(barrier.id);
      if (!rec) return;
      const coords = barrier.geometry.type === 'Polygon'
        ? barrier.geometry.coordinates[0]
        : barrier.geometry.coordinates;
      if (JSON.stringify(coords) === JSON.stringify(rec.originalCoords)
        && JSON.stringify(barrier.breach_point || null) === JSON.stringify(rec.originalBreach)) {
        this.modifiedBarriers.delete(barrier.id);
      }
    }

    resetAll() {
      while (this.undoStack.length) this.undo();
    }

    buildPatch() {
      const tracksPatch = {};
      for (const [unitId, map] of this.modifiedTracks.entries()) {
        tracksPatch[unitId] = [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
      }
      const barriersPatch = {};
      if (this.lastCtx) {
        for (const id of this.modifiedBarriers.keys()) {
          const b = this.lastCtx.barriers.find((x) => x.id === id);
          if (!b) continue;
          barriersPatch[id] = {
            name: b.name,
            coordinates: b.geometry.coordinates,
            breach_point: b.breach_point || null,
          };
        }
      }
      return {
        schema: 'long-march-sandbox/patch-v1',
        generated_at: new Date().toISOString(),
        tracks: tracksPatch,
        barriers: barriersPatch,
      };
    }

    exportPatch() {
      const stamp = new Date().toISOString().slice(0, 10);
      downloadJson(`long-march-patch-${stamp}.json`, this.buildPatch());
      this._updateToolbar(`已导出补丁 long-march-patch-${stamp}.json`);
    }

    render(ctx) {
      this.lastCtx = ctx;
      this.gEditor.replaceChildren();
      if (!this.enabled) return;

      const { currentDate, tracks, barriers, unitsById, opts } = ctx;
      const frag = document.createDocumentFragment();

      // 1. Draggable barrier vertices & breach point for currently active barriers
      if (opts.showBarriers) {
        for (const b of barriers) {
          if (currentDate < b.from_date || currentDate > b.to_date) continue;
          const coords = b.geometry.type === 'Polygon'
            ? (b.geometry.coordinates[0] || [])
            : (b.geometry.coordinates || []);
          coords.forEach(([lon, lat], idx) => {
            const [x, y] = this.engine.lonLatToScreen(lon, lat);
            const h = svgEl('rect', {
              x: (x - 5).toFixed(1),
              y: (y - 5).toFixed(1),
              width: 10,
              height: 10,
              rx: 2,
              class: 'edit-handle edit-barrier',
            });
            h.addEventListener('pointerdown', (e) => {
              e.stopPropagation();
              this.dragState = {
                kind: 'barrier_vertex',
                barrier: b,
                coords,
                index: idx,
                before: [lon, lat],
                snapshotCoords: coords.map((pt) => [...pt]),
                snapshotBreach: b.breach_point ? [...b.breach_point] : null,
                label: `${b.name} 顶点 #${idx + 1}`,
                moved: false,
              };
            });
            frag.appendChild(h);
          });

          if (b.breach_point) {
            const [bx, by] = this.engine.lonLatToScreen(b.breach_point[0], b.breach_point[1]);
            const bh = svgEl('rect', {
              x: (bx - 5.5).toFixed(1),
              y: (by - 5.5).toFixed(1),
              width: 11,
              height: 11,
              transform: `rotate(45 ${bx.toFixed(1)} ${by.toFixed(1)})`,
              class: 'edit-handle edit-breach',
            });
            bh.addEventListener('pointerdown', (e) => {
              e.stopPropagation();
              this.dragState = {
                kind: 'barrier_breach',
                barrier: b,
                before: [...b.breach_point],
                snapshotCoords: coords.map((pt) => [...pt]),
                snapshotBreach: [...b.breach_point],
                label: `${b.name} 突破口`,
                moved: false,
              };
            });
            frag.appendChild(bh);
          }
        }
      }

      // 2. Draggable track waypoints (all waypoints up to currentDate for visible factions)
      for (const tr of tracks) {
        const unit = unitsById.get(tr.unit_id);
        if (!unit) continue;
        if (unit.faction === 'red' && !opts.showRed) continue;
        if (unit.faction === 'kmt' && !opts.showKmt) continue;
        for (const pt of tr.points) {
          if (pt.date > currentDate) continue;
          const [x, y] = this.engine.lonLatToScreen(pt.lon, pt.lat);
          const h = svgEl('circle', {
            cx: x.toFixed(1),
            cy: y.toFixed(1),
            r: 6.5,
            class: `edit-handle edit-point ${unit.faction === 'red' ? 'is-red' : 'is-kmt'}`,
          });
          h.addEventListener('pointerdown', (e) => {
            e.stopPropagation();
            this.dragState = {
              kind: 'track_point',
              track: tr,
              point: pt,
              before: [pt.lon, pt.lat],
              label: `${pt.date} ${pt.place}`,
              moved: false,
            };
          });
          frag.appendChild(h);
        }
      }

      this.gEditor.appendChild(frag);
    }
  }

  LM.SandboxEditor = SandboxEditor;
})();
