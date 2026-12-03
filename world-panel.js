/* ===== Инфоблок страны/региона (как в Википедии) =====
   WorldPanel.attach(map, box, editable) — подключает клики по карте и панель справа. */
(function(){
  const SUGGEST = ['Население', 'Религия', 'Раса', 'Народ', 'Язык', 'Города', 'Сведения'];
  const el = (tag, cls, text) => { const e = document.createElement(tag); if(cls) e.className = cls; if(text != null) e.textContent = text; return e; };
  const safeUrl = u => (typeof u === 'string' && /^https?:\/\//i.test(u)) ? u : '';

  function attach(m, box, editable){
    const st = { sel: null };
    m._panel = st;
    m.pick = null;

    function hide(){ st.sel = null; m.pick = null; m.setSelected(null); box.hidden = true; box.innerHTML = ''; }
    function entOf(sel){ return sel ? m.ents(sel.kind)[sel.id] : null; }
    function touch(recolor){ m.touchMeta(!!recolor); }

    function startPick(target){
      if(m.pick && m.pick.target === target){ m.pick = null; m._status(''); render(); return; }
      m.pick = { kind: st.sel.kind, id: st.sel.id, target };
      if(m.tool !== 'info'){ m.tool = 'info'; if(m.onTool) m.onTool(); }
      m._status('Кликните по территории этой ' + (st.sel.kind === 'region' ? 'области' : 'страны') + ', чтобы поставить точку. Esc — отмена.');
      render();
    }

    function dotBtn(target, cls, has){
      const b = el('button', 'wp-dot ' + cls + ((m.pick && m.pick.target === target) ? ' on' : '') + (has ? ' has' : ''));
      b.type = 'button';
      b.title = has ? 'Точка стоит на карте. Нажмите, чтобы поставить заново.' : 'Поставить точку на карте';
      b.onclick = () => startPick(target);
      return b;
    }

    function render(){
      const e = entOf(st.sel);
      if(!e){ hide(); return; }
      const sel = st.sel;
      box.hidden = false; box.innerHTML = '';
      const kindName = sel.kind === 'region' ? 'Регион' : 'Страна';

      // шапка
      const head = el('div', 'wp-head');
      head.style.background = e.color;
      const title = el('div', 'wp-title', e.name || ('Без названия (' + kindName.toLowerCase() + ')'));
      head.appendChild(title);
      const x = el('button', 'wp-x', '✕'); x.type = 'button'; x.title = 'Закрыть'; x.onclick = hide;
      head.appendChild(x);
      box.appendChild(head);

      const body = el('div', 'wp-body');
      box.appendChild(body);
      if(sel.kind === 'region' && e.country && m.countries[e.country]){
        body.appendChild(el('div', 'wp-sub', 'Часть страны: ' + (m.countries[e.country].name || 'без названия')));
      }

      // флаг
      const flagUrl = safeUrl(e.flag);
      const fl = el('div', 'wp-flag');
      if(flagUrl){ const im = el('img'); im.src = flagUrl; im.alt = 'Флаг'; fl.appendChild(im); }
      else if(editable) fl.appendChild(el('span', 'wp-flag-empty', 'Флаг'));
      if(flagUrl || editable) body.appendChild(fl);

      if(!editable){
        // ----- чтение: таблица как в википедии -----
        const t = el('table', 'wp-table');
        const addRow = (l, v) => { if(!v) return; const tr = el('tr'); tr.appendChild(el('th', null, l)); tr.appendChild(el('td', null, v)); t.appendChild(tr); };
        addRow('Столица', e.cap);
        e.rows.forEach(r => addRow(r.l || '—', r.v));
        if(t.children.length) body.appendChild(t);
        else body.appendChild(el('div', 'wp-sub', 'Автор пока ничего не добавил.'));
        return;
      }

      // ----- редактирование -----
      {
        const fb = el('div', 'wp-flagbtns');
        const lab = el('label', 'btn btn-secondary wp-small', flagUrl ? 'Заменить флаг' : '🏳 Загрузить флаг');
        const inp = el('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.style.display = 'none';
        inp.onchange = async () => {
          const f = inp.files[0]; if(!f) return;
          lab.textContent = 'Загружаю...';
          try{ e.flag = await uploadImage(f); touch(); render(); }
          catch(err){ lab.textContent = 'Не получилось: ' + (err.message || err); }
        };
        lab.appendChild(inp); fb.appendChild(lab);
        if(flagUrl){ const rm = el('button', 'btn btn-secondary wp-small', 'Убрать'); rm.type = 'button'; rm.onclick = () => { e.flag = ''; touch(); render(); }; fb.appendChild(rm); }
        body.appendChild(fb);
      }

      const field = (label, input, extra) => {
        const row = el('div', 'wp-row');
        row.appendChild(el('label', null, label));
        const line = el('div', 'wp-line');
        line.appendChild(input);
        if(extra) extra.forEach(n => line.appendChild(n));
        row.appendChild(line);
        return row;
      };

      // цвет
      const col = el('input'); col.type = 'color'; col.value = /^#[0-9a-f]{6}$/i.test(e.color) ? e.color : '#cccccc';
      col.onchange = () => { e.color = col.value; head.style.background = e.color; touch(true); };
      body.appendChild(field('Цвет', col));

      // название (строка есть всегда, удалить нельзя)
      const nm = el('input'); nm.type = 'text'; nm.maxLength = 40; nm.value = e.name; nm.placeholder = 'Название';
      nm.oninput = () => { e.name = nm.value; title.textContent = e.name || ('Без названия (' + kindName.toLowerCase() + ')'); touch(); };
      body.appendChild(field('Название', nm));

      // столица + красный кружок установки точки
      const cp = el('input'); cp.type = 'text'; cp.maxLength = 40; cp.value = e.cap; cp.placeholder = 'Название столицы';
      cp.oninput = () => { e.cap = cp.value; touch(); };
      const capExtra = [dotBtn('cap', 'red', !!e.capPt)];
      if(e.capPt){ const c = el('button', 'wp-del', '✕'); c.type = 'button'; c.title = 'Убрать точку с карты'; c.onclick = () => { e.capPt = null; touch(); render(); }; capExtra.push(c); }
      body.appendChild(field('Столица', cp, capExtra));

      // свои строки
      e.rows.forEach((r, k) => {
        const row = el('div', 'wp-row wp-custom');
        const line = el('div', 'wp-line');
        const l = el('input'); l.type = 'text'; l.maxLength = 30; l.value = r.l; l.placeholder = 'Название строки'; l.className = 'wp-rl';
        l.oninput = () => { r.l = l.value; touch(); };
        line.appendChild(l);
        line.appendChild(dotBtn(k, 'gray', !!r.pt));
        if(r.pt){ const c = el('button', 'wp-del', '✕'); c.type = 'button'; c.title = 'Убрать точку с карты'; c.onclick = () => { r.pt = null; touch(); render(); }; line.appendChild(c); }
        const d = el('button', 'wp-del', '🗑'); d.type = 'button'; d.title = 'Удалить строку';
        d.onclick = () => { if(m.pick && m.pick.target === k) m.pick = null; e.rows.splice(k, 1); touch(); render(); };
        line.appendChild(d);
        row.appendChild(line);
        const v = el('textarea'); v.rows = 2; v.maxLength = 600; v.value = r.v; v.placeholder = 'Информация';
        v.oninput = () => { r.v = v.value; touch(); };
        row.appendChild(v);
        body.appendChild(row);
      });

      const add = el('button', 'add-btn', '+ Добавить строку'); add.type = 'button';
      add.onclick = () => { e.rows.push({ l: '', v: '', pt: null }); touch(); render(); };
      body.appendChild(add);
      const chips = el('div', 'wp-chips');
      SUGGEST.forEach(s => {
        const c = el('button', 'wp-chip', s); c.type = 'button';
        c.onclick = () => { e.rows.push({ l: s, v: '', pt: null }); touch(); render(); };
        chips.appendChild(c);
      });
      body.appendChild(chips);

      // подпись на карте
      const lb = el('div', 'wp-label');
      lb.appendChild(el('b', null, 'Подпись на карте'));
      const slider = (label, min, max, key, fmt) => {
        const w = el('label', 'wp-sl');
        const out = el('span', null, fmt(e.lab[key]));
        const r = el('input'); r.type = 'range'; r.min = min; r.max = max; r.value = e.lab[key];
        r.oninput = () => { e.lab[key] = +r.value; out.textContent = fmt(e.lab[key]); touch(); };
        w.appendChild(el('span', null, label)); w.appendChild(r); w.appendChild(out);
        return w;
      };
      lb.appendChild(slider('Размер', 0, 160, 'size', v => v ? v : 'авто'));
      lb.appendChild(slider('Дуга', -100, 100, 'curve', v => v ? v + '%' : 'прямо'));
      lb.appendChild(slider('Поворот', -90, 90, 'angle', v => v + '°'));
      const rs = el('button', 'btn btn-secondary wp-small', 'Сбросить подпись'); rs.type = 'button';
      rs.onclick = () => { e.lab = { size: 0, curve: 0, angle: 0 }; touch(); render(); };
      lb.appendChild(rs);
      body.appendChild(lb);
    }

    function select(ent){
      st.sel = ent; m.pick = null; m.setSelected(ent);
      if(ent) render(); else hide();
    }

    m.onCellClick = (x, y) => {
      if(editable && m.pick){
        const p = m.pick, e = m.ents(p.kind)[p.id];
        if(!e){ m.pick = null; return; }
        if(!m._inside(p.kind, p.id, { x, y })){ m._status('Точка должна стоять на территории этой ' + (p.kind === 'region' ? 'области' : 'страны') + '.'); return; }
        if(p.target === 'cap') e.capPt = { x, y }; else if(e.rows[p.target]) e.rows[p.target].pt = { x, y };
        m.pick = null; m._status('Точка поставлена.'); touch(); render(); return;
      }
      if(editable && m.tool !== 'info') return;
      select(m.entityAt(x, y));
    };
    m._esc = ev => { if(ev.key === 'Escape' && m.pick){ m.pick = null; m._status(''); render(); } };
    document.addEventListener('keydown', m._esc);
    m.panelRefresh = () => { if(st.sel) render(); };
    m.panelHide = hide;
    m.panelSelect = select;
    m.panelDestroy = () => document.removeEventListener('keydown', m._esc);
    box.hidden = true;
  }

  window.WorldPanel = { attach };
})();
