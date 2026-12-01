/* ===== Миры: лайки, комментарии, соавторы =====
   WorldSocial.mountView(box, worldId, authorId)  — лайки + комментарии под картой
   WorldSocial.mountCollab(box, worldId)          — управление соавторами (только автор) */
(function(){
  const el = (tag, cls, text) => { const e = document.createElement(tag); if(cls) e.className = cls; if(text != null) e.textContent = text; return e; };
  const ava = (url, name) => (url && /^https?:/i.test(url)) ? url : DEFAULT_AVA + encodeURIComponent(name || 'U');
  const dt = d => d ? new Date(d).toLocaleDateString('ru-RU') : '';
  let token = 0;

  // ---------------- лайки ----------------
  async function mountLikes(bar, worldId, tk){
    const up = el('button', 'like-btn'), down = el('button', 'like-btn');
    up.type = down.type = 'button';
    bar.appendChild(up); bar.appendChild(down);
    let mine = 0;
    async function load(){
      const { data } = await sb.from('world_likes').select('user_id, value').eq('world_id', worldId);
      if(tk !== token) return;
      let l = 0, d = 0; mine = 0;
      (data || []).forEach(r => { if(r.value === 1) l++; else d++; if(currentUser && r.user_id === currentUser.id) mine = r.value; });
      up.textContent = '👍 ' + l; down.textContent = '👎 ' + d;
      up.className = 'like-btn' + (mine === 1 ? ' active-like' : '');
      down.className = 'like-btn' + (mine === -1 ? ' active-dislike' : '');
    }
    async function set(v){
      if(!currentUser){ openAuth('Войдите, чтобы оценивать миры'); return; }
      if(mine === v) v = 0;
      await sb.from('world_likes').delete().eq('world_id', worldId).eq('user_id', currentUser.id);
      if(v !== 0){
        const { error } = await sb.from('world_likes').insert({ world_id: worldId, user_id: currentUser.id, value: v });
        if(error) alert('Не получилось: ' + error.message + '. Выполнен ли stage6.sql?');
      }
      load();
    }
    up.onclick = () => set(1); down.onclick = () => set(-1);
    load();
  }

  // ---------------- комментарии ----------------
  async function mountComments(box, worldId, authorId, tk){
    const list = el('div'), form = el('div', 'comment-form');
    const ta = el('textarea'); ta.maxLength = 500; ta.placeholder = 'Напишите комментарий...';
    const send = el('button', 'btn btn-create', 'Отправить'); send.type = 'button'; send.style.cssText = 'width:auto;padding:10px 24px';
    form.appendChild(ta); form.appendChild(send);
    box.appendChild(form); box.appendChild(list);
    let votes = {};

    async function load(){
      let { data, error } = await sb.from('world_comments')
        .select('id, text, parent_id, created_at, user_id, profiles(login, avatar)')
        .eq('world_id', worldId).order('created_at', { ascending: false }).limit(200);
      if(error){
        const r2 = await sb.from('world_comments').select('id, text, parent_id, created_at, user_id')
          .eq('world_id', worldId).order('created_at', { ascending: false }).limit(200);
        if(r2.error){ if(tk === token) list.innerHTML = '<p style="color:#ffd0d0">Не удалось загрузить комментарии: ' + r2.error.message.replace(/</g, '&lt;') + ' (выполнен ли stage6.sql?)</p>'; return; }
        data = r2.data || [];
        const uids = [...new Set(data.map(c => c.user_id))];
        if(uids.length){
          const pr = await sb.from('profiles').select('id, login, avatar').in('id', uids);
          const map = {}; (pr.data || []).forEach(p => map[p.id] = p);
          data.forEach(c => { c.profiles = map[c.user_id] || null; });
        }
      }
      if(tk !== token) return;
      list.innerHTML = '';
      if(!data.length){ list.appendChild(el('p', null, 'Пока нет комментариев.')); list.lastChild.style.cssText = 'color:rgba(255,255,255,.8);font-size:14px'; return; }
      votes = {};
      const lr = await sb.from('world_comment_likes').select('comment_id, user_id, value').in('comment_id', data.map(c => c.id));
      (lr.data || []).forEach(r => {
        const o = votes[r.comment_id] || (votes[r.comment_id] = { up: 0, down: 0, mine: 0 });
        if(r.value === 1) o.up++; else o.down++;
        if(currentUser && r.user_id === currentUser.id) o.mine = r.value;
      });
      const kids = data.filter(c => c.parent_id);
      data.filter(c => !c.parent_id).forEach(c => list.appendChild(item(c, kids)));
    }

    async function vote(cid, v, mine){
      if(!currentUser){ openAuth('Войдите, чтобы оценивать комментарии'); return; }
      await sb.from('world_comment_likes').delete().eq('comment_id', cid).eq('user_id', currentUser.id);
      if(mine !== v) await sb.from('world_comment_likes').insert({ comment_id: cid, user_id: currentUser.id, value: v });
      load();
    }

    function item(c, all){
      const div = el('div', 'comment');
      const lk = votes[c.id] || { up: 0, down: 0, mine: 0 };
      const name = c.profiles ? c.profiles.login : '???';
      const canDel = currentUser && (c.user_id === currentUser.id || currentUser.id === authorId);
      const head = el('div', 'c-head');
      const im = el('img'); im.src = ava(c.profiles && c.profiles.avatar, name);
      head.appendChild(im); head.appendChild(el('b', null, name)); head.appendChild(el('span', null, dt(c.created_at)));
      if(canDel){
        const d = el('button', 'icon-btn c-del', '🗑'); d.type = 'button';
        d.onclick = async () => { if(!confirm('Удалить комментарий?')) return; await sb.from('world_comments').delete().eq('id', c.id); load(); };
        head.appendChild(d);
      }
      div.appendChild(head);
      div.appendChild(el('p', null, c.text));
      const act = el('div', 'c-actions');
      const bl = el('button', 'c-act c-like' + (lk.mine === 1 ? ' liked' : ''), '👍 ' + lk.up);
      const bd = el('button', 'c-act c-dislike' + (lk.mine === -1 ? ' disliked' : ''), '👎 ' + lk.down);
      const br = el('button', 'c-act c-reply', 'Ответить');
      [bl, bd, br].forEach(b => { b.type = 'button'; act.appendChild(b); });
      div.appendChild(act);
      bl.onclick = () => vote(c.id, 1, lk.mine); bd.onclick = () => vote(c.id, -1, lk.mine);
      const rb = el('div', 'reply-box');
      const rt = el('textarea'); rt.maxLength = 500; rt.placeholder = 'Ваш ответ...';
      const rs = el('button', 'btn btn-create', 'Отправить'); rs.type = 'button'; rs.style.cssText = 'width:auto;padding:8px 18px;font-size:14px;margin-top:6px';
      rb.appendChild(rt); rb.appendChild(rs); div.appendChild(rb);
      br.onclick = () => {
        if(!currentUser){ openAuth('Войдите, чтобы отвечать'); return; }
        rb.style.display = rb.style.display === 'block' ? 'none' : 'block';
      };
      rs.onclick = async () => {
        const text = rt.value.trim(); if(!text) return;
        const { error } = await sb.from('world_comments').insert({ world_id: worldId, user_id: currentUser.id, text, parent_id: c.id });
        if(error){ alert('Ответ не отправился: ' + error.message); return; }
        load();
      };
      const kb = el('div', 'c-children'); div.appendChild(kb);
      all.filter(k => k.parent_id === c.id).forEach(k => kb.appendChild(item(k, all)));
      return div;
    }

    send.onclick = async () => {
      if(!currentUser){ openAuth('Войдите, чтобы оставлять комментарии'); return; }
      const text = ta.value.trim(); if(!text) return;
      const { error } = await sb.from('world_comments').insert({ world_id: worldId, user_id: currentUser.id, text });
      if(error){ alert('Комментарий не отправился: ' + error.message + '. Выполнен ли stage6.sql?'); return; }
      ta.value = ''; load();
    };
    load();
  }

  function mountView(box, worldId, authorId){
    const tk = ++token;
    box.innerHTML = '';
    const bar = el('div'); bar.style.cssText = 'display:flex;gap:12px;margin:18px 0';
    const cb = el('div', 'comments-box');
    cb.appendChild(el('h3', null, '💬 Комментарии'));
    box.appendChild(bar); box.appendChild(cb);
    mountLikes(bar, worldId, tk);
    mountComments(cb, worldId, authorId, tk);
  }

  // ---------------- соавторы ----------------
  function mountCollab(box, worldId){
    box.innerHTML = '';
    box.appendChild(el('h3', null, '👥 Соавторы'));
    const hint = el('div', 'hint-small', 'Соавторы могут редактировать и публиковать мир, но не могут удалить его или менять список соавторов.');
    hint.style.marginBottom = '10px';
    box.appendChild(hint);
    const list = el('div', 'wcl-list');
    const row = el('div', 'wcl-add');
    const inp = el('input'); inp.type = 'text'; inp.placeholder = 'Ник пользователя'; inp.maxLength = 40; inp.autocomplete = 'off';
    const dd = el('div', 'wcl-dd'); dd.hidden = true;
    const wrap = el('div', 'wcl-wrap'); wrap.appendChild(inp); wrap.appendChild(dd);
    row.appendChild(wrap);
    const msg = el('div', 'w-msg');
    box.appendChild(list); box.appendChild(row); box.appendChild(msg);
    const say = (t, ok) => { msg.textContent = t || ''; msg.className = 'w-msg ' + (ok ? 'ok' : (t ? 'err' : '')); };

    async function load(){
      const { data, error } = await sb.from('world_collaborators').select('user_id, profiles(id, login, avatar)').eq('world_id', worldId);
      let rows = data || [];
      if(error){
        const r2 = await sb.from('world_collaborators').select('user_id').eq('world_id', worldId);
        rows = r2.data || [];
        const ids = rows.map(r => r.user_id);
        if(ids.length){
          const pr = await sb.from('profiles').select('id, login, avatar').in('id', ids);
          const m = {}; (pr.data || []).forEach(p => m[p.id] = p);
          rows.forEach(r => r.profiles = m[r.user_id] || null);
        }
      }
      list.innerHTML = '';
      if(!rows.length){ const p = el('div', 'hint-small', 'Пока никого.'); list.appendChild(p); }
      rows.forEach(r => {
        const name = r.profiles ? r.profiles.login : '???';
        const it = el('div', 'wcl-item');
        const im = el('img'); im.src = ava(r.profiles && r.profiles.avatar, name);
        it.appendChild(im); it.appendChild(el('b', null, name));
        const x = el('button', 'btn btn-secondary wp-small', 'Убрать'); x.type = 'button';
        x.onclick = async () => {
          if(!confirm('Убрать соавтора «' + name + '»?')) return;
          const { error: e } = await sb.from('world_collaborators').delete().eq('world_id', worldId).eq('user_id', r.user_id);
          if(e){ say('Ошибка: ' + e.message); return; }
          say('Соавтор убран.', true); load();
        };
        it.appendChild(x); list.appendChild(it);
      });
    }

    let timer = null, seq = 0;
    inp.oninput = () => {
      clearTimeout(timer);
      const q = inp.value.trim().replace(/[%,()]/g, '');
      if(q.length < 1){ dd.hidden = true; return; }
      timer = setTimeout(async () => {
        const my = ++seq;
        const { data } = await sb.from('profiles').select('id, login, avatar').ilike('login', q + '%').limit(6);
        if(my !== seq) return;
        dd.innerHTML = '';
        const found = (data || []).filter(p => !currentUser || p.id !== currentUser.id);
        if(!found.length){ dd.hidden = true; return; }
        found.forEach(p => {
          const o = el('div', 'wcl-opt');
          const im = el('img'); im.src = ava(p.avatar, p.login);
          o.appendChild(im); o.appendChild(el('span', null, p.login));
          o.onmousedown = ev => { ev.preventDefault(); dd.hidden = true; inp.value = ''; ask(p); };
          dd.appendChild(o);
        });
        dd.hidden = false;
      }, 220);
    };
    inp.onblur = () => setTimeout(() => { dd.hidden = true; }, 150);

    async function ask(p){
      if(!confirm('Добавить «' + p.login + '» соавтором этого мира?')) return;
      const { error } = await sb.from('world_collaborators').insert({ world_id: worldId, user_id: p.id });
      if(error){ say(/duplicate|unique/i.test(error.message) ? 'Этот пользователь уже соавтор.' : 'Ошибка: ' + error.message); return; }
      say('Соавтор «' + p.login + '» добавлен.', true); load();
    }
    load();
  }

  window.WorldSocial = { mountView, mountCollab };
})();
