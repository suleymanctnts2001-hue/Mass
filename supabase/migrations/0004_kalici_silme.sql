-- MASS Hukuk · çöp kutusundan kalıcı silme
-- Ortak, çöp kutusundaki bir silme işlemini kalıcı olarak silebilir. Kalıcı silmede:
--  - O işlemde silinen kayıtların verisi işlem kaydından da temizlenir (eski/yeni değerler ve özet silinir;
--    yalnızca "kim, ne zaman, hangi tür kayıt" bilgisi kalır). Böylece veri sunucuda saklanmaz.
--  - Bu kayıtlara ait belge dosyaları depodan silinir (başka canlı bir kayıt aynı dosyayı kullanmıyorsa).
--  - Geri yükleme artık mümkün değildir.
-- Kalıcı silme işlemi kaydına "Çöp kutusundan kalıcı silindi" olarak yazılır.

create table if not exists public.purged_tx (
  tx bigint primary key,
  purged_by uuid,
  purged_at timestamptz not null default now(),
  row_count int not null default 0
);
alter table public.purged_tx enable row level security;
drop policy if exists purged_tx_read on public.purged_tx;
create policy purged_tx_read on public.purged_tx for select using (public.is_ortak());
grant select on public.purged_tx to authenticated;

-- Silinmeyi bekleyen depo dosyaları (uygulama silip işaretler; yarıda kalırsa bir sonraki açılışta tamamlanır)
create table if not exists public.purge_files (
  path text primary key,
  created_at timestamptz not null default now()
);
alter table public.purge_files enable row level security;

create or replace function public.is_purge_file(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from purge_files where path = p);
$$;

-- Yalnızca kalıcı silinmek üzere işaretlenmiş dosyalar, yalnızca ortaklarca silinebilir
drop policy if exists belgeler_purge on storage.objects;
create policy belgeler_purge on storage.objects for delete using (
  bucket_id = 'belgeler' and public.is_ortak() and public.is_purge_file(name));

-- İşlem kaydı yalnızca kalıcı silme fonksiyonu içinden ve yalnızca veri temizlemek için güncellenebilir
create or replace function public.forbid_change() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and current_setting('mass.purge', true) = '1'
     and new.old_data is null and new.new_data is null then
    return new;
  end if;
  raise exception 'Bu kayıt değiştirilemez veya silinemez (veri güvencesi)';
end $$;

create or replace function public.purge_deleted(p_tx bigint) returns text[]
language plpgsql security definer set search_path = public as $$
declare
  keys text[];
  paths text[];
  r record;
  live boolean;
  n int;
begin
  if not public.is_ortak() then raise exception 'Kalıcı silmeyi yalnızca ortaklar yapabilir'; end if;
  if exists (select 1 from purged_tx where tx = p_tx) then return '{}'; end if;

  select array_agg(distinct a.table_name || ':' || a.row_id) into keys
  from audit_log a where a.tx = p_tx and a.action = 'delete' and a.row_id is not null;
  if keys is null then raise exception 'Kayıt bulunamadı'; end if;

  -- Geri yüklenmiş (yeniden canlı) kayıtlar kalıcı silinemez
  for r in select distinct a.table_name, a.row_id from audit_log a where a.tx = p_tx and a.action = 'delete' and a.row_id is not null loop
    if to_regclass('public.' || quote_ident(r.table_name)) is not null then
      execute format('select exists (select 1 from public.%I where id::text = $1)', r.table_name) into live using r.row_id;
      if live then raise exception 'Bu kayıt geri yüklenmiş durumda; kalıcı silmek için önce kaydı uygulamadan silin.'; end if;
    end if;
  end loop;

  -- Bu kayıtların geçmişte kullandığı belge dosyaları (başka canlı kayıt kullanmıyorsa)
  select array_agg(distinct v.p) into paths
  from audit_log a, lateral (values (a.old_data->>'storage_path'), (a.new_data->>'storage_path')) v(p)
  where v.p is not null and (a.table_name || ':' || a.row_id) = any(keys)
    and not exists (select 1 from powers_of_attorney x where x.storage_path = v.p)
    and not exists (select 1 from document_versions x where x.storage_path = v.p)
    and not exists (select 1 from inbox_documents x where x.storage_path = v.p)
    and not exists (select 1 from templates x where x.storage_path = v.p);
  paths := coalesce(paths, '{}');

  -- İşlem kaydındaki verileri temizle
  perform set_config('mass.purge', '1', true);
  update audit_log set old_data = null, new_data = null, summary = '[kalıcı silindi]'
    where (table_name || ':' || row_id) = any(keys);
  perform set_config('mass.purge', '', true);

  insert into purge_files(path) select unnest(paths) on conflict do nothing;
  n := array_length(keys, 1);
  insert into purged_tx(tx, purged_by, row_count) values (p_tx, auth.uid(), n);
  insert into audit_log(user_id, action, table_name, summary)
    values (auth.uid(), 'export', 'trash', 'Çöp kutusundan kalıcı silindi (' || n || ' kayıt, ' || coalesce(array_length(paths, 1), 0) || ' dosya)');
  return paths;
end $$;

-- Silinmeyi bekleyen dosyalar ve tamamlananların işaretlenmesi
create or replace function public.pending_purge_files() returns text[]
language sql stable security definer set search_path = public as $$
  select case when public.is_ortak() then coalesce(array_agg(path), '{}') else '{}' end from purge_files;
$$;

create or replace function public.purge_files_done(p_paths text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_ortak() then raise exception 'yetkisiz'; end if;
  delete from purge_files where path = any(p_paths)
    and not exists (select 1 from storage.objects o where o.bucket_id = 'belgeler' and o.name = purge_files.path);
end $$;

grant execute on function public.purge_deleted(bigint), public.pending_purge_files(), public.purge_files_done(text[]) to authenticated;

-- Çöp kutusu listesi: kalıcı silinenler görünmez
create or replace function public.trash_list(p_limit int default 300)
returns table (tx bigint, at timestamptz, user_id uuid, table_name text, summary text, case_id uuid, row_count int, restored_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_ortak() then raise exception 'Çöp kutusunu yalnızca ortaklar görebilir'; end if;
  return query
  with d as (
    select a.* from audit_log a where a.action = 'delete' and a.tx is not null and a.old_data is not null
      and a.table_name not in ('case_access','profiles')
      and not exists (select 1 from purged_tx p where p.tx = a.tx)
  ), g as (
    select d.tx, min(d.at) as at, count(*)::int as row_count,
      -- Zincirleme silmede gösterilecek ana kayıt: en üst seviyedeki tablo
      (array_agg(d.id order by coalesce(array_position(array['clients','cases','enforcements','fee_agreements','documents'], d.table_name), 99), d.id))[1] as top_id
    from d group by d.tx
  )
  select g.tx, g.at, a.user_id, a.table_name, a.summary, a.case_id, g.row_count, r.restored_at
  from g join audit_log a on a.id = g.top_id
  left join restored_tx r on r.tx = g.tx
  order by g.at desc
  limit p_limit;
end $$;
