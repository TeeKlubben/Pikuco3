/* ===== Список стран/регионов на карте (полупрозрачная табличка) =====
   WorldList.attach(map, viewEl, layoutEl) */
(function(){
  const el = (tag, cls, text) => { const e = document.createElement(tag); if(cls) e.className = cls; if(text != null) e.textContent = text; return e; };
  function attach(m, layout){
    const box = el('div', 'wm-list');
    const head = el('div', 'wm-list-head');
    const title = el('b', null, 'Страны');
    const sort = el('button', 'wm-list-sort', 'Площадь ↓'); sort.type = 'button'; sort.title = 'Сортировка по территории';
    const fold = el('button', 'wm-list-fold', '–'); fold.type = 'button'; fold.title = 'Свернуть';
    head.appendChild(title); head.appendChild(sort); head.appendChild(fold);
    const body = el('div', 'wm-list-body');
    box.appendChild(head); box.appendChild(body);
    layout.appendChild(box);
    let desc = true, folded = false, timer = null;

    function areas(kind){
      const arr = kind === 'region' ? m.reg : m.cty, out = {};
      for(let i = 0; i < m.N; i++){ const c = arr[i]; if(c && m.ter[i]) out[c] = (out[c] || 0) + 1; }
      return out;
    }
    function render(){
      const kind = m.viewMode === 'regions' ? 'region' : 'country';
      const set = m.ents(kind), ar = areas(kind);
      title.textContent = kind === 'region' ? 'Регионы' : 'Страны';
      const ids = Object.keys(ar).filter(id => set[id]);
      const total = ids.reduce((s, id) => s + ar[id], 0) || 1;
      ids.sort((a, b) => desc ? ar[b] - ar[a] : ar[a] - ar[b]);
      sort.textContent = desc ? 'Площадь ↓' : 'Площадь ↑';
      body.innerHTML = '';
      if(!ids.length){ body.appendChild(el('div', 'wm-list-empty', kind === 'region' ? 'Регионов пока нет' : 'Стран пока нет')); return; }
      ids.forEach(id => {
        const e = set[id];
        const row = el('div', 'wm-list-row');
        const dot = el('i'); dot.style.background = e.color;
        row.appendChild(dot);
        row.appendChild(el('span', 'n', e.name || 'Без названия'));
        row.appendChild(el('span', 'a', (ar[id] / total * 100).toFixed(ar[id] / total < .1 ? 1 : 0) + '%'));
        row.title = (e.name || 'Без названия') + ' — ' + ar[id].toLocaleString('ru-RU') + ' клеток';
        row.onclick = () => { if(m.panelSelect) m.panelSelect({ kind, id: +id }); };
        body.appendChild(row);
      });
    }
    function later(){ clearTimeout(timer); timer = setTimeout(() => { if(!folded) render(); }, 350); }
    sort.onclick = () => { desc = !desc; render(); };
    fold.onclick = () => { folded = !folded; body.style.display = folded ? 'none' : 'block'; sort.style.display = folded ? 'none' : ''; fold.textContent = folded ? '+' : '–'; if(!folded) render(); };
    // цепляемся к обратным вызовам карты, не ломая прежние
    ['onChange', 'onMeta', 'onViewMode'].forEach(k => { const prev = m[k]; m[k] = function(){ if(prev) prev.apply(m, arguments); later(); }; });
    m.listRefresh = later;
    // сдвигаем табличку влево, когда открыт инфоблок
    const info = layout.querySelector('.wm-info');
    if(info){ const sync = () => layout.classList.toggle('has-info', !info.hidden); new MutationObserver(sync).observe(info, { attributes: true, attributeFilter: ['hidden'] }); sync(); }
    m.listDestroy = () => { clearTimeout(timer); box.remove(); };
    render();
  }
  window.WorldList = { attach };
})();
