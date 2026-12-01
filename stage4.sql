-- ============================================================
-- Печенеги онлайн — этап 4 (миры, шаг А)
-- Supabase -> SQL Editor -> New query -> вставить целиком -> Run
-- Можно запускать повторно.
-- ============================================================

create table if not exists public.worlds (
  id          uuid primary key default gen_random_uuid(),
  author_id   uuid not null references public.profiles(id) on delete cascade,
  title       text not null default '',
  description text not null default '',
  preview     text not null default '',
  width       int  not null default 2000,
  height      int  not null default 1200,
  published   boolean not null default false,
  map_path    text,
  data        jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists worlds_pub_idx on public.worlds (published, updated_at desc);
create index if not exists worlds_author_idx on public.worlds (author_id, updated_at desc);

create table if not exists public.world_collaborators (
  world_id uuid not null references public.worlds(id) on delete cascade,
  user_id  uuid not null references public.profiles(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (world_id, user_id)
);

-- Может ли текущий пользователь редактировать мир (автор или соавтор).
-- security definer — чтобы политики не зацикливались друг на друге.
create or replace function public.is_world_editor(wid uuid)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.worlds w where w.id = wid and w.author_id = auth.uid())
      or exists (select 1 from public.world_collaborators c where c.world_id = wid and c.user_id = auth.uid());
$$;

-- Автора мира менять нельзя (даже соавтору)
create or replace function public.worlds_keep_author()
returns trigger language plpgsql as $$
begin
  if new.author_id <> old.author_id then raise exception 'author_id менять нельзя'; end if;
  return new;
end $$;
drop trigger if exists worlds_keep_author_trg on public.worlds;
create trigger worlds_keep_author_trg before update on public.worlds
  for each row execute function public.worlds_keep_author();

alter table public.worlds enable row level security;
alter table public.world_collaborators enable row level security;

drop policy if exists "worlds select" on public.worlds;
drop policy if exists "worlds insert" on public.worlds;
drop policy if exists "worlds update" on public.worlds;
drop policy if exists "worlds delete" on public.worlds;
create policy "worlds select" on public.worlds for select to anon, authenticated
  using (published or author_id = auth.uid() or public.is_world_editor(id));
create policy "worlds insert" on public.worlds for insert to authenticated
  with check (author_id = auth.uid());
create policy "worlds update" on public.worlds for update to authenticated
  using (public.is_world_editor(id)) with check (public.is_world_editor(id));
create policy "worlds delete" on public.worlds for delete to authenticated
  using (author_id = auth.uid());

drop policy if exists "wcollab select" on public.world_collaborators;
drop policy if exists "wcollab insert" on public.world_collaborators;
drop policy if exists "wcollab delete" on public.world_collaborators;
create policy "wcollab select" on public.world_collaborators for select to authenticated
  using (user_id = auth.uid() or public.is_world_editor(world_id));
create policy "wcollab insert" on public.world_collaborators for insert to authenticated
  with check (exists (select 1 from public.worlds w where w.id = world_id and w.author_id = auth.uid()));
create policy "wcollab delete" on public.world_collaborators for delete to authenticated
  using (exists (select 1 from public.worlds w where w.id = world_id and w.author_id = auth.uid()));
