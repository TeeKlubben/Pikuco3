/* ===== Карта мира: подписи, метки, подсветка, подсказки =====
   Дополняет WorldMap из world-map.js (подключается после него). */
(function(){
  const P = WorldMap.prototype;

  P.ents = function(kind){ return kind === 'region' ? this.regions : this.countries; };

  P._scheduleLabels = function(){
    clearTimeout(this._lt);
    this._lt = setTimeout(() => { if(this.drawLabels) this.drawLabels(); }, 180);
  };

  // какая область под клеткой (с учётом режима «Страны / Регионы»)
  P.entityAt = function(x, y){
    if(x < 0 || y < 0 || x >= this.w || y >= this.h) return null;
    const i = y * this.w + x;
    if(!this.ter[i]) return null;
    if(this.viewMode === 'regions'){
      const r = this.reg[i];
      if(r && this.regions[r]) return { kind: 'region', id: r };
    }
    const c = this.cty[i];
    if(c && this.countries[c]) return { kind: 'country', id: c };
    return null;
  };

  // ---------- где ставить подпись: самая «толстая» точка области ----------
  P.ensureAnchors = function(kind){
    if(!this.anchDirty[kind]) return this.anch[kind];
    const set = this.ents(kind), arr = kind === 'region' ? this.reg : this.cty;
    const want = {};
    let any = false;
    for(const id in set) if(set[id].name){ want[id] = { x0: 1e9, y0: 1e9, x1: -1, y1: -1, n: 0 }; any = true; }
    const out = {};
    if(any){
      const w = this.w, h = this.h;
      for(let y = 0; y < h; y++){
        const row = y * w;
        for(let x = 0; x < w; x++){
          const id = arr[row + x];
          if(!id) continue;
          const b = want[id];
          if(!b) continue;
          if(x < b.x0) b.x0 = x; if(x > b.x1) b.x1 = x; if(y < b.y0) b.y0 = y; if(y > b.y1) b.y1 = y; b.n++;
        }
      }
      for(const id in want){
        const b = want[id];
        if(!b.n) continue;
        const bw = b.x1 - b.x0 + 3, bh = b.y1 - b.y0 + 3;
        const d = new Uint16Array(bw * bh);
        for(let y = 0; y < bh - 2; y++) for(let x = 0; x < bw - 2; x++){
          const i = (b.y0 + y) * w + b.x0 + x;
          if(arr[i] === +id && this.ter[i]) d[(y + 1) * bw + x + 1] = 60000;
        }
        for(let y = 1; y < bh - 1; y++) for(let x = 1; x < bw - 1; x++){
          const i = y * bw + x; if(!d[i]) continue;
          let m = d[i];
          m = Math.min(m, d[i - 1] + 3, d[i - bw] + 3, d[i - bw - 1] + 4, d[i - bw + 1] + 4);
          d[i] = m;
        }
        let best = 0, bx = 0, by = 0;
        for(let y = bh - 2; y >= 1; y--) for(let x = bw - 2; x >= 1; x--){
          const i = y * bw + x; if(!d[i]) continue;
          let m = d[i];
          m = Math.min(m, d[i + 1] + 3, d[i + bw] + 3, d[i + bw + 1] + 4, d[i + bw - 1] + 4);
          d[i] = m;
          if(m > best){ best = m; bx = x; by = y; }
        }
        out[id] = { x: b.x0 + bx - 1, y: b.y0 + by - 1, area: b.n, r: best / 3, w: b.x1 - b.x0 + 1, h: b.y1 - b.y0 + 1 };
      }
    }
    this.anch[kind] = out; this.anchDirty[kind] = false;
    return out;
  };

  // размер подписи по умолчанию (в клетках карты)
  P.autoLabelSize = function(a, name){
    const len = Math.max(3, name.length);
    const byWidth = (a.w * 0.7) / (len * 0.62);
    const byThick = a.r * 1.4;
    return Math.max(8, Math.min(160, Math.min(byWidth, byThick > 8 ? byThick * 1.6 : 12)));
  };

  // ---------- метки (столицы и точки) ----------
  P.markers = function(){
    const res = [];
    const add = (kind, id, e) => {
      if(e.capPt) res.push({ x: e.capPt.x, y: e.capPt.y, type: 'cap', kind, id, title: e.cap || e.name || 'Столица', owner: e.name });
      e.rows.forEach((r, k) => { if(r.pt) res.push({ x: r.pt.x, y: r.pt.y, type: 'pt', kind, id, row: k, title: r.l || 'Точка', text: r.v, owner: e.name }); });
    };
    for(const id in this.countries) add('country', id, this.countries[id]);
    if(this.viewMode === 'regions') for(const id in this.regions) add('region', id, this.regions[id]);
    return res;
  };
  P._dot = function(g, sx, sy, type, r){
    g.save();
    if(type === 'cap'){
      g.beginPath(); g.arc(sx, sy, r, 0, Math.PI * 2); g.fillStyle = '#d0162c'; g.fill();
      g.lineWidth = Math.max(1, r * 0.22); g.strokeStyle = 'rgba(0,0,0,.55)'; g.stroke();
      g.beginPath(); g.arc(sx, sy, r * 0.45, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill();
    } else {
      g.beginPath(); g.arc(sx, sy, r * 0.8, 0, Math.PI * 2); g.fillStyle = '#7d7d7d'; g.fill();
      g.lineWidth = Math.max(1, r * 0.25); g.strokeStyle = '#fff'; g.stroke();
    }
    g.restore();
  };

  // ---------- текст: прямой или дугой ----------
  P._text = function(g, text, x, y, px, curve, angleDeg){
    g.save();
    g.translate(x, y); g.rotate(angleDeg * Math.PI / 180);
    g.font = '800 ' + px + 'px "Segoe UI",Arial,sans-serif';
    g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.lineWidth = Math.max(2, px * 0.18); g.strokeStyle = 'rgba(255,255,255,.92)'; g.fillStyle = '#1f1a1a';
    const W = g.measureText(text).width;
    if(!curve || text.length < 2){
      g.textAlign = 'center'; g.strokeText(text, 0, 0); g.fillText(text, 0, 0);
    } else {
      const arc = Math.min(Math.abs(curve), 100) / 100 * Math.PI * 0.95;
      const R = W / arc, up = curve > 0;
      let s = 0;
      g.textAlign = 'center';
      for(const ch of text){
        const cw = g.measureText(ch).width;
        const a = -arc / 2 + (s + cw / 2) / R;
        g.save();
        if(up){ g.translate(R * Math.sin(a), R * (1 - Math.cos(a)) - R * (1 - Math.cos(arc / 2)) * 0.5); g.rotate(a); }
        else { g.translate(R * Math.sin(a), -R * (1 - Math.cos(a)) + R * (1 - Math.cos(arc / 2)) * 0.5); g.rotate(-a); }
        g.strokeText(ch, 0, 0); g.fillText(ch, 0, 0);
        g.restore();
        s += cw;
      }
    }
    g.restore();
  };

  // scale/tx/ty — как у карты; exp — экспорт PNG (масштаб 1, всё крупнее)
  P.paintLabels = function(g, scale, tx, ty, exp){
    const kind = this.viewMode === 'regions' ? 'region' : 'country';
    const set = this.ents(kind);
    const anch = this.ensureAnchors(kind);
    for(const id in set){
      const e = set[id], a = anch[id];
      if(!e.name || !a) continue;
      const size = e.lab.size > 0 ? e.lab.size : this.autoLabelSize(a, e.name);
      const px = Math.min(700, size * scale);
      if(px < 7 && !exp) continue;
      this._text(g, e.name, (a.x + 0.5) * scale + tx, (a.y + 0.5) * scale + ty, px, e.lab.curve || 0, e.lab.angle || 0);
    }
    const f = exp ? 1 : Math.max(0.4, Math.min(1, scale / 1.2));
    const r = exp ? 8 : Math.max(2.5, 6 * f);
    const fpx = exp ? 15 : 12 * f;
    this.markers().forEach(m => {
      const sx = (m.x + 0.5) * scale + tx, sy = (m.y + 0.5) * scale + ty;
      this._dot(g, sx, sy, m.type, r);
      if(m.type === 'cap' && m.title && (fpx >= 7 || exp)){
        g.save();
        g.font = '700 ' + fpx + 'px "Segoe UI",Arial,sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
        g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,.92)'; g.fillStyle = '#1f1a1a';
        g.strokeText(m.title, sx + r + 4, sy); g.fillText(m.title, sx + r + 4, sy);
        g.restore();
      }
    });
  };

  P.drawLabels = function(){
    const v = this.view, c = this.lcv;
    if(!v || !v.isConnected || !v.clientWidth) return;
    const dpr = window.devicePixelRatio || 1;
    const W = v.clientWidth, H = v.clientHeight;
    if(c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)){
      c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
      c.style.width = W + 'px'; c.style.height = H + 'px';
    }
    const g = c.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height);
    g.scale(dpr, dpr);
    this.paintLabels(g, this.scale, this.tx, this.ty, false);
  };

  // ---------- подсветка области ----------
  P._applyHL = function(){
    const t = this.hoverEnt || this.selEnt;
    const key = t ? t.kind + ':' + t.id : '';
    if(key === this.hlKey) return;
    this.hlKey = key;
    this.hctx.clearRect(0, 0, this.w, this.h);
    if(!t) return;
    const arr = t.kind === 'region' ? this.reg : this.cty, id = +t.id, w = this.w, h = this.h;
    let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
    for(let y = 0; y < h; y++){
      const row = y * w;
      for(let x = 0; x < w; x++) if(arr[row + x] === id){
        if(x < x0) x0 = x; if(x > x1) x1 = x; if(y < y0) y0 = y; if(y > y1) y1 = y;
      }
    }
    if(x1 < 0) return;
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    const img = this.hctx.createImageData(bw, bh), u = new Uint32Array(img.data.buffer);
    for(let y = 0; y < bh; y++) for(let x = 0; x < bw; x++){
      if(arr[(y0 + y) * w + x0 + x] === id) u[y * bw + x] = 0x66ffffff;
    }
    this.hctx.putImageData(img, x0, y0);
  };
  P.highlight = function(ent){ this.hoverEnt = ent; this._applyHL(); };
  P.setSelected = function(ent){ this.selEnt = ent; this._applyHL(); };

  // ---------- наведение и подсказки ----------
  P.hover = function(e){
    const interactive = this.readonly || this.tool === 'info';
    if(!interactive){ this.leaveHover(true); return; }
    const r = this.view.getBoundingClientRect();
    const px = e.clientX - r.left, py = e.clientY - r.top;
    let hit = null;
    for(const m of this.markers()){
      const sx = (m.x + 0.5) * this.scale + this.tx, sy = (m.y + 0.5) * this.scale + this.ty;
      if(Math.hypot(sx - px, sy - py) <= 10){ hit = m; break; }
    }
    const tip = this.tip;
    if(hit){
      tip.innerHTML = '';
      const b = document.createElement('b');
      b.textContent = hit.type === 'cap' ? 'Столица: ' + hit.title : hit.title;
      tip.appendChild(b);
      const sub = hit.type === 'cap' ? hit.owner : hit.text;
      if(sub){ const d = document.createElement('div'); d.textContent = String(sub).slice(0, 200); tip.appendChild(d); }
      tip.style.display = 'block';
      tip.style.left = Math.min(px + 14, this.view.clientWidth - 230) + 'px'; tip.style.top = (py + 14) + 'px';
    } else tip.style.display = 'none';
    const c = this.toCell(e);
    this.highlight(this.entityAt(c.x, c.y));
  };
  P.leaveHover = function(keepSel){
    if(this.tip) this.tip.style.display = 'none';
    if(this.hoverEnt){ this.hoverEnt = null; this._applyHL(); }
  };
})();
