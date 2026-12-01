-- ============================================================
-- Печенеги онлайн — этап 6 (миры: лайки, комментарии, соавторы)
-- Supabase -> SQL Editor -> New query -> вставить целиком -> Run
-- Можно запускать повторно. Сначала должен быть выполнен stage4.sql.
-- ============================================================

-- ---------- лайки миров ----------
create table if not exists public.world_likes (
  world_id uuid not null references public.worlds(id) on delete cascade,
  user_id  uuid not null references public.profiles(id) on delete cascade,
  value    int  not null check (value in (1, -1)),
  created_at timestamptz not null default now(),
  primary key (world_id, user_id)
);
alter table public.world_likes enable row level security;
drop policy if exists "wlikes select" on public.world_likes;
drop policy if exists "wlikes insert" on public.world_likes;
drop policy if exists "wlikes update" on public.world_likes;
drop policy if exists "wlikes delete" on public.world_likes;
create policy "wlikes select" on public.world_likes for select to anon, authenticated using (true);
create policy "wlikes insert" on public.world_likes for insert to authenticated with check (user_id = auth.uid());
create policy "wlikes update" on public.world_likes for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "wlikes delete" on public.world_likes for delete to authenticated using (user_id = auth.uid());

-- ---------- комментарии миров ----------
create table if not exists public.world_comments (
  id        uuid primary key default gen_random_uuid(),
  world_id  uuid not null references public.worlds(id) on delete cascade,
  user_id   uuid not null references public.profiles(id) on delete cascade,
  parent_id uuid references public.world_comments(id) on delete cascade,
  text      text not null check (char_length(text) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists world_comments_idx on public.world_comments (world_id, created_at desc);
alter table public.world_comments enable row level security;
drop policy if exists "wcom select" on public.world_comments;
drop policy if exists "wcom insert" on public.world_comments;
drop policy if exists "wcom delete" on public.world_comments;
create policy "wcom select" on public.world_comments for select to anon, authenticated using (true);
create policy "wcom insert" on public.world_comments for insert to authenticated with check (user_id = auth.uid());
-- удалить может автор комментария или автор мира
create policy "wcom delete" on public.world_comments for delete to authenticated
  using (user_id = auth.uid() or exists (select 1 from public.worlds w where w.id = world_id and w.author_id = auth.uid()));

create table if not exists public.world_comment_likes (
  comment_id uuid not null references public.world_comments(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  value      int  not null check (value in (1, -1)),
  primary key (comment_id, user_id)
);
alter table public.world_comment_likes enable row level security;
drop policy if exists "wcl select" on public.world_comment_likes;
drop policy if exists "wcl insert" on public.world_comment_likes;
drop policy if exists "wcl delete" on public.world_comment_likes;
create policy "wcl select" on public.world_comment_likes for select to anon, authenticated using (true);
create policy "wcl insert" on public.world_comment_likes for insert to authenticated with check (user_id = auth.uid());
create policy "wcl delete" on public.world_comment_likes for delete to authenticated using (user_id = auth.uid());

-- ---------- соавторы: поиск по нику доступен всем вошедшим (профили и так публичны) ----------
-- соавтор может сам выйти из соавторов
drop policy if exists "wcollab delete" on public.world_collaborators;
create policy "wcollab delete" on public.world_collaborators for delete to authenticated
  using (user_id = auth.uid() or exists (select 1 from public.worlds w where w.id = world_id and w.author_id = auth.uid()));

-- ---------- профиль: оставить одно прохождение на тест ----------
-- убираем старые дубликаты (остаётся самое свежее прохождение каждого теста)
delete from public.user_history h
 using public.user_history h2
 where h.user_id = h2.user_id and h.test_id = h2.test_id
   and (h.created_at < h2.created_at or (h.created_at = h2.created_at and h.id < h2.id));
