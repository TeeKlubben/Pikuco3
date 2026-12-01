-- ============================================================
-- Печенеги онлайн — этап 5 (миры, шаг Б: файлы карт)
-- Supabase -> SQL Editor -> New query -> вставить целиком -> Run
-- Можно запускать повторно. Сначала должен быть выполнен stage4.sql.
-- ============================================================

-- Хранилище для файлов карт (публичное для чтения; имена файлов — случайные)
insert into storage.buckets (id, name, public)
values ('worlds', 'worlds', true)
on conflict (id) do update set public = true;

-- Первая папка в имени файла = id мира. Писать в неё может автор и соавторы.
drop policy if exists "worlds files insert" on storage.objects;
drop policy if exists "worlds files update" on storage.objects;
drop policy if exists "worlds files delete" on storage.objects;
drop policy if exists "worlds files select" on storage.objects;

create policy "worlds files select" on storage.objects for select to anon, authenticated
  using (bucket_id = 'worlds');
create policy "worlds files insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'worlds' and public.is_world_editor(((storage.foldername(name))[1])::uuid));
create policy "worlds files update" on storage.objects for update to authenticated
  using (bucket_id = 'worlds' and public.is_world_editor(((storage.foldername(name))[1])::uuid));
create policy "worlds files delete" on storage.objects for delete to authenticated
  using (bucket_id = 'worlds' and public.is_world_editor(((storage.foldername(name))[1])::uuid));
