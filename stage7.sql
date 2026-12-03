-- ============================================================
-- Печенеги онлайн — этап 7
--  * удаление своего теста (кнопка в редакторе)
--  * уведомления о комментариях
--  * запрет лайкать/дизлайкать свои комментарии
-- Supabase -> SQL Editor -> New query -> вставить целиком -> Run
-- Можно запускать повторно.
-- ============================================================

-- ---------- удаление теста автором ----------
create or replace function public.delete_test(p_id text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_author uuid;
begin
  select author_id into v_author from public.tests where id::text = p_id;
  if v_author is null then raise exception 'Тест не найден'; end if;
  if v_author <> auth.uid() then raise exception 'Удалить тест может только его автор'; end if;

  begin delete from public.comment_likes where comment_id in (select id from public.test_comments where test_id::text = p_id); exception when undefined_table then null; end;
  begin delete from public.test_comments where test_id::text = p_id; exception when undefined_table then null; end;
  begin delete from public.test_likes where test_id::text = p_id; exception when undefined_table then null; end;
  begin delete from public.user_history where test_id::text = p_id; exception when undefined_table then null; end;
  begin delete from public.test_questions where test_id::text = p_id; exception when undefined_table then null; end;
  begin delete from public.test_results where test_id::text = p_id; exception when undefined_table then null; end;
  delete from public.tests where id::text = p_id;
end $$;
grant execute on function public.delete_test(text) to authenticated;

-- ---------- уведомления ----------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,   -- кому
  text text not null,
  link text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);
alter table public.notifications enable row level security;
drop policy if exists "notif select" on public.notifications;
drop policy if exists "notif update" on public.notifications;
drop policy if exists "notif delete" on public.notifications;
create policy "notif select" on public.notifications for select to authenticated using (user_id = auth.uid());
create policy "notif update" on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "notif delete" on public.notifications for delete to authenticated using (user_id = auth.uid());
-- вставляют только триггеры (security definer), прямой вставки с сайта нет

-- комментарий к тесту: уведомить автора теста (и автора комментария, на который ответили)
create or replace function public.notify_test_comment() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_author uuid; v_title text; v_login text; v_parent uuid;
begin
  select login into v_login from public.profiles where id = new.user_id;
  select author_id, title into v_author, v_title from public.tests where id = new.test_id;
  if v_author is not null and v_author <> new.user_id then
    insert into public.notifications (user_id, text, link)
    values (v_author, coalesce(v_login, 'Кто-то') || ' прокомментировал ваш тест «' || coalesce(v_title, '') || '»', '#/test/' || new.test_id);
  end if;
  if new.parent_id is not null then
    select user_id into v_parent from public.test_comments where id = new.parent_id;
    if v_parent is not null and v_parent <> new.user_id and v_parent is distinct from v_author then
      insert into public.notifications (user_id, text, link)
      values (v_parent, coalesce(v_login, 'Кто-то') || ' ответил на ваш комментарий к тесту «' || coalesce(v_title, '') || '»', '#/test/' || new.test_id);
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_notify_test_comment on public.test_comments;
create trigger trg_notify_test_comment after insert on public.test_comments
for each row execute function public.notify_test_comment();

-- комментарий к миру: уведомить автора мира (и автора комментария, на который ответили)
create or replace function public.notify_world_comment() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_author uuid; v_title text; v_login text; v_parent uuid;
begin
  select login into v_login from public.profiles where id = new.user_id;
  select author_id, title into v_author, v_title from public.worlds where id = new.world_id;
  if v_author is not null and v_author <> new.user_id then
    insert into public.notifications (user_id, text, link)
    values (v_author, coalesce(v_login, 'Кто-то') || ' прокомментировал ваш мир «' || coalesce(v_title, '') || '»', '#/world/' || new.world_id);
  end if;
  if new.parent_id is not null then
    select user_id into v_parent from public.world_comments where id = new.parent_id;
    if v_parent is not null and v_parent <> new.user_id and v_parent is distinct from v_author then
      insert into public.notifications (user_id, text, link)
      values (v_parent, coalesce(v_login, 'Кто-то') || ' ответил на ваш комментарий в мире «' || coalesce(v_title, '') || '»', '#/world/' || new.world_id);
    end if;
  end if;
  return new;
end $$;
do $$ begin
  if to_regclass('public.world_comments') is not null then
    drop trigger if exists trg_notify_world_comment on public.world_comments;
    create trigger trg_notify_world_comment after insert on public.world_comments
    for each row execute function public.notify_world_comment();
  end if;
end $$;

-- ---------- нельзя оценивать собственные комментарии ----------
create or replace function public.block_self_comment_like() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_owner uuid;
begin
  if tg_table_name = 'comment_likes' then
    select user_id into v_owner from public.test_comments where id = new.comment_id;
  else
    select user_id into v_owner from public.world_comments where id = new.comment_id;
  end if;
  if v_owner = new.user_id then raise exception 'Нельзя оценивать свои комментарии'; end if;
  return new;
end $$;
do $$ begin
  if to_regclass('public.comment_likes') is not null then
    drop trigger if exists trg_block_self_like on public.comment_likes;
    create trigger trg_block_self_like before insert on public.comment_likes
    for each row execute function public.block_self_comment_like();
  end if;
  if to_regclass('public.world_comment_likes') is not null then
    drop trigger if exists trg_block_self_like on public.world_comment_likes;
    create trigger trg_block_self_like before insert on public.world_comment_likes
    for each row execute function public.block_self_comment_like();
  end if;
end $$;
