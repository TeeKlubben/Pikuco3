/* ===== Уведомления (колокольчик в шапке) ===== */
(function(){
  let timer = null, items = [], open = false, btnRef = null, panel = null;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  async function load(){
    if(!currentUser){ items = []; paint(); return; }
    const { data, error } = await sb.from('notifications').select('id, text, link, is_read, created_at').order('created_at', { ascending: false }).limit(30);
    if(error) return;
    items = data || [];
    paint();
  }
  function unread(){ return items.filter(n => !n.is_read).length; }
  function paint(){
    if(btnRef){
      const n = unread();
      const b = btnRef.querySelector('.bell-badge');
      b.textContent = n > 9 ? '9+' : n; b.style.display = n ? 'flex' : 'none';
    }
    if(panel && open) fill();
  }
  function fill(){
    panel.innerHTML = '';
    const h = document.createElement('div'); h.className = 'bell-head';
    h.innerHTML = '<b>Уведомления</b>';
    if(items.length){
      const all = document.createElement('button'); all.type = 'button'; all.textContent = 'Прочитать все';
      all.onclick = async () => { await sb.from('notifications').update({ is_read: true }).eq('is_read', false); items.forEach(n => n.is_read = true); paint(); };
      h.appendChild(all);
    }
    panel.appendChild(h);
    if(!items.length){ const p = document.createElement('div'); p.className = 'bell-empty'; p.textContent = 'Пока ничего нового'; panel.appendChild(p); return; }
    items.forEach(n => {
      const d = document.createElement('div'); d.className = 'bell-item' + (n.is_read ? '' : ' new');
      d.innerHTML = '<div>' + esc(n.text) + '</div><small>' + new Date(n.created_at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) + '</small>';
      d.onclick = async () => {
        if(!n.is_read){ n.is_read = true; sb.from('notifications').update({ is_read: true }).eq('id', n.id).then(() => {}); }
        close();
        if(n.link) location.hash = n.link;
        paint();
      };
      panel.appendChild(d);
    });
  }
  function close(){ open = false; if(panel) panel.style.display = 'none'; }

  window.renderBell = function(nav){
    btnRef = null; panel = null;
    if(!currentUser) return;
    const wrap = document.createElement('div'); wrap.className = 'bell-wrap';
    const b = document.createElement('button'); b.type = 'button'; b.className = 'bell-btn'; b.title = 'Уведомления';
    b.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22zm7-6V11a7 7 0 0 0-5-6.7V3a2 2 0 1 0-4 0v1.3A7 7 0 0 0 5 11v5l-2 2v1h18v-1l-2-2z"/></svg><span class="bell-badge" style="display:none">0</span>';
    panel = document.createElement('div'); panel.className = 'bell-panel'; panel.style.display = 'none';
    b.onclick = e => { e.stopPropagation(); open = !open; panel.style.display = open ? 'block' : 'none'; if(open) fill(); };
    wrap.appendChild(b); wrap.appendChild(panel);
    nav.appendChild(wrap);
    btnRef = b;
    paint();
  };
  document.addEventListener('click', e => { if(open && panel && !panel.contains(e.target)) close(); });

  window.startNotifs = function(){
    clearTimeout(timer);
    load();
    const tick = () => { timer = setTimeout(async () => { if(!document.hidden) await load(); tick(); }, 60000); };
    tick();
  };
  document.addEventListener('visibilitychange', () => { if(!document.hidden && currentUser) load(); });
})();
