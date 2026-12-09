-- MASS Hukuk · veri güvencesi
-- Amaç: girilen hiçbir bilgi geri dönülmez biçimde kaybolmasın.
--  1) Her silme, satırın tam kopyasıyla işlem kaydına yazılır (0001'deki audit_row). Burada işlem (transaction)
--     numarası eklenir; böylece bir dosyayı silerken zincirleme silinen tüm kayıtlar tek seferde geri yüklenebilir.
--  2) Çöp kutusu: ortaklar silinen kayıtları görür ve geri yükler (restore_deleted).
--  3) İşlem kaydı değiştirilemez ve silinemez; hiçbir tabloda TRUNCATE (toplu boşaltma) yapılamaz.
--  4) Belge dosyaları depodan hiç silinmez (silme yetkisi kaldırıldı); kayıt geri yüklenince dosya da yerindedir.
--  5) Yönetici için tam yedek (backup_snapshot) ve yalnızca EKSİK kayıtları ekleyen, hiçbir şeyi ezmeyen geri yükleme
--     (restore_snapshot).
-- Not: Bu dosya canlıya geçişten sonraki ilk şema değişikliğidir. Bundan sonra şema değişiklikleri yeni numaralı
-- dosyalarla yapılır; mevcut dosyalar değiştirilmez.

-- ───────────── 1) İşlem numarası ─────────────
alter table public.audit_log add column if not exists tx bigint default txid_current();
create index if not exists audit_log_tx on public.audit_log (tx) where action = 'delete';

-- ───────────── 3) Değiştirilemez işlem kaydı, TRUNCATE yasağı ─────────────
create or replace function public.forbid_change() returns trigger language plpgsql as $$
begin
  raise exception 'Bu kayıt değiştirilemez veya silinemez (veri güvencesi)';
end $$;

drop trigger if exists audit_log_immutable on public.audit_log;
create trigger audit_log_immutable before update or delete on public.audit_log
  for each row execute function public.forbid_change();

create or replace function public.forbid_truncate() returns trigger language plpgsql as $$
begin
  raise exception 'Toplu boşaltma (TRUNCATE) kapalıdır (veri güvencesi)';
end $$;

do $$
declare t text;
begin
  foreach t in array array['audit_log','profiles','clients','powers_of_attorney','cases','case_access','case_events',
    'calendar_events','ledger','fee_agreements','invoices','counsel_fees','documents','document_versions',
    'inbox_documents','templates','enforcements','collections','seizures','holidays','deadline_types','interest_rates'] loop
    execute format('drop trigger if exists %I on public.%I', t||'_no_truncate', t);
    execute format('create trigger %I before truncate on public.%I for each statement execute function public.forbid_truncate()', t||'_no_truncate', t);
  end loop;
end $$;

-- ───────────── 4) Belge dosyaları silinmez ─────────────
drop policy if exists belgeler_delete on storage.objects;
-- Yönetici tam yedek alabilmek için tüm belge dosyalarını okuyabilir
-- (yönetici zaten herkese ve kendine yetki verebildiği için bu yeni bir yetki açmaz).
drop policy if exists belgeler_admin_read on storage.objects;
create policy belgeler_admin_read on storage.objects for select using (bucket_id = 'belgeler' and public.is_admin());

-- ───────────── 2) Çöp kutusu ─────────────
create table if not exists public.restored_tx (
  tx bigint primary key,
  restored_by uuid,
  restored_at timestamptz not null default now(),
  restored_rows int not null default 0
);
alter table public.restored_tx enable row level security;
drop policy if exists restored_tx_read on public.restored_tx;
create policy restored_tx_read on public.restored_tx for select using (public.is_ortak());

-- Silme işlemlerinin listesi: her işlem bir satır (ana kayıt + zincirleme silinenlerin sayısı)
create or replace function public.trash_list(p_limit int default 300)
returns table (tx bigint, at timestamptz, user_id uuid, table_name text, summary text, case_id uuid, row_count int, restored_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_ortak() then raise exception 'Çöp kutusunu yalnızca ortaklar görebilir'; end if;
  return query
  with d as (
    select a.* from audit_log a where a.action = 'delete' and a.tx is not null
      and a.table_name not in ('case_access','profiles')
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

-- Bir jsonb satırı tablosuna geri ekler; zaten varsa dokunmaz. Eklendiyse true.
create or replace function public._reinsert(p_table text, p_row jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  execute format('insert into public.%I select * from jsonb_populate_record(null::public.%I, $1) on conflict do nothing', p_table, p_table)
    using p_row;
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke all on function public._reinsert(text, jsonb) from public, anon, authenticated;

-- Bir silme işlemini geri alır. Kayıtlar arasındaki bağlar (önce müvekkil, sonra dosya, sonra belgeler…) için
-- eklenemeyenler sonraki turda tekrar denenir. Hiçbir mevcut kayıt değiştirilmez.
create or replace function public.restore_deleted(p_tx bigint) returns int
language plpgsql security definer set search_path = public as $$
declare
  pending jsonb[] := '{}';
  tabs text[] := '{}';
  next_pending jsonb[];
  next_tabs text[];
  r record;
  i int;
  restored int := 0;
  progress boolean;
begin
  if not public.is_ortak() then raise exception 'Geri yüklemeyi yalnızca ortaklar yapabilir'; end if;
  for r in select table_name, old_data from audit_log
           where tx = p_tx and action = 'delete' and old_data is not null and table_name <> 'profiles'
           order by id desc loop
    pending := pending || r.old_data; tabs := tabs || r.table_name;
  end loop;
  if array_length(pending, 1) is null then raise exception 'Geri yüklenecek kayıt bulunamadı'; end if;

  loop
    progress := false; next_pending := '{}'; next_tabs := '{}';
    for i in 1 .. coalesce(array_length(pending, 1), 0) loop
      begin
        if public._reinsert(tabs[i], pending[i]) then restored := restored + 1; end if;
        progress := true;
      exception when foreign_key_violation then
        next_pending := next_pending || pending[i]; next_tabs := next_tabs || tabs[i];
      end;
    end loop;
    pending := next_pending; tabs := next_tabs;
    exit when array_length(pending, 1) is null or not progress;
  end loop;

  if array_length(pending, 1) is not null then
    raise exception 'Bazı kayıtlar bağlı oldukları kayıt silindiği için geri yüklenemedi (% kayıt). Önce üst kaydı geri yükleyin.', array_length(pending, 1);
  end if;

  insert into restored_tx(tx, restored_by, restored_rows) values (p_tx, auth.uid(), restored)
    on conflict (tx) do update set restored_by = excluded.restored_by, restored_at = now(), restored_rows = excluded.restored_rows;
  return restored;
end $$;

-- ───────────── 5) Tam yedek ve güvenli geri yükleme ─────────────
create or replace function public.backup_snapshot() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  t text;
  out jsonb := '{}';
  rows jsonb;
begin
  if not public.is_admin() then raise exception 'Tam yedeği yalnızca yönetici alabilir'; end if;
  foreach t in array array['profiles','clients','powers_of_attorney','cases','case_access','case_events',
    'calendar_events','ledger','fee_agreements','invoices','counsel_fees','documents','document_versions',
    'inbox_documents','templates','enforcements','collections','seizures','holidays','deadline_types','interest_rates',
    'restored_tx'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]'') from public.%I x', t) into rows;
    out := out || jsonb_build_object(t, rows);
  end loop;
  -- İşlem kaydı ayrıca (en kapsamlı geçmiş): eski/yeni değerlerle
  select coalesce(jsonb_agg(to_jsonb(a) order by a.id), '[]') into rows from audit_log a;
  out := out || jsonb_build_object('audit_log', rows);
  return jsonb_build_object('format', 'mass-hukuk-yedek', 'version', 1, 'taken_at', now(), 'tables', out);
end $$;

-- Yedekten geri yükleme: yalnızca veritabanında OLMAYAN kayıtları ekler. Mevcut hiçbir kaydı değiştirmez, silmez.
create or replace function public.restore_snapshot(p_tables jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  order_ text[] := array['clients','powers_of_attorney','cases','case_access','case_events','calendar_events','fee_agreements',
    'invoices','ledger','counsel_fees','documents','document_versions','inbox_documents','templates','enforcements',
    'collections','seizures','holidays','deadline_types','interest_rates'];
  t text;
  rowj jsonb;
  added int;
  skipped int;
  report jsonb := '{}';
begin
  if not public.is_admin() then raise exception 'Geri yüklemeyi yalnızca yönetici yapabilir'; end if;
  foreach t in array order_ loop
    added := 0; skipped := 0;
    for rowj in select * from jsonb_array_elements(coalesce(p_tables->t, '[]')) loop
      begin
        if public._reinsert(t, rowj) then added := added + 1; else skipped := skipped + 1; end if;
      exception when others then skipped := skipped + 1;
      end;
    end loop;
    report := report || jsonb_build_object(t, jsonb_build_object('eklenen', added, 'zaten_var_veya_atlanan', skipped));
  end loop;
  insert into audit_log(user_id, action, table_name, summary) values (auth.uid(), 'export', 'restore', 'Yedekten eksik kayıtlar geri yüklendi');
  return report;
end $$;

grant execute on function public.trash_list(int), public.restore_deleted(bigint), public.backup_snapshot(), public.restore_snapshot(jsonb) to authenticated;
