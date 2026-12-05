/* ===== Миры: каркас (шаг А) =====
   Файл подключается ДО основного скрипта. Все функции из index.html (sb, gid, showPage,
   currentUser, escapeHtml, uploadImage, openAuth, goHome ...) вызываются только во время работы,
   поэтому к этому моменту уже доступны. */
(function(){
  const SIZES = [
    { key: 's', w: 1500, h: 900,  name: 'Небольшая', hint: '1500 × 900' },
    { key: 'm', w: 2000, h: 1200, name: 'Средняя',   hint: '2000 × 1200' },
    { key: 'l', w: 3000, h: 1800, name: 'Большая',   hint: '3000 × 1800' }
  ];
  let W = null;            // редактируемый мир: { id, title, description, preview, published, size, saved, map, ... }
  let viewMap = null, lastEditorHash = '';
  let wEditKey = null;
  let pendingPreview = null;

  const $ = id => document.getElementById(id);
  function ensurePages(){
    if($('worldsPage')) return;
    const holder = document.createElement('div');
    holder.innerHTML =
      '<div id="createTopPage" class="page" style="padding:40px 24px">' +
        '<h2 style="color:#fff;margin-bottom:24px;text-align:center">Что создаём?</h2>' +
        '<div class="kind-grid big-kinds" id="createTopGrid"></div>' +
      '</div>' +
      '<div id="worldsPage" class="page">' +
        '<button class="btn btn-secondary" id="worldsBack" style="margin-bottom:16px">← Назад</button>' +
        '<h2 style="color:#fff;margin-bottom:20px">Мир: новый или ваши миры</h2>' +
        '<div class="kind-grid" id="worldsGrid"></div>' +
      '</div>' +
      '<div id="worldEditPage" class="page">' +
        '<h2 class="page-title" id="wePageTitle" style="margin-bottom:20px">Новый мир</h2>' +
        '<div class="w-box"><h3>Основное</h3>' +
          '<div class="field"><label>Название мира</label><input id="weTitle" maxlength="60" placeholder="например, Королевства Заречья"></div>' +
          '<div class="field"><label>Описание (видно на карточке)</label><textarea id="weDesc" rows="2" maxlength="120" placeholder="Коротко о мире"></textarea></div>' +
          '<div class="field"><label>Картинка для превью</label>' +
            '<div class="img-row"><input type="file" id="weAva" accept="image/*"><img class="thumb" id="weAvaPrev" style="display:none"></div></div>' +
        '</div>' +
        '<div class="w-box"><h3>Размер карты</h3><div class="w-size-row" id="weSizes"></div>' +
          '<div class="hint-small" id="weSizeHint" style="margin-top:8px"></div></div>' +
        '<div class="w-box w-mapbox"><h3>Карта</h3><div id="weToolbar" class="wm-toolbar"></div><div class="wm-layout"><div id="weMap" class="wm-main"></div><aside id="weInfo" class="wm-info" hidden></aside></div><div class="w-mapstatus" id="weMapStatus"></div>' +
          '<div class="hint-small">Колесо мыши — масштаб. Пробел + перетаскивание (или средняя кнопка / инструмент «Двигать») — перемещение. Ctrl+Z — назад, Ctrl+X — вперёд.</div></div>' +
        '<div class="w-box" id="weCollab" style="display:none"></div>' +
        '<div class="w-btns" id="weBtns"></div>' +
        '<div class="w-msg" id="weMsg"></div>' +
      '</div>' +
      '<div id="worldViewPage" class="page">' +
        '<div class="w-view-head"><img class="w-cover" id="wvCover"><div>' +
          '<h1 id="wvTitle"></h1><p id="wvDesc"></p>' +
          '<p style="margin-top:8px"><span class="world-badge" style="position:static">Мир</span> <span id="wvAuthor" style="cursor:pointer"></span></p>' +
          '<div class="w-btns" style="margin-top:12px"><button class="btn btn-create" id="wvEdit" style="display:none;flex:none">✏️ Редактировать</button></div>' +
        '</div></div>' +
        '<div id="wvBox" class="wm-box">' + '<div class="wm-row" id="wvBar">' +
          '<button type="button" class="wm-tool wm-vm on" data-m="countries"><span>🗺</span><small>Страны</small></button>' +
          '<button type="button" class="wm-tool wm-vm" data-m="regions"><span>🧩</span><small>Регионы</small></button>' +
          '<span class="wm-sep"></span><button type="button" class="btn btn-secondary wm-btn" id="wvFull" title="На весь экран (Esc — выйти)">⛶</button><button type="button" class="btn btn-secondary wm-btn" id="wvPng">⬇ PNG</button></div>' +
        '<div class="wm-layout"><div id="wvMap" class="wm-main"></div><aside id="wvInfo" class="wm-info" hidden></aside></div><div class="w-mapstatus" id="wvStatus"></div></div>' +
        '<div id="wvSocial"></div>' +
      '</div>';
    const footer = document.querySelector('footer');
    while(holder.firstChild) footer.parentNode.insertBefore(holder.firstChild, footer);
    $('worldsBack').onclick = () => location.hash = '#/create';
    $('weAva').onchange = () => {
      const f = $('weAva').files[0];
      pendingPreview = f || null;
      const im = $('weAvaPrev');
      if(f){ im.src = URL.createObjectURL(f); im.style.display = 'inline-block'; }
    };
  }

  // ---------- верхний уровень «Создать» ----------
  function openCreateTop(){
    ensurePages();
    showPage('createTopPage');
    const g = $('createTopGrid');
    g.innerHTML = '';
    [['🧩', 'Тест', 'Квизы, тирлисты и челленджи', '#/create/test'],
     ['🗺', 'Мир', 'Интерактивная карта для вашего мира', '#/create/world']].forEach(k => {
      const d = document.createElement('div');
      d.className = 'kind-card';
      d.innerHTML = '<div class="kind-ico">' + k[0] + '</div><h3>' + k[1] + '</h3><p>' + k[2] + '</p>';
      d.onclick = () => location.hash = k[3];
      g.appendChild(d);
    });
  }

  // ---------- мои миры ----------
  async function openWorldsList(){
    ensurePages();
    showPage('worldsPage');
    const g = $('worldsGrid');
    g.innerHTML = '';
    const nw = document.createElement('div');
    nw.className = 'kind-card';
    nw.innerHTML = '<div class="kind-ico">➕</div><h3>Новый мир</h3><p>Начать с чистой карты</p>';
    nw.onclick = () => location.hash = '#/world/new';
    g.appendChild(nw);
    let { data, error } = await sb.from('worlds')
      .select('id, title, description, preview, published, updated_at, author_id')
      .eq('author_id', currentUser.id)
      .order('updated_at', { ascending: false });
    if(!error){
      const cr = await sb.from('world_collaborators').select('world_id').eq('user_id', currentUser.id);
      const ids = (cr.data || []).map(r => r.world_id);
      if(ids.length){
        const wr = await sb.from('worlds').select('id, title, description, preview, published, updated_at, author_id').in('id', ids);
        (wr.data || []).forEach(w => { w.collab = true; data.push(w); });
      }
    }
    if(error){
      const p = document.createElement('p');
      p.style.cssText = 'color:#ffd0d0;grid-column:1/-1';
      p.textContent = 'Не удалось загрузить миры (запущен ли stage4.sql?): ' + error.message;
      g.appendChild(p);
      return;
    }
    (data || []).forEach(w => {
      const d = document.createElement('div');
      d.className = 'kind-card';
      d.innerHTML = '<div class="kind-ico">🗺</div><h3>' + escapeHtml(w.title || 'Без названия') + '</h3>' +
        '<p><span class="w-status ' + (w.published ? 'pub' : 'draft') + '" style="margin:0">' + (w.published ? 'Опубликован' : 'Черновик') + '</span>' + (w.collab ? ' <span class="w-status draft" style="margin:0">Соавтор</span>' : '') + '</p>';
      d.onclick = () => location.hash = '#/world/edit/' + w.id;
      g.appendChild(d);
    });
  }

  // ---------- редактор (каркас) ----------
  function renderSizes(){
    const box = $('weSizes');
    box.innerHTML = '';
    SIZES.forEach(s => {
      const d = document.createElement('div');
      d.className = 'w-size' + (W.size === s.key ? ' sel' : '') + (W.saved ? ' locked' : '');
      d.innerHTML = '<b>' + s.name + '</b><small>' + s.hint + '</small>';
      d.onclick = () => {
        if(W.saved || W.size === s.key) return;
        if(W.map && (W.mapDirty || W.metaDirty) && !confirm('Смена размера очистит нарисованное. Продолжить?')) return;
        W.size = s.key; W.w = s.w; W.h = s.h; renderSizes(); mountMap();
      };
      box.appendChild(d);
    });
    $('weSizeHint').textContent = W.saved ? 'Размер выбирается при создании мира и потом не меняется.' : 'Выберите размер до первого сохранения.';
  }
  function setMsg(t, cls){ const m = $('weMsg'); m.textContent = t || ''; m.className = 'w-msg ' + (cls || ''); }

  function isAuthor(){ return !!(currentUser && W && (!W.saved || W.author_id === currentUser.id)); }

  function renderButtons(){
    const box = $('weBtns');
    box.innerHTML = '';
    const add = (txt, cls, fn) => {
      const b = document.createElement('button');
      b.className = 'btn ' + cls; b.textContent = txt; b.onclick = fn; box.appendChild(b); return b;
    };
    if(W.published){
      add('🚀 Опубликовать изменения', 'btn-create', () => saveWorld(true));
      add('Снять с публикации', 'btn-secondary', () => unpublish());
    } else {
      add('💾 Сохранить', 'btn-secondary', () => saveWorld(false));
      add('🚀 Опубликовать', 'btn-create', () => saveWorld(true));
    }
    if(W.map) add('⬇ Скачать PNG', 'btn-secondary', () => downloadPng(W.map, W.title));
    if(W.saved && isAuthor()) add('🗑 Удалить мир', 'btn-secondary', deleteWorld);
    $('wePageTitle').innerHTML = (W.saved ? 'Редактирование мира' : 'Новый мир') +
      (W.saved ? '<span class="w-status ' + (W.published ? 'pub' : 'draft') + '">' + (W.published ? 'Опубликован' : 'Черновик') + '</span>' : '');
  }

  async function openWorldEditor(id){
    ensurePages();
    if(!currentUser){ openAuth('Сначала войдите, чтобы создавать миры!'); goHome(); return; }
    const key = id || 'new';
    if(wEditKey === key && $('worldEditPage').style.display === 'block') return;
    wEditKey = key;
    showPage('worldEditPage');
    pendingPreview = null;
    $('weAva').value = '';
    setMsg('');
    if(W && W.map){ W.map.destroy(); }
    lastEditorHash = location.hash;
    if(!id){
      W = { id: null, title: '', description: '', preview: '', published: false, size: 'm', w: 2000, h: 1200, saved: false, map: null, mapDirty: false, metaDirty: false, mapPath: null, meta: null, updated_at: null };
    } else {
      const { data, error } = await sb.from('worlds').select('*').eq('id', id).single();
      if(error || !data){ alert('Мир не найден или нет доступа'); wEditKey = null; location.hash = '#/create/world'; return; }
      const sz = SIZES.find(s => s.w === data.width && s.h === data.height);
      W = { id: data.id, title: data.title, description: data.description || '', preview: data.preview || '',
            published: !!data.published, size: sz ? sz.key : 'm', w: data.width, h: data.height, saved: true, author_id: data.author_id,
            map: null, mapDirty: false, metaDirty: false, mapPath: data.map_path || null, meta: (data.data && data.data.countries) ? data.data : null, updated_at: data.updated_at };
    }
    $('weTitle').value = W.title;
    $('weDesc').value = W.description;
    const im = $('weAvaPrev');
    if(W.preview){ im.src = W.preview; im.style.display = 'inline-block'; } else im.style.display = 'none';
    renderSizes();
    renderButtons();
    const cb = $('weCollab');
    if(W.saved && isAuthor()){ cb.style.display = 'block'; WorldSocial.mountCollab(cb, W.id); }
    else { cb.style.display = 'none'; cb.innerHTML = ''; }
    mountMap();
  }

  function mapUrl(path){ return sb.storage.from('worlds').getPublicUrl(path).data.publicUrl; }

  async function mountMap(){
    if(W.map){ W.map.destroy(); W.map = null; }
    const m = new WorldMap($('weMap'), { w: W.w, h: W.h });
    W.map = m; W.mapDirty = false;
    m.onChange = () => { W.mapDirty = true; refreshToolbar(); };
    m.onMeta = () => { W.metaDirty = true; };
    m.onTool = () => refreshToolbar();
    m.onViewMode = () => { m.panelHide(); refreshToolbar(); };
    m.onStatus = t => { $('weMapStatus').textContent = t; };
    $('weInfo').hidden = true;
    WorldPanel.attach(m, $('weInfo'), true);
    WorldList.attach(m, $('weMap').parentNode);
    buildToolbar(m);
    $('weMapStatus').textContent = '';
    if(W.mapPath){
      $('weMapStatus').textContent = 'Загружаю карту...';
      try{
        const resp = await fetch(mapUrl(W.mapPath));
        if(!resp.ok) throw new Error('файл карты не найден (' + resp.status + ')');
        const buf = await resp.arrayBuffer();
        if(W.map !== m) return;
        await m.loadBytes(buf);
        m.setMeta(W.meta);
        W.metaDirty = false;
        m.listRefresh();
        $('weMapStatus').textContent = '';
      } catch(e){
        if(W.map === m) $('weMapStatus').textContent = 'Не удалось загрузить карту: ' + e.message;
      }
    }
    renderButtons();
    refreshToolbar();
  }

  // ---------- панель инструментов ----------
  const TOOLS = [
    ['pan', '✋', 'Двигать', 'Перемещение карты'],
    ['info', 'ℹ️', 'Инфо', 'Нажмите на страну или регион, чтобы открыть и заполнить инфоблок'],
    ['land', '🟫', 'Суша', 'Нарисовать сушу'],
    ['water', '🌊', 'Вода', 'Нарисовать воду (по залитым странам воду рисовать нельзя)'],
    ['border1', '🔲', 'Граница страны', 'Толстая граница между странами; рисуется только по суше'],
    ['border2', '〰️', 'Граница региона', 'Тонкая граница внутри страны'],
    ['eraseBorder', '🧽', 'Ластик границ', 'Стереть границы'],
    ['bucket', '🪣', 'Ведро', 'В режиме «Страны» заливает страну, в режиме «Регионы» — регион. Границы должны быть замкнуты']
  ];
  const SWATCHES = ['#e63946', '#f4a261', '#e9c46a', '#2a9d8f', '#8ab17d', '#457b9d', '#9b5de5', '#f15bb5', '#b5838d', '#6d6875', '#8d99ae', '#ffffff'];
  let tb = {};
  function buildToolbar(m){
    const box = $('weToolbar');
    box.innerHTML = '';
    tb = { m, tools: {} };
    const bar = document.createElement('div'); bar.className = 'wm-bar';
    const row1 = document.createElement('div'); row1.className = 'wm-tools';
    TOOLS.forEach(t => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'wm-tool'; b.title = t[3]; b.dataset.tool = t[0];
      b.innerHTML = '<span>' + t[1] + '</span><small>' + t[2] + '</small>';
      b.onclick = () => {
        m.tool = t[0]; m.octx.clearRect(0, 0, m.w, m.h); m.pick = null;
        if(t[0] === 'border2') m.setViewMode('regions');
        refreshToolbar();
      };
      row1.appendChild(b); tb.tools[t[0]] = b;
    });
    bar.appendChild(row1);
    const ctl = document.createElement('div'); ctl.className = 'wm-ctrls';
    ctl.innerHTML =
      '<div class="wm-crow">' +
        '<div class="wm-ctl">Вид <button type="button" class="wm-vbtn" id="wmVC">Страны</button><button type="button" class="wm-vbtn" id="wmVR">Регионы</button></div>' +
        '<label class="wm-ctl">Форма <select id="wmShape"><option value="free">Свободно</option><option value="line">Линия</option>' +
          '<option value="rect">Прямоугольник</option><option value="ellipse">Эллипс</option></select></label>' +
        '<label class="wm-ctl" id="wmColorBox"><span id="wmColorLbl">Цвет страны</span> <input type="color" id="wmColor" value="#e63946"></label>' +
      '</div>' +
      '<div class="wm-crow">' +
        '<label class="wm-ctl" id="wmSizeBox">Кисть <input type="range" id="wmSize" min="1" max="80" value="8"><b id="wmSizeVal">8</b></label>' +
        '<span class="wm-sep"></span>' +
        '<button type="button" class="btn btn-secondary wm-btn" id="wmUndo" title="Назад (Ctrl+Z)">↶</button>' +
        '<button type="button" class="btn btn-secondary wm-btn" id="wmRedo" title="Вперёд (Ctrl+X)">↷</button>' +
        '<button type="button" class="btn btn-secondary wm-btn" id="wmZoomOut" title="Уменьшить">−</button>' +
        '<span class="wm-zoom" id="wmZoom">100%</span>' +
        '<button type="button" class="btn btn-secondary wm-btn" id="wmZoomIn" title="Увеличить">+</button>' +
        '<button type="button" class="btn btn-secondary wm-btn" id="wmFit" title="Вписать карту в окно">⤢</button>' +
        '<button type="button" class="btn btn-secondary wm-btn" id="wmFull" title="На весь экран (Esc — выйти)">⛶</button>' +
        '<button type="button" class="btn btn-secondary wm-btn" id="wmTpl" title="Готовые карты и загрузка своей картинки">🗺 Шаблоны</button>' +
      '</div>';
    bar.appendChild(ctl);
    box.appendChild(bar);
    $('wmVC').onclick = () => m.setViewMode('countries');
    $('wmVR').onclick = () => m.setViewMode('regions');
    $('wmShape').onchange = () => { m.shape = $('wmShape').value; };
    $('wmSize').oninput = () => { m.size = +$('wmSize').value; $('wmSizeVal').textContent = m.size; };
    $('wmColor').oninput = () => { m.color = $('wmColor').value; };
    $('wmUndo').onclick = () => m.undo();
    $('wmRedo').onclick = () => m.redo();
    $('wmZoomIn').onclick = () => m.zoomBy(1.4);
    $('wmZoomOut').onclick = () => m.zoomBy(1 / 1.4);
    $('wmFit').onclick = () => m.fit();
    $('wmFull').onclick = () => toggleFs(document.querySelector('#worldEditPage .w-mapbox'));
    $('wmTpl').onclick = () => openTemplates(m);
    m.onZoom = z => { const el = $('wmZoom'); if(el) el.textContent = Math.round(z * 100) + '%'; };
    m.onZoom(m.scale);
  }
  // полноэкранный режим: карта на весь экран, панель инструментов снизу
  function toggleFs(box, force){
    if(!box) return;
    const on = force != null ? force : !box.classList.contains('wm-fs');
    box.classList.toggle('wm-fs', on);
    document.body.classList.toggle('wm-fs-body', on);
    const m = box.id === 'wvBox' ? viewMap : (W && W.map);
    if(m) setTimeout(() => m.fit(), 60);
  }
  document.addEventListener('keydown', e => {
    if(e.key !== 'Escape') return;
    const f = document.querySelector('.wm-fs');
    if(f && !(W && W.map && W.map.pick)) toggleFs(f, false);
  });
  async function downloadPng(m, title){
    const blob = await m.toPNG();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = ((title) || 'мир').replace(/[\\/:*?"<>|]+/g, '_') + '.png';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  // ---------- шаблоны и загрузка своей картинки ----------
  const LAND_RGB = [0xd8, 0xc9, 0x8f], WATER_RGB = [0x3f, 0x7f, 0xc1];
  const TEMPLATES = [
    { name: 'Карта мира', hint: 'Реальный мир, лучше на размере «Большая» (3000 × 1800)', file: 'templates/world.png', thumb: 'templates/world-thumb.png', ratio: 3000 / 1800 }
  ];
  function modal(html){
    const bg = document.createElement('div'); bg.className = 'wm-modal-bg';
    bg.innerHTML = '<div class="wm-modal">' + html + '</div>';
    bg.onclick = e => { if(e.target === bg) bg.remove(); };
    document.body.appendChild(bg);
    return bg;
  }
  function openTemplates(m){
    const bg = modal('<h3>Шаблоны карт</h3><div class="wm-tpls" id="wmTplList"></div><p class="wm-tpl-note">Рисунок на карте будет заменён. Это можно отменить кнопкой «Назад».</p><div class="w-btns"><button type="button" class="btn btn-secondary" id="wmTplClose">Закрыть</button></div>');
    const list = bg.querySelector('#wmTplList');
    TEMPLATES.forEach(t => {
      const c = document.createElement('div'); c.className = 'wm-tpl';
      c.innerHTML = '<img src="' + t.thumb + '" alt=""><b>' + t.name + '</b><small>' + t.hint + '</small>';
      c.onclick = () => applyImage(m, t.file, t.ratio, bg);
      list.appendChild(c);
    });
    const own = document.createElement('div'); own.className = 'wm-tpl wm-tpl-own';
    own.innerHTML = '<span>＋</span><b>Добавить свою</b><small>Своя картинка суши и воды</small>';
    own.onclick = () => openOwn(m, bg);
    list.appendChild(own);
    bg.querySelector('#wmTplClose').onclick = () => bg.remove();
  }
  function openOwn(m, parent){
    const hex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
    const bg = modal('<h3>Своя картинка</h3>' +
      '<p>Картинка должна быть раскрашена <b>строго в два цвета</b>, иначе карта может получиться кривой:</p>' +
      '<div class="wm-cols"><div><i style="background:' + hex(LAND_RGB) + '"></i><b>Суша</b> <code>' + hex(LAND_RGB) + '</code></div>' +
      '<div><i style="background:' + hex(WATER_RGB) + '"></i><b>Вода</b> <code>' + hex(WATER_RGB) + '</code></div></div>' +
      '<p class="wm-tpl-note">Без градиентов, подписей и линий границ. Страны потом рисуются на карте самим инструментом. Картинка растянется на всю карту, поэтому лучше брать то же соотношение сторон, что у выбранного размера карты. Рисунок на карте будет заменён (можно отменить кнопкой «Назад»).</p>' +
      '<div class="w-btns"><label class="btn btn-create" style="text-align:center;cursor:pointer">Выбрать картинку<input type="file" accept="image/*" style="display:none" id="wmOwnFile"></label><button type="button" class="btn btn-secondary" id="wmOwnCancel">Отмена</button></div>' +
      '<div class="w-msg" id="wmOwnMsg"></div>');
    bg.querySelector('#wmOwnCancel').onclick = () => bg.remove();
    bg.querySelector('#wmOwnFile').onchange = ev => {
      const f = ev.target.files[0]; if(!f) return;
      applyImage(m, URL.createObjectURL(f), 0, bg, parent);
    };
  }
  async function applyImage(m, src, ratio, bg, parent){
    const say = t => { const e = bg.querySelector('#wmOwnMsg'); if(e) e.textContent = t; else m._status(t); };
    say('Загружаю картинку...');
    try{
      const img = new Image();
      await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error('Не удалось открыть картинку')); img.src = src; });
      const r = img.naturalWidth / img.naturalHeight, mr = m.w / m.h;
      if(Math.abs(r / mr - 1) > 0.06 && !confirm('Пропорции картинки (' + r.toFixed(2) + ') отличаются от пропорций карты (' + mr.toFixed(2) + '). Картинка будет растянута. Продолжить?')){ say(''); return; }
      const cv = document.createElement('canvas'); cv.width = m.w; cv.height = m.h;
      const cx = cv.getContext('2d', { willReadFrequently: true });
      cx.imageSmoothingEnabled = true; cx.drawImage(img, 0, 0, m.w, m.h);
      const d = cx.getImageData(0, 0, m.w, m.h).data;
      const mask = new Uint8Array(m.N);
      const [lr, lg, lb] = LAND_RGB, [wr, wg, wb] = WATER_RGB;
      let land = 0;
      for(let i = 0, p = 0; i < m.N; i++, p += 4){
        const dl = (d[p] - lr) ** 2 + (d[p + 1] - lg) ** 2 + (d[p + 2] - lb) ** 2;
        const dw = (d[p] - wr) ** 2 + (d[p + 1] - wg) ** 2 + (d[p + 2] - wb) ** 2;
        if(dl < dw){ mask[i] = 1; land++; }
      }
      if(src.startsWith('blob:')) URL.revokeObjectURL(src);
      bg.remove(); if(parent) parent.remove();
      m.importTerrain(mask);
      m.fit();
      m._status('Картинка загружена: суши ' + Math.round(land / m.N * 100) + '%. Теперь рисуйте страны и границы.');
    } catch(e){ say('Ошибка: ' + (e.message || e)); }
  }

  function refreshToolbar(){
    const m = tb.m; if(!m || !$('wmUndo')) return;
    Object.keys(tb.tools).forEach(k => tb.tools[k].classList.toggle('on', m.tool === k));
    $('wmUndo').disabled = !m.undoStack.length;
    $('wmRedo').disabled = !m.redoStack.length;
    const brush = m.tool === 'land' || m.tool === 'water' || m.tool === 'eraseBorder';
    $('wmSizeBox').style.opacity = brush ? 1 : .4;
    $('wmColorBox').style.opacity = m.tool === 'bucket' ? 1 : .4;
    $('wmShape').disabled = m.tool === 'pan' || m.tool === 'bucket' || m.tool === 'info';
    $('wmVC').classList.toggle('on', m.viewMode === 'countries');
    $('wmVR').classList.toggle('on', m.viewMode === 'regions');
    $('wmColorLbl').textContent = m.viewMode === 'regions' ? 'Цвет региона' : 'Цвет страны';
    m.view.classList.toggle('wm-handtool', m.tool === 'pan');
    m.view.classList.toggle('wm-infotool', m.tool === 'info');
  }

  async function saveWorld(publish){
    const title = $('weTitle').value.trim();
    if(!title){ setMsg('Введите название мира', 'err'); return; }
    setMsg('Сохраняю...');
    let newPath = null;
    try{
      let preview = W.preview;
      if(pendingPreview){ preview = await uploadImage(pendingPreview); pendingPreview = null; $('weAva').value = ''; }
      const desc = $('weDesc').value.trim();
      const now = () => new Date().toISOString();
      // 1. строка мира
      if(!W.saved){
        const sz = SIZES.find(s => s.key === W.size);
        const ins = await sb.from('worlds').insert({ author_id: currentUser.id, title, description: desc, preview,
          width: sz.w, height: sz.h, published: false, updated_at: now() }).select('id, updated_at').single();
        if(ins.error) throw ins.error;
        W.id = ins.data.id; W.updated_at = ins.data.updated_at; W.saved = true; wEditKey = W.id;
        history.replaceState(null, '', '#/world/edit/' + W.id); lastEditorHash = location.hash;
      }
      // 2. файл карты
      const row = { title, description: desc, preview, published: publish ? true : W.published, updated_at: now() };
      const needMap = !!(W.map && (W.mapDirty || !W.mapPath));
      if(needMap){
        const blob = await W.map.serialize();
        newPath = W.id + '/' + Date.now() + '.bin';
        const up = await sb.storage.from('worlds').upload(newPath, blob, { contentType: 'application/octet-stream' });
        if(up.error){ newPath = null; throw new Error('карта не загрузилась: ' + up.error.message + ' — выполните stage5.sql в Supabase'); }
        row.map_path = newPath;
      }
      if(W.map && (needMap || W.metaDirty)){
        const meta = W.map.getMeta();
        row.data = { v: 2, countries: meta.countries, regions: meta.regions, nextId: meta.nextId, nextReg: meta.nextReg };
      }
      // 3. обновление с защитой от чужих правок
      const upd = await sb.from('worlds').update(row).eq('id', W.id).eq('updated_at', W.updated_at).select('updated_at');
      if(upd.error) throw upd.error;
      if(!upd.data || !upd.data.length){
        if(newPath) await sb.storage.from('worlds').remove([newPath]);
        setMsg('Мир уже изменили в другом месте (например, соавтор). Ваши правки не сохранены — скопируйте важное и обновите страницу.', 'err');
        return;
      }
      W.updated_at = upd.data[0].updated_at;
      const old = W.mapPath;
      if(newPath){ W.mapPath = newPath; W.mapDirty = false; if(W.map) W.map.dirty = false; if(old) sb.storage.from('worlds').remove([old]); }
      W.metaDirty = false;
      W.title = title; W.description = desc; W.preview = preview; W.published = row.published;
      renderSizes(); renderButtons();
      setMsg(publish ? 'Опубликовано! Мир виден на главной.' : 'Сохранено.', 'ok');
    } catch(e){
      const m = String(e.message || e);
      setMsg('Не получилось сохранить: ' + m + (/relation|does not exist|schema cache/i.test(m) ? ' — выполните stage4.sql в Supabase' : ''), 'err');
    }
  }
  async function unpublish(){
    const r = await sb.from('worlds').update({ published: false, updated_at: new Date().toISOString() }).eq('id', W.id).select('updated_at');
    if(r.error){ setMsg('Ошибка: ' + r.error.message, 'err'); return; }
    if(r.data && r.data[0]) W.updated_at = r.data[0].updated_at;
    W.published = false; renderButtons(); setMsg('Мир снят с публикации и стал черновиком.', 'ok');
  }
  async function deleteWorld(){
    if(!confirm('Удалить мир «' + W.title + '» навсегда?')) return;
    const { error } = await sb.from('worlds').delete().eq('id', W.id);
    if(error){ setMsg('Ошибка: ' + error.message, 'err'); return; }
    if(W.mapPath) sb.storage.from('worlds').remove([W.mapPath]);
    if(W.map) W.map.destroy();
    wEditKey = null; W = null; location.hash = '#/create/world';
  }

  // ---------- просмотр ----------
  async function openWorldView(id){
    ensurePages();
    showPage('worldViewPage');
    const r = await sb.from('worlds').select('id, title, description, preview, published, author_id, width, height, map_path, data').eq('id', id).single();
    const w = r.data;
    if(w) await addAuthors([w]);
    if(!w){ goHome(); return; }
    destroyView();
    $('wvCover').src = (w.preview && w.preview.startsWith('http')) ? w.preview : DEFAULT_AVA + encodeURIComponent(w.title);
    $('wvTitle').textContent = w.title;
    $('wvDesc').textContent = w.description || '';
    const an = w.profiles ? w.profiles.login : 'Неизвестный';
    const a = $('wvAuthor'); a.textContent = 'от ' + an; a.onclick = () => location.hash = '#/user/' + w.author_id;
    const eb = $('wvEdit');
    eb.style.display = (currentUser && currentUser.id === w.author_id) ? 'inline-block' : 'none';
    if(currentUser && currentUser.id !== w.author_id){
      sb.from('world_collaborators').select('user_id').eq('world_id', w.id).eq('user_id', currentUser.id).then(rc => {
        if(rc.data && rc.data.length && $('wvEdit')) eb.style.display = 'inline-block';
      });
    }
    WorldSocial.mountView($('wvSocial'), w.id, w.author_id);
    eb.onclick = () => location.hash = '#/world/edit/' + w.id;
    // карта (только просмотр)
    const st = $('wvStatus'); st.textContent = '';
    if(!w.width || !w.height) return;
    const m = new WorldMap($('wvMap'), { w: w.width, h: w.height, readonly: true });
    viewMap = m;
    $('wvInfo').hidden = true;
    WorldPanel.attach(m, $('wvInfo'), false);
    WorldList.attach(m, $('wvMap').parentNode);
    m.onViewMode = () => { m.panelHide(); document.querySelectorAll('.wm-vm').forEach(b => b.classList.toggle('on', b.dataset.m === m.viewMode)); };
    m.onStatus = t => { st.textContent = t; };
    document.querySelectorAll('.wm-vm').forEach(b => { b.classList.toggle('on', b.dataset.m === 'countries'); b.onclick = () => m.setViewMode(b.dataset.m); });
    $('wvPng').onclick = () => downloadPng(m, w.title);
    $('wvFull').onclick = () => toggleFs($('wvBox'));
    if(!w.map_path){ st.textContent = 'Автор ещё не нарисовал карту.'; return; }
    st.textContent = 'Загружаю карту...';
    try{
      const resp = await fetch(mapUrl(w.map_path));
      if(!resp.ok) throw new Error('файл карты не найден (' + resp.status + ')');
      const buf = await resp.arrayBuffer();
      if(viewMap !== m) return;
      await m.loadBytes(buf); m.setMeta(w.data); m.listRefresh();
      st.textContent = '';
    } catch(e){ if(viewMap === m) st.textContent = 'Не удалось загрузить карту: ' + e.message; }
  }
  function destroyView(){ if(viewMap){ viewMap.destroy(); viewMap = null; } }

  // авторы отдельным запросом (вложенный select неоднозначен, когда у миров несколько связей с profiles)
  async function addAuthors(rows){
    const ids = [...new Set(rows.map(w => w.author_id))];
    if(!ids.length) return;
    const pr = await sb.from('profiles').select('id, login').in('id', ids);
    const m = {}; (pr.data || []).forEach(p => m[p.id] = p);
    rows.forEach(w => { w.profiles = m[w.author_id] || null; });
  }
  function worldCard(w, badge){
    const card = document.createElement('div');
    card.className = 'card world-card';
    const icon = (w.preview && w.preview.startsWith('http')) ? '<img src="' + escapeHtml(w.preview) + '">' : '<span>🗺</span>';
    const author = w.profiles ? w.profiles.login : 'Неизвестный';
    card.innerHTML = '<span class="world-badge">' + (badge || 'Мир') + '</span>' +
      '<div class="test-icon">' + icon + '</div>' +
      '<h3>' + escapeHtml(w.title) + '</h3>' +
      (w.description ? '<div class="desc">' + escapeHtml(w.description) + '</div>' : '') +
      '<div class="author">от ' + escapeHtml(author) + '</div>';
    card.onclick = () => location.hash = '#/world/' + w.id;
    card.querySelector('.author').onclick = e => { e.stopPropagation(); location.hash = '#/user/' + w.author_id; };
    return card;
  }
  // миры в профиле
  window.worldProfile = async function(userId, isMe){
    const grid = document.getElementById('profWorldGrid');
    if(!grid) return;
    grid.innerHTML = '<p style="color:rgba(255,255,255,.8)">Загрузка...</p>';
    let q = sb.from('worlds').select('id, title, description, preview, author_id, published').eq('author_id', userId).order('updated_at', { ascending: false });
    if(!isMe) q = q.eq('published', true);
    const { data, error } = await q;
    grid.innerHTML = '';
    if(error){ grid.innerHTML = '<p style="color:#ffd0d0">Не удалось загрузить миры: ' + escapeHtml(error.message) + '</p>'; return; }
    if(!data || !data.length){ grid.innerHTML = '<p style="color:rgba(255,255,255,.8)">Пока нет миров.</p>'; return; }
    await addAuthors(data);
    data.forEach(w => grid.appendChild(worldCard(w, w.published ? 'Мир' : 'Черновик')));
  };

  // ---------- блок «Миры» на главной ----------
  window.worldHome = async function(){
    const sec = document.getElementById('worldsSection');
    const grid = document.getElementById('worldGrid');
    if(!sec || !grid) return;
    const { data, error } = await sb.from('worlds')
      .select('id, title, description, preview, author_id')
      .eq('published', true).order('updated_at', { ascending: false });
    if(data) await addAuthors(data);
    grid.innerHTML = '';
    if(error || !data || !data.length){
      sec.style.display = 'block';
      grid.innerHTML = error ? '<p style="color:#ffd0d0">Не удалось загрузить миры: ' + escapeHtml(error.message) + '</p>' : '<p style="color:rgba(255,255,255,.8)">Пока нет миров. Создайте первый!</p>';
      return;
    }
    sec.style.display = 'block';
    data.forEach(w => grid.appendChild(worldCard(w)));
  };

  // ---------- маршруты ----------
  window.addEventListener('beforeunload', e => {
    if(W && W.map && (W.mapDirty || W.metaDirty)){ e.preventDefault(); e.returnValue = ''; }
  });
  window.worldDebug = () => W;
  window.worldRoute = function(h){
    const inEditor = h === '#/world/new' || h.startsWith('#/world/edit/');
    if(!inEditor && W){
      if(W.map && (W.mapDirty || W.metaDirty) && !confirm('Есть несохранённые изменения. Уйти без сохранения?')){
        history.replaceState(null, '', lastEditorHash); return true;
      }
      if(W.map) W.map.destroy();
      W = null; wEditKey = null;
    }
    if(!(h.startsWith('#/world/') && !inEditor)) destroyView();
    if(!h.startsWith('#/world') && !h.startsWith('#/create')){ wEditKey = null; return false; }
    if(h === '#/create' || h === '#/create/world' || h.startsWith('#/world')){
      if(h !== '#/world/new' && !h.startsWith('#/world/edit/')) wEditKey = null;
    }
    if(h === '#/create'){
      if(!currentUser){ openAuth('Сначала войдите, чтобы создавать!'); goHome(); return true; }
      openCreateTop(); return true;
    }
    if(h === '#/create/world'){
      if(!currentUser){ openAuth('Сначала войдите, чтобы создавать миры!'); goHome(); return true; }
      openWorldsList(); return true;
    }
    if(h === '#/world/new'){ openWorldEditor(null); return true; }
    if(h.startsWith('#/world/edit/')){ openWorldEditor(h.slice(13)); return true; }
    if(h.startsWith('#/world/')){ openWorldView(h.slice(8)); return true; }
    return false;
  };
})();
