/* ===== Движок карты мира =====
   Карта — сетка клеток w×h. В каждой клетке:
     ter: 0 вода / 1 суша
     brd: 0 нет / 1 граница страны (толстая) / 2 граница региона (тонкая)
     cty: номер страны (0 — ничья земля)
     reg: номер региона (зарезервировано под следующий шаг)
   Файл не зависит от остального сайта. */
(function(){
  const COL = { water: '#3f7fc1', land: '#d8c98f', b1: '#2e2222', b2: '#7a6652' };
  function rgb32(hex){
    const n = parseInt(hex.slice(1), 16);
    return ((255 << 24) | ((n & 255) << 16) | (((n >> 8) & 255) << 8) | ((n >> 16) & 255)) >>> 0;
  }
  const C32 = { water: rgb32(COL.water), land: rgb32(COL.land), b1: rgb32(COL.b1), b2: rgb32(COL.b2) };

  // запись изменений штриха (для отмены)
  class Rec {
    constructor(){ this.n = 0; this.cap = 2048; this.idx = new Int32Array(this.cap); this.pk = new Uint8Array(this.cap);
      this.cty = new Uint16Array(this.cap); this.reg = new Uint16Array(this.cap); this.meta = null; }
    push(i, pk, c, r){
      if(this.n === this.cap){
        const nc = this.cap * 2;
        const g = (A, T) => { const B = new T(nc); B.set(A); return B; };
        this.idx = g(this.idx, Int32Array); this.pk = g(this.pk, Uint8Array);
        this.cty = g(this.cty, Uint16Array); this.reg = g(this.reg, Uint16Array); this.cap = nc;
      }
      const n = this.n++;
      this.idx[n] = i; this.pk[n] = pk; this.cty[n] = c; this.reg[n] = r;
    }
    finish(){
      this.idx = this.idx.slice(0, this.n); this.pk = this.pk.slice(0, this.n);
      this.cty = this.cty.slice(0, this.n); this.reg = this.reg.slice(0, this.n);
    }
  }

  class WorldMap {
    constructor(host, opts){
      opts = opts || {};
      this.w = opts.w; this.h = opts.h; this.N = this.w * this.h;
      this.readonly = !!opts.readonly;
      this.ter = new Uint8Array(this.N); this.brd = new Uint8Array(this.N);
      this.cty = new Uint16Array(this.N); this.reg = new Uint16Array(this.N);
      this.countries = {}; this.nextId = 1; this.ccol = {};
      this.tool = 'land'; this.shape = 'free'; this.size = 8; this.color = '#e63946';
      this.touch = new Uint32Array(this.N); this.strokeId = 0;
      this.undoStack = []; this.redoStack = []; this.stackCells = 0;
      this.dirty = false; this.onChange = null; this.onStatus = null; this.onZoom = null; this.onCellClick = null;
      this.scale = 1; this.tx = 0; this.ty = 0; this.fitted = false;
      this.spaceDown = false; this.drag = null;

      this.host = host; host.innerHTML = '';
      const view = this.view = document.createElement('div'); view.className = 'wm-view';
      const stage = this.stage = document.createElement('div'); stage.className = 'wm-stage';
      stage.style.width = this.w + 'px'; stage.style.height = this.h + 'px';
      const cv = this.canvas = document.createElement('canvas'); cv.width = this.w; cv.height = this.h;
      const ov = this.overlay = document.createElement('canvas'); ov.width = this.w; ov.height = this.h; ov.className = 'wm-overlay';
      stage.appendChild(cv); stage.appendChild(ov); view.appendChild(stage); host.appendChild(view);
      this.ctx = cv.getContext('2d'); this.octx = ov.getContext('2d');
      this.img = this.ctx.createImageData(this.w, this.h);
      this.u32 = new Uint32Array(this.img.data.buffer);
      this.fullRender();
      this._bind();
    }

    // ---------- цвета и отрисовка ----------
    rebuildColors(){
      this.ccol = {};
      for(const id in this.countries) this.ccol[id] = rgb32(this.countries[id].color || '#cccccc');
    }
    colorOf(i){
      if(!this.ter[i]) return C32.water;
      const b = this.brd[i];
      if(b === 1) return C32.b1;
      if(b === 2) return C32.b2;
      const c = this.cty[i];
      return c ? (this.ccol[c] || C32.land) : C32.land;
    }
    fullRender(){
      this.rebuildColors();
      const N = this.N, u = this.u32;
      for(let i = 0; i < N; i++) u[i] = this.colorOf(i);
      this.ctx.putImageData(this.img, 0, 0);
    }
    flush(r){
      if(!r) return;
      const x0 = Math.max(0, r.x0), y0 = Math.max(0, r.y0);
      const x1 = Math.min(this.w - 1, r.x1), y1 = Math.min(this.h - 1, r.y1);
      if(x1 < x0 || y1 < y0) return;
      this.ctx.putImageData(this.img, 0, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
    }
    _grow(r, x, y){
      if(!r) return { x0: x, y0: y, x1: x, y1: y };
      if(x < r.x0) r.x0 = x; if(x > r.x1) r.x1 = x; if(y < r.y0) r.y0 = y; if(y > r.y1) r.y1 = y;
      return r;
    }

    // ---------- изменение клеток ----------
    _record(i){
      if(this.touch[i] === this.strokeId) return;
      this.touch[i] = this.strokeId;
      this.rec.push(i, this.ter[i] | (this.brd[i] << 1), this.cty[i], this.reg[i]);
    }
    // применить инструмент к клетке; true если что-то изменилось
    _op(tool, x, y){
      if(x < 0 || y < 0 || x >= this.w || y >= this.h) return false;
      const i = y * this.w + x;
      const ter = this.ter, brd = this.brd, cty = this.cty;
      let ch = false;
      if(tool === 'land'){
        if(!ter[i]){ this._record(i); ter[i] = 1; ch = true; }
      } else if(tool === 'water'){
        if(ter[i] && cty[i] === 0 && brd[i] === 0){ this._record(i); ter[i] = 0; this.reg[i] = 0; ch = true; }
      } else if(tool === 'border1'){
        if(ter[i] && brd[i] !== 1){ this._record(i); brd[i] = 1; ch = true; }
      } else if(tool === 'border2'){
        if(ter[i] && brd[i] === 0){ this._record(i); brd[i] = 2; ch = true; }
      } else if(tool === 'eraseBorder'){
        if(brd[i]){ this._record(i); brd[i] = 0; ch = true; }
      }
      if(ch){ this.u32[i] = this.colorOf(i); this.dr = this._grow(this.dr, x, y); }
      return ch;
    }
    _radius(tool){ return tool === 'border1' ? 1 : tool === 'border2' ? 0 : this.size; }
    _stamp(cx, cy, r, tool){
      const rr = r * r + r;
      for(let dy = -r; dy <= r; dy++){
        const y = cy + dy; if(y < 0 || y >= this.h) continue;
        const lim = Math.floor(Math.sqrt(rr - dy * dy));
        for(let dx = -lim; dx <= lim; dx++) this._op(tool, cx + dx, y);
      }
    }
    _line(x0, y0, x1, y1, r, tool){
      const dx = x1 - x0, dy = y1 - y0, dist = Math.hypot(dx, dy);
      const step = Math.max(1, Math.floor(r / 2));
      const n = Math.max(1, Math.ceil(dist / step));
      for(let k = 0; k <= n; k++) this._stamp(Math.round(x0 + dx * k / n), Math.round(y0 + dy * k / n), r, tool);
    }
    _fillTool(tool){ return tool === 'land' || tool === 'water' || tool === 'eraseBorder'; }
    _rect(a, b, tool){
      const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
      if(this._fillTool(tool)){
        for(let y = y0; y <= y1; y++) for(let x = x0; x <= x1; x++) this._op(tool, x, y);
      } else {
        const r = this._radius(tool);
        this._line(x0, y0, x1, y0, r, tool); this._line(x1, y0, x1, y1, r, tool);
        this._line(x1, y1, x0, y1, r, tool); this._line(x0, y1, x0, y0, r, tool);
      }
    }
    _ellipse(a, b, tool){
      const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = Math.max(0.5, (x1 - x0) / 2), ry = Math.max(0.5, (y1 - y0) / 2);
      if(this._fillTool(tool)){
        for(let y = y0; y <= y1; y++) for(let x = x0; x <= x1; x++){
          const u = (x - cx) / rx, v = (y - cy) / ry;
          if(u * u + v * v <= 1) this._op(tool, x, y);
        }
      } else {
        const r = this._radius(tool);
        const steps = Math.max(24, Math.ceil(2 * Math.PI * Math.max(rx, ry) / 2));
        let px = Math.round(cx + rx), py = Math.round(cy);
        for(let k = 1; k <= steps; k++){
          const t = 2 * Math.PI * k / steps;
          const nx = Math.round(cx + rx * Math.cos(t)), ny = Math.round(cy + ry * Math.sin(t));
          this._line(px, py, nx, ny, r, tool); px = nx; py = ny;
        }
      }
    }

    // ---------- штрихи и отмена ----------
    _begin(){ this.strokeId++; this.rec = new Rec(); this.dr = null; }
    _commit(){
      const rec = this.rec; this.rec = null;
      this.flush(this.dr); this.dr = null;
      if(rec.n === 0 && !rec.meta) return false;
      rec.finish();
      this._pushUndo(rec);
      this.redoStack = []; this.dirty = true;
      if(this.onChange) this.onChange();
      return true;
    }
    _pushUndo(rec){
      this.undoStack.push(rec); this.stackCells += rec.n;
      while(this.stackCells > 8e6 && this.undoStack.length > 1){ this.stackCells -= this.undoStack.shift().n; }
      if(this.undoStack.length > 80){ this.stackCells -= this.undoStack.shift().n; }
    }
    _swap(rec){
      // меняем значения в клетках и в записи местами: запись становится противоположной
      let dr = null; const w = this.w;
      for(let k = 0; k < rec.n; k++){
        const i = rec.idx[k];
        const curPk = this.ter[i] | (this.brd[i] << 1), curC = this.cty[i], curR = this.reg[i];
        const pk = rec.pk[k];
        this.ter[i] = pk & 1; this.brd[i] = pk >> 1; this.cty[i] = rec.cty[k]; this.reg[i] = rec.reg[k];
        rec.pk[k] = curPk; rec.cty[k] = curC; rec.reg[k] = curR;
        dr = this._grow(dr, i % w, (i / w) | 0);
      }
      if(rec.meta){
        const cur = { countries: JSON.parse(JSON.stringify(this.countries)), nextId: this.nextId };
        this.countries = rec.meta.countries; this.nextId = rec.meta.nextId; rec.meta = cur;
        this.fullRender();
      } else if(dr){
        for(let k = 0; k < rec.n; k++){ const i = rec.idx[k]; this.u32[i] = this.colorOf(i); }
        this.flush(dr);
      }
    }
    undo(){
      const rec = this.undoStack.pop(); if(!rec) return false;
      this.stackCells -= rec.n; this._swap(rec); this.redoStack.push(rec);
      this.dirty = true; if(this.onChange) this.onChange(); return true;
    }
    redo(){
      const rec = this.redoStack.pop(); if(!rec) return false;
      this._swap(rec); this.undoStack.push(rec); this.stackCells += rec.n;
      this.dirty = true; if(this.onChange) this.onChange(); return true;
    }

    // ---------- ведро ----------
    bucket(x, y){
      const w = this.w, N = this.N, ter = this.ter, brd = this.brd, cty = this.cty;
      if(x < 0 || y < 0 || x >= w || y >= this.h) return;
      const s = y * w + x;
      if(!ter[s]){ this._status('Ведро заливает только сушу. Нажмите на землю.'); return; }
      if(brd[s] === 1){ this._status('Вы попали на линию границы — нажмите внутрь страны.'); return; }
      const seen = new Uint8Array(N), q = new Int32Array(N);
      let head = 0, tail = 0; q[tail++] = s; seen[s] = 1;
      while(head < tail){
        const i = q[head++], cx = i % w;
        if(cx > 0){ const j = i - 1; if(!seen[j] && ter[j] && brd[j] !== 1){ seen[j] = 1; q[tail++] = j; } }
        if(cx < w - 1){ const j = i + 1; if(!seen[j] && ter[j] && brd[j] !== 1){ seen[j] = 1; q[tail++] = j; } }
        if(i >= w){ const j = i - w; if(!seen[j] && ter[j] && brd[j] !== 1){ seen[j] = 1; q[tail++] = j; } }
        if(i < N - w){ const j = i + w; if(!seen[j] && ter[j] && brd[j] !== 1){ seen[j] = 1; q[tail++] = j; } }
      }
      // какой номер страны получит область
      const counts = {};
      for(let k = 0; k < tail; k++){ const c = cty[q[k]]; if(c) counts[c] = (counts[c] || 0) + 1; }
      let id = cty[s];
      if(!id){ let best = 0; for(const c in counts) if(counts[c] > best){ best = counts[c]; id = +c; } }
      this._begin();
      this.rec.meta = { countries: JSON.parse(JSON.stringify(this.countries)), nextId: this.nextId };
      if(!id){ id = this.nextId++; }
      const prev = this.countries[id];
      this.countries[id] = { color: this.color, name: prev ? prev.name : '' };
      const recolor = !!prev;
      for(let k = 0; k < tail; k++){
        const i = q[k];
        if(cty[i] !== id){ this._record(i); cty[i] = id; }
      }
      let r = null;
      if(recolor){ this.fullRender(); }
      else {
        this.rebuildColors();
        for(let k = 0; k < tail; k++){ const i = q[k]; this.u32[i] = this.colorOf(i); r = this._grow(r, i % w, (i / w) | 0); }
        this.flush(r);
      }
      this.dr = null; this._commit();
      const pct = Math.round(tail / Math.max(1, this._landCount()) * 100);
      this._status('Залито ' + tail + ' клеток (' + pct + '% суши).' + (pct > 60 && Object.keys(this.countries).length > 0 && this._hasBorders() ? ' Если это слишком много — граница где-то не замкнута.' : ''));
    }
    _landCount(){ let n = 0; for(let i = 0; i < this.N; i++) n += this.ter[i]; return n; }
    _hasBorders(){ for(let i = 0; i < this.N; i++) if(this.brd[i] === 1) return true; return false; }
    _status(t){ if(this.onStatus) this.onStatus(t); }

    // ---------- вид: масштаб и перемещение ----------
    applyView(){
      this.stage.style.transform = 'translate(' + this.tx + 'px,' + this.ty + 'px) scale(' + this.scale + ')';
      this.canvas.style.imageRendering = this.scale >= 2 ? 'pixelated' : 'auto';
      if(this.onZoom) this.onZoom(this.scale);
    }
    fit(){
      const vw = this.view.clientWidth, vh = this.view.clientHeight;
      if(!vw || !vh) return;
      this.scale = Math.min(vw / this.w, vh / this.h) * 0.96;
      this.tx = (vw - this.w * this.scale) / 2; this.ty = (vh - this.h * this.scale) / 2;
      this.fitted = true; this.applyView();
    }
    zoomAt(factor, px, py){
      const ns = Math.max(0.05, Math.min(24, this.scale * factor));
      const k = ns / this.scale;
      this.tx = px - (px - this.tx) * k; this.ty = py - (py - this.ty) * k; this.scale = ns; this.applyView();
    }
    zoomBy(factor){ this.zoomAt(factor, this.view.clientWidth / 2, this.view.clientHeight / 2); }
    toCell(e){
      const r = this.view.getBoundingClientRect();
      return { x: Math.floor((e.clientX - r.left - this.tx) / this.scale), y: Math.floor((e.clientY - r.top - this.ty) / this.scale) };
    }
    clampCell(c){ return { x: Math.max(0, Math.min(this.w - 1, c.x)), y: Math.max(0, Math.min(this.h - 1, c.y)) }; }

    // ---------- события ----------
    _bind(){
      const v = this.view;
      this._ro = new ResizeObserver(() => { if(!this.fitted) this.fit(); });
      this._ro.observe(v);
      v.addEventListener('wheel', e => {
        e.preventDefault();
        const r = v.getBoundingClientRect();
        this.zoomAt(e.deltaY < 0 ? 1.18 : 1 / 1.18, e.clientX - r.left, e.clientY - r.top);
      }, { passive: false });
      v.addEventListener('contextmenu', e => e.preventDefault());
      v.addEventListener('pointerdown', e => this._down(e));
      v.addEventListener('pointermove', e => this._move(e));
      v.addEventListener('pointerup', e => this._up(e));
      v.addEventListener('pointercancel', e => this._up(e));
      v.addEventListener('pointerleave', () => { if(!this.drag) this.octx.clearRect(0, 0, this.w, this.h); });
      this._kd = e => this._key(e, true); this._ku = e => this._key(e, false);
      document.addEventListener('keydown', this._kd); document.addEventListener('keyup', this._ku);
    }
    _key(e, down){
      const t = e.target, tag = t && t.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable);
      if(e.code === 'Space'){
        if(typing || !this.host.offsetParent) return;
        this.spaceDown = down; if(down) e.preventDefault(); this.view.classList.toggle('wm-pan', down); return;
      }
      if(!down || typing || this.readonly || !this.host.offsetParent) return;
      if(e.ctrlKey || e.metaKey){
        const k = e.key.toLowerCase();
        if(k === 'z' && !e.shiftKey){ e.preventDefault(); this.undo(); }
        else if(k === 'x' || k === 'y' || (k === 'z' && e.shiftKey)){ e.preventDefault(); this.redo(); }
      }
    }
    _down(e){
      if(this.drag) return;
      const pan = e.button === 1 || e.button === 2 || this.spaceDown || this.tool === 'pan' || this.readonly;
      this.view.setPointerCapture(e.pointerId);
      if(pan){
        this.drag = { kind: 'pan', sx: e.clientX, sy: e.clientY, tx: this.tx, ty: this.ty, moved: false, id: e.pointerId, ev: e };
        this.view.classList.add('wm-panning'); return;
      }
      if(e.button !== 0) return;
      const c = this.clampCell(this.toCell(e));
      if(this.tool === 'bucket'){ this.bucket(c.x, c.y); this.drag = { kind: 'none', id: e.pointerId }; return; }
      this._begin();
      this.drag = { kind: 'draw', last: c, start: c, id: e.pointerId };
      if(this.shape === 'free'){
        this._stamp(c.x, c.y, this._radius(this.tool), this.tool);
        this.flush(this.dr); this.dr = null;
      }
    }
    _move(e){
      const d = this.drag;
      if(d && d.kind === 'pan'){
        const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
        if(Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
        this.tx = d.tx + dx; this.ty = d.ty + dy; this.applyView(); return;
      }
      const c = this.clampCell(this.toCell(e));
      if(d && d.kind === 'draw'){
        const r = this._radius(this.tool);
        if(this.shape === 'free'){
          this._line(d.last.x, d.last.y, c.x, c.y, r, this.tool);
          d.last = c; this.flush(this.dr); this.dr = null;
        } else {
          d.cur = c; this._preview(d.start, c);
        }
        return;
      }
      if(!this.readonly && this.tool !== 'pan' && this.tool !== 'bucket') this._cursor(c); else this.octx.clearRect(0, 0, this.w, this.h);
    }
    _up(e){
      const d = this.drag; if(!d) return;
      this.drag = null;
      try{ this.view.releasePointerCapture(e.pointerId); }catch(_){}
      this.view.classList.remove('wm-panning');
      if(d.kind === 'pan'){
        if(!d.moved && this.onCellClick && e.type === 'pointerup' && e.button === 0){
          const c = this.toCell(e);
          if(c.x >= 0 && c.y >= 0 && c.x < this.w && c.y < this.h) this.onCellClick(c.x, c.y, e);
        }
        return;
      }
      if(d.kind === 'draw'){
        this.octx.clearRect(0, 0, this.w, this.h);
        if(this.shape !== 'free'){
          const end = d.cur || d.start, r = this._radius(this.tool);
          if(this.shape === 'line') this._line(d.start.x, d.start.y, end.x, end.y, r, this.tool);
          else if(this.shape === 'rect') this._rect(d.start, end, this.tool);
          else this._ellipse(d.start, end, this.tool);
        }
        this._commit();
      }
    }
    _cursor(c){
      const o = this.octx; o.clearRect(0, 0, this.w, this.h);
      const r = this._radius(this.tool);
      o.lineWidth = Math.max(1, 1.5 / this.scale); o.strokeStyle = 'rgba(0,0,0,.75)';
      o.beginPath(); o.arc(c.x + 0.5, c.y + 0.5, r + 0.5, 0, Math.PI * 2); o.stroke();
    }
    _preview(a, b){
      const o = this.octx; o.clearRect(0, 0, this.w, this.h);
      const r = this._radius(this.tool), fillT = this._fillTool(this.tool);
      o.lineCap = 'round'; o.lineJoin = 'round';
      o.strokeStyle = fillT ? 'rgba(0,0,0,.7)' : 'rgba(255,255,255,.9)';
      o.fillStyle = this.tool === 'water' ? 'rgba(63,127,193,.55)' : this.tool === 'land' ? 'rgba(216,201,143,.65)' : 'rgba(255,255,255,.25)';
      o.lineWidth = Math.max(1, 1.5 / this.scale);
      if(this.shape === 'line'){
        o.lineWidth = r * 2 + 1; o.strokeStyle = fillT ? o.fillStyle : 'rgba(255,255,255,.9)';
        o.beginPath(); o.moveTo(a.x + 0.5, a.y + 0.5); o.lineTo(b.x + 0.5, b.y + 0.5); o.stroke();
      } else if(this.shape === 'rect'){
        const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), W = Math.abs(a.x - b.x) + 1, H = Math.abs(a.y - b.y) + 1;
        if(fillT) o.fillRect(x, y, W, H); o.strokeRect(x, y, W, H);
      } else {
        const cx = (a.x + b.x) / 2 + 0.5, cy = (a.y + b.y) / 2 + 0.5;
        o.beginPath(); o.ellipse(cx, cy, Math.abs(a.x - b.x) / 2 + 0.5, Math.abs(a.y - b.y) / 2 + 0.5, 0, 0, Math.PI * 2);
        if(fillT) o.fill(); o.stroke();
      }
    }

    // ---------- метаданные, файл, PNG ----------
    getMeta(){
      const used = {};
      for(let i = 0; i < this.N; i++){ const c = this.cty[i]; if(c) used[c] = 1; }
      const countries = {};
      for(const id in this.countries) if(used[id]) countries[id] = this.countries[id];
      return { countries, nextId: this.nextId };
    }
    setMeta(m){
      this.countries = (m && m.countries) ? JSON.parse(JSON.stringify(m.countries)) : {};
      this.nextId = (m && m.nextId) || 1;
      for(const id in this.countries) if(+id >= this.nextId) this.nextId = +id + 1;
      this.fullRender();
    }
    async serialize(){
      const hdr = new ArrayBuffer(12), dv = new DataView(hdr);
      dv.setUint8(0, 87); dv.setUint8(1, 77); dv.setUint8(2, 49); dv.setUint8(3, 0);
      dv.setUint32(4, this.w, true); dv.setUint32(8, this.h, true);
      const raw = new Blob([hdr, this.ter, this.brd, this.cty, this.reg]);
      if(typeof CompressionStream === 'undefined') throw new Error('Браузер не поддерживает сжатие карты — обновите браузер');
      return await new Response(raw.stream().pipeThrough(new CompressionStream('gzip'))).blob();
    }
    async loadBytes(buf){
      if(typeof DecompressionStream === 'undefined') throw new Error('Браузер не поддерживает чтение карты — обновите браузер');
      const ab = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      const dv = new DataView(ab);
      if(dv.getUint8(0) !== 87 || dv.getUint8(1) !== 77) throw new Error('Файл карты повреждён');
      const w = dv.getUint32(4, true), h = dv.getUint32(8, true);
      if(w !== this.w || h !== this.h) throw new Error('Размер карты не совпадает');
      const N = this.N;
      this.ter.set(new Uint8Array(ab, 12, N)); this.brd.set(new Uint8Array(ab, 12 + N, N));
      this.cty.set(new Uint16Array(ab.slice(12 + 2 * N, 12 + 4 * N))); this.reg.set(new Uint16Array(ab.slice(12 + 4 * N, 12 + 6 * N)));
      this.undoStack = []; this.redoStack = []; this.stackCells = 0; this.dirty = false;
      this.fullRender();
    }
    toPNG(){ return new Promise(res => this.canvas.toBlob(res, 'image/png')); }
    destroy(){
      document.removeEventListener('keydown', this._kd); document.removeEventListener('keyup', this._ku);
      if(this._ro) this._ro.disconnect();
      this.host.innerHTML = '';
    }
  }
  window.WorldMap = WorldMap;
})();
