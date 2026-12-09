-- MASS Hukuk · veritabanı şeması
-- Supabase SQL Editor'de bir kez çalıştırın (veya `supabase db push`).
-- Bütün yetki kuralları burada, veritabanı seviyesinde (RLS) uygulanır: uygulama kurcalansa bile
-- yetkisi olmayan kullanıcı ilgili dosyanın verisine erişemez.

create extension if not exists pgcrypto;

-- ───────────────────────── Kullanıcılar ─────────────────────────
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9._-]{3,32}$'),
  full_name text not null,
  role text not null check (role in ('ortak','avukat','stajyer','katip')),
  is_admin boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Hatalı giriş sayacı (doğrudan erişim yok; yalnızca aşağıdaki fonksiyonlar)
create table public.login_attempts (
  username text primary key,
  failed_count int not null default 0,
  locked_until timestamptz
);
alter table public.login_attempts enable row level security;

create or replace function public.try_uuid(t text) returns uuid language plpgsql immutable as $$
begin return t::uuid; exception when others then return null; end $$;

-- Etkin, kilitli olmayan personel mi?
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles p
    left join login_attempts l on l.username = p.username
    where p.id = auth.uid() and p.active
      and (l.locked_until is null or l.locked_until < now())
  );
$$;

create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid() and active;
$$;

create or replace function public.is_ortak() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_staff() and public.my_role() = 'ortak';
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_staff() and coalesce((select is_admin from profiles where id = auth.uid()), false);
$$;

create or replace function public.is_finance() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_staff() and public.my_role() in ('ortak','avukat');
$$;

-- ───────────────────────── Giriş kilidi (5 hatalı deneme → 15 dk) ─────────────────────────
create or replace function public.login_status(p_username text) returns timestamptz
language sql stable security definer set search_path = public as $$
  select locked_until from login_attempts where username = lower(p_username) and locked_until > now();
$$;

create or replace function public.login_failed(p_username text) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare r login_attempts;
begin
  insert into login_attempts as la (username, failed_count) values (lower(p_username), 1)
  on conflict (username) do update
    set failed_count = case when la.locked_until is not null and la.locked_until < now() then 1 else la.failed_count + 1 end,
        locked_until = case when la.locked_until is not null and la.locked_until < now() then null else la.locked_until end
  returning * into r;
  if r.failed_count >= 5 then
    update login_attempts set locked_until = now() + interval '15 minutes', failed_count = 0
      where username = r.username returning * into r;
  end if;
  return r.locked_until;
end $$;

create or replace function public.login_succeeded() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from login_attempts la using profiles p
   where p.id = auth.uid() and la.username = p.username and (la.locked_until is null or la.locked_until < now());
  insert into audit_log(user_id, action, table_name, summary) values (auth.uid(), 'login', 'auth', 'Giriş yapıldı');
end $$;

revoke all on function public.login_failed(text) from public;
grant execute on function public.login_status(text), public.login_failed(text) to anon, authenticated;

-- ───────────────────────── Müvekkiller ─────────────────────────
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('kisi','sirket')),
  name text not null,
  tckn text, vkn text, tax_office text, city text, phone text, email text, address text,
  contact_person text, contact_title text, notes text,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.powers_of_attorney (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients(id) on delete cascade,
  notary text not null, date date not null, journal_no text, scope text not null default '',
  expires_on date, storage_path text,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

-- ───────────────────────── Dosyalar ve dosya bazlı yetki ─────────────────────────
create table public.cases (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients(id),
  case_type text not null,
  court text not null,
  esas_no text not null,
  karar_no text,
  client_role text not null default 'Davacı',
  opposing_party text not null default '',
  opposing_counsel text,
  value numeric(16,2),
  stage text not null default 'ilk_derece' check (stage in ('ilk_derece','istinaf','yargitay','icra')),
  status text not null default 'acik' check (status in ('acik','kapali')),
  responsible_id uuid not null references profiles(id),
  current_step text, notes text,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index on public.cases (esas_no);

create table public.case_access (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references cases(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  level text not null check (level in ('edit','view')),
  unique (case_id, user_id)
);

create or replace function public.can_view_case(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_staff() and exists (select 1 from case_access where case_id = cid and user_id = auth.uid());
$$;

create or replace function public.can_edit_case(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_staff() and exists (select 1 from case_access where case_id = cid and user_id = auth.uid() and level = 'edit');
$$;

-- Dosyayı açan ve sorumlu avukat otomatik olarak düzenleme yetkisi alır
create or replace function public.cases_after_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into case_access(case_id, user_id, level) values (new.id, coalesce(auth.uid(), new.created_by), 'edit') on conflict do nothing;
  if new.responsible_id is not null then
    insert into case_access(case_id, user_id, level) values (new.id, new.responsible_id, 'edit')
      on conflict (case_id, user_id) do update set level = 'edit';
  end if;
  return new;
end $$;
create trigger cases_after_insert after insert on public.cases for each row execute function public.cases_after_insert();

create table public.case_events (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references cases(id) on delete cascade,
  date date not null,
  kind text not null check (kind in ('tebligat','dilekce','durusma','karar','masraf','belge','not','diger')),
  title text not null, detail text,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  case_id uuid references cases(id) on delete cascade,
  kind text not null, -- 'sure' | 'durusma' | 'hatirlatma' ya da kullanıcının yazdığı tür
  title text not null,
  date date not null, time text, place text,
  done boolean not null default false,
  remind_days int not null default 3,
  assignee_id uuid references profiles(id) on delete set null,
  calc_detail text,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index on public.calendar_events (date);

-- ───────────────────────── Masraf ve tahsilat ─────────────────────────
create table public.ledger (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients(id) on delete cascade,
  case_id uuid references cases(id) on delete set null,
  date date not null,
  kind text not null, -- 'avans' ve 'iade' bakiyeyi etkiler; diğerleri (kullanıcının yazdığı türler dahil) masraftır
  description text not null default '',
  amount numeric(16,2) not null check (amount >= 0),
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.fee_agreements (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients(id) on delete cascade,
  case_id uuid references cases(id) on delete set null,
  type text not null check (type in ('aylik','yuzde','taksitli','sabit')),
  title text not null, amount numeric(16,2) not null default 0, percent numeric(6,2), installments int,
  start_date date not null, notes text,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  agreement_id uuid references fee_agreements(id) on delete cascade, -- boşsa serbest tahsilat kalemi
  client_id uuid not null references clients(id) on delete cascade,
  description text,
  due_date date not null, amount numeric(16,2) not null, paid_on date, receipt_no text, note text,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.counsel_fees (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references cases(id) on delete cascade,
  amount numeric(16,2) not null, awarded_on date not null, collected numeric(16,2) not null default 0, note text,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

-- ───────────────────────── Belgeler ─────────────────────────
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references cases(id) on delete cascade,
  name text not null, current_version int not null default 1,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.document_versions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references documents(id) on delete cascade,
  case_id uuid not null references cases(id) on delete cascade,
  version int not null, storage_path text not null, size bigint not null default 0, note text,
  uploaded_by uuid references profiles(id) on delete set null default auth.uid(),
  uploaded_at timestamptz not null default now(),
  unique (document_id, version)
);

create table public.inbox_documents (
  id uuid primary key default gen_random_uuid(),
  file_name text not null, storage_path text not null, size bigint not null default 0,
  parsed_court text, parsed_esas text, suggested_case_id uuid references cases(id) on delete set null,
  uploaded_by uuid references profiles(id) on delete set null default auth.uid(),
  uploaded_at timestamptz not null default now()
);

create table public.templates (
  id uuid primary key default gen_random_uuid(),
  name text not null, version int not null default 1, storage_path text not null,
  updated_by uuid references profiles(id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now()
);

-- ───────────────────────── İcra ─────────────────────────
create table public.enforcements (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null unique references cases(id) on delete cascade,
  type text not null check (type in ('ilamli','ilamsiz','kambiyo')),
  form text not null default '',
  debtor text not null,
  principal numeric(16,2) not null default 0,
  pre_interest numeric(16,2) not null default 0,
  start_date date not null,
  interest_kind text not null default 'yasal' check (interest_kind in ('yasal','ticari_avans','sabit','yok')),
  fixed_rate numeric(6,2),
  counsel_fee numeric(16,2) not null default 0,
  phase text not null default 'odeme_emri' check (phase in ('odeme_emri','itiraz','kesinlesti','haciz','satis','tahsil','kapandi')),
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.collections (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references cases(id) on delete cascade,
  date date not null, amount numeric(16,2) not null, note text,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.seizures (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references cases(id) on delete cascade,
  kind text not null check (kind in ('banka','arac','tasinmaz','maas','menkul','diger')),
  date date not null, title text not null, detail text, sale_deadline date,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

-- ───────────────────────── Ayarlar ─────────────────────────
create table public.holidays (
  id uuid primary key default gen_random_uuid(),
  date date not null, name text not null, half_day boolean not null default false
);
create table public.deadline_types (
  id text primary key default gen_random_uuid()::text,
  name text not null, amount int not null, unit text not null check (unit in ('gun','hafta','ay')),
  law text not null default '', regime text not null check (regime in ('hmk','iik','cmk','iyuk')), sort int default 100
);
create table public.interest_rates (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('yasal','ticari_avans')),
  start_date date not null, rate numeric(6,2) not null
);

-- ───────────────────────── İşlem kaydı ─────────────────────────
create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid, -- kullanıcı silinse de kayıt korunur
  action text not null check (action in ('open','insert','update','delete','login','export')),
  table_name text not null,
  row_id text, case_id uuid, summary text,
  old_data jsonb, new_data jsonb
);
create index on public.audit_log (at desc);
create index on public.audit_log (case_id);

create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  rec jsonb;
  cid uuid;
begin
  rec := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  cid := case when tg_table_name = 'cases' then (rec->>'id')::uuid else try_uuid(rec->>'case_id') end;
  insert into audit_log(user_id, action, table_name, row_id, case_id, summary, old_data, new_data)
  values (auth.uid(), lower(tg_op), tg_table_name, rec->>'id', cid,
          coalesce(rec->>'title', rec->>'name', rec->>'description', rec->>'esas_no'),
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;

-- Dosya açma / dışa aktarma kaydı
create or replace function public.log_event(p_action text, p_case_id uuid, p_summary text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'yetkisiz'; end if;
  if p_action not in ('open','export') then raise exception 'geçersiz işlem'; end if;
  if p_case_id is not null and not public.can_view_case(p_case_id) then raise exception 'yetkisiz'; end if;
  insert into audit_log(user_id, action, table_name, row_id, case_id, summary)
  values (auth.uid(), p_action, case when p_action = 'open' then 'cases' else 'export' end, p_case_id::text, p_case_id, p_summary);
end $$;

-- ───────────────────────── RLS ─────────────────────────
alter table public.profiles enable row level security;
create policy profiles_read on public.profiles for select using (public.is_staff());
-- profiller yalnızca admin fonksiyonları / Edge Function ile değişir

-- Personelin ortak gördüğü tablolar
do $$
declare t text;
begin
  foreach t in array array['clients','powers_of_attorney','inbox_documents','templates'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select using (public.is_staff())', t||'_read', t);
    execute format('create policy %I on public.%I for insert with check (public.is_staff())', t||'_ins', t);
    execute format('create policy %I on public.%I for update using (public.is_staff()) with check (public.is_staff())', t||'_upd', t);
    execute format('create policy %I on public.%I for delete using (public.is_ortak())', t||'_del', t);
  end loop;
  -- Belge gelen kutusunu yükleyen kişi de silebilir (eşleştirince kayıt silinir)
  execute 'create policy inbox_documents_del_own on public.inbox_documents for delete using (public.is_staff())';

  -- Dosyaya bağlı tablolar: görme = can_view_case, yazma = can_edit_case
  foreach t in array array['case_events','documents','document_versions','enforcements','collections','seizures','counsel_fees'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select using (public.can_view_case(case_id))', t||'_read', t);
    execute format('create policy %I on public.%I for insert with check (public.can_edit_case(case_id))', t||'_ins', t);
    execute format('create policy %I on public.%I for update using (public.can_edit_case(case_id)) with check (public.can_edit_case(case_id))', t||'_upd', t);
    execute format('create policy %I on public.%I for delete using (public.can_edit_case(case_id))', t||'_del', t);
  end loop;

  -- Dosyaya bağlı olabilen (case_id boş olabilir) tablolar
  foreach t in array array['calendar_events','ledger'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select using (case when case_id is null then public.is_staff() else public.can_view_case(case_id) end)', t||'_read', t);
    execute format('create policy %I on public.%I for insert with check (case when case_id is null then public.is_staff() else public.can_edit_case(case_id) end)', t||'_ins', t);
    execute format('create policy %I on public.%I for update using (case when case_id is null then public.is_staff() else public.can_edit_case(case_id) end)', t||'_upd', t);
    execute format('create policy %I on public.%I for delete using (case when case_id is null then public.is_staff() else public.can_edit_case(case_id) end)', t||'_del', t);
  end loop;

  -- Ayar tabloları: herkes okur, ortaklar yazar
  foreach t in array array['holidays','deadline_types','interest_rates'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select using (public.is_staff())', t||'_read', t);
    execute format('create policy %I on public.%I for all using (public.is_ortak()) with check (public.is_ortak())', t||'_write', t);
  end loop;

  -- Değişiklik kaydı tetikleyicileri
  foreach t in array array['clients','powers_of_attorney','cases','case_access','case_events','calendar_events','ledger',
    'fee_agreements','invoices','counsel_fees','documents','document_versions','inbox_documents','templates',
    'enforcements','collections','seizures','holidays','deadline_types','interest_rates','profiles'] loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_row()', t||'_audit', t);
  end loop;
end $$;

alter table public.cases enable row level security;
create policy cases_read on public.cases for select using (public.can_view_case(id));
create policy cases_ins on public.cases for insert with check (public.is_staff() and public.my_role() <> 'katip');
create policy cases_upd on public.cases for update using (public.can_edit_case(id)) with check (public.can_edit_case(id));
create policy cases_del on public.cases for delete using (public.can_edit_case(id) and public.is_ortak());

alter table public.case_access enable row level security;
create policy case_access_read on public.case_access for select using (public.can_view_case(case_id));
-- yazma yalnızca set_case_access() ile

alter table public.fee_agreements enable row level security;
create policy fee_read on public.fee_agreements for select using (public.is_finance() and (case_id is null or public.can_view_case(case_id)));
create policy fee_write on public.fee_agreements for all using (public.is_finance() and (case_id is null or public.can_edit_case(case_id)))
  with check (public.is_finance() and (case_id is null or public.can_edit_case(case_id)));

alter table public.invoices enable row level security;
create policy inv_read on public.invoices for select using (public.is_finance() and (agreement_id is null or exists (select 1 from fee_agreements f where f.id = agreement_id)));
create policy inv_write on public.invoices for all using (public.is_finance() and (agreement_id is null or exists (select 1 from fee_agreements f where f.id = agreement_id)))
  with check (public.is_finance() and (agreement_id is null or exists (select 1 from fee_agreements f where f.id = agreement_id)));

alter table public.audit_log enable row level security;
create policy audit_read on public.audit_log for select using (public.is_ortak());

-- ───────────────────────── Yetki yönetimi fonksiyonları ─────────────────────────
create or replace function public.set_case_access(p_case uuid, p_user uuid, p_level text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_admin() or public.can_edit_case(p_case)) then raise exception 'Yetki vermek için dosyada düzenleme yetkiniz olmalı'; end if;
  if p_level = 'none' then
    delete from case_access where case_id = p_case and user_id = p_user;
  elsif p_level in ('edit','view') then
    insert into case_access(case_id, user_id, level) values (p_case, p_user, p_level)
      on conflict (case_id, user_id) do update set level = excluded.level;
  else raise exception 'geçersiz seviye'; end if;
end $$;

create or replace function public.admin_case_index()
returns table (id uuid, court text, esas_no text, responsible_id uuid, client_name text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'yetkisiz'; end if;
  return query select c.id, c.court, c.esas_no, c.responsible_id, k.name from cases c join clients k on k.id = c.client_id order by c.created_at desc;
end $$;

create or replace function public.admin_case_access(p_case uuid)
returns table (user_id uuid, level text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'yetkisiz'; end if;
  return query select a.user_id, a.level from case_access a where a.case_id = p_case;
end $$;

create or replace function public.admin_user_access(p_user uuid)
returns table (case_id uuid, level text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'yetkisiz'; end if;
  return query select a.case_id, a.level from case_access a where a.user_id = p_user;
end $$;

create or replace function public.admin_update_user(p_id uuid, p_full_name text, p_role text, p_is_admin boolean, p_active boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'yetkisiz'; end if;
  if p_id = auth.uid() and (p_is_admin = false or p_active = false) then raise exception 'Kendi yönetici yetkinizi kaldıramazsınız'; end if;
  update profiles set full_name = coalesce(p_full_name, full_name), role = coalesce(p_role, role),
    is_admin = coalesce(p_is_admin, is_admin), active = coalesce(p_active, active) where id = p_id;
end $$;

-- ───────────────────────── Depolama (belgeler) ─────────────────────────
-- Yol düzeni: cases/<dosya_id>/..., inbox/..., templates/..., poa/<müvekkil_id>/...
insert into storage.buckets (id, name, public) values ('belgeler', 'belgeler', false) on conflict do nothing;

create policy belgeler_read on storage.objects for select using (
  bucket_id = 'belgeler' and (
    (split_part(name, '/', 1) = 'cases' and public.can_view_case(public.try_uuid(split_part(name, '/', 2))))
    or (split_part(name, '/', 1) in ('inbox','templates','poa') and public.is_staff())
  ));
create policy belgeler_write on storage.objects for insert with check (
  bucket_id = 'belgeler' and (
    (split_part(name, '/', 1) = 'cases' and public.can_edit_case(public.try_uuid(split_part(name, '/', 2))))
    or (split_part(name, '/', 1) in ('inbox','templates','poa') and public.is_staff())
  ));
create policy belgeler_delete on storage.objects for delete using (
  bucket_id = 'belgeler' and (
    (split_part(name, '/', 1) = 'cases' and public.can_edit_case(public.try_uuid(split_part(name, '/', 2))))
    or (split_part(name, '/', 1) = 'inbox' and public.is_staff())
  ));

-- ───────────────────────── Canlı güncelleme ─────────────────────────
alter publication supabase_realtime add table public.cases, public.calendar_events, public.case_events, public.ledger,
  public.inbox_documents, public.documents, public.clients, public.case_access;

-- ───────────────────────── Varsayılan ayarlar ─────────────────────────
insert into public.deadline_types (id, name, amount, unit, law, regime, sort) values
 ('cevap','Cevap dilekçesi',2,'hafta','HMK 127','hmk',1),
 ('cevaba-cevap','Cevaba cevap (replik)',2,'hafta','HMK 136','hmk',2),
 ('ikinci-cevap','İkinci cevap (düplik)',2,'hafta','HMK 136','hmk',3),
 ('bilirkisi-itiraz','Bilirkişi raporuna itiraz',2,'hafta','HMK 281','hmk',4),
 ('istinaf','İstinaf başvurusu',2,'hafta','HMK 345','hmk',5),
 ('istinaf-cevap','İstinafa cevap',2,'hafta','HMK 347','hmk',6),
 ('temyiz','Temyiz başvurusu',1,'ay','HMK 361','hmk',7),
 ('temyiz-cevap','Temyize cevap',2,'hafta','HMK 364','hmk',8),
 ('kesin-sure','Kesin süre (gider avansı vb.)',2,'hafta','HMK 94','hmk',9),
 ('icra-itiraz','Ödeme emrine itiraz (ilamsız)',7,'gun','İİK 62','iik',20),
 ('kambiyo-itiraz','Kambiyo takibine itiraz',5,'gun','İİK 168','iik',21),
 ('icra-sikayet','Şikâyet',7,'gun','İİK 16','iik',22),
 ('itirazin-iptali','İtirazın iptali davası',1,'ay','İİK 67 (itirazın tebliğinden)','hmk',23),
 ('itirazin-kaldirilmasi','İtirazın kaldırılması',6,'ay','İİK 68','iik',24),
 ('iyuk-dava','İdari dava açma',60,'gun','İYUK 7','iyuk',30),
 ('iyuk-istinaf','İdari yargı istinaf',30,'gun','İYUK 45','iyuk',31),
 ('iyuk-temyiz','İdari yargı temyiz',30,'gun','İYUK 46','iyuk',32),
 ('cmk-istinaf','Ceza istinaf',2,'hafta','CMK 273','cmk',40),
 ('cmk-temyiz','Ceza temyiz',2,'hafta','CMK 291','cmk',41),
 ('cmk-itiraz','Karara itiraz',7,'gun','CMK 268','cmk',42);

insert into public.interest_rates (kind, start_date, rate) values ('yasal','2006-01-01',9), ('yasal','2024-06-01',24);
-- Ticari avans faizi (TCMB avans faiz oranı) dönemleri uygulamada Ayarlar > Faiz oranları ekranından girilmelidir.

-- Sabit resmi tatiller 2025-2030 + dini bayramlar (Diyanet takvimine göre her yıl kontrol edin)
insert into public.holidays (date, name, half_day)
select make_date(y, m, d), n, h from generate_series(2025, 2030) y,
 (values (1,1,'Yılbaşı',false),(4,23,'Ulusal Egemenlik ve Çocuk Bayramı',false),(5,1,'Emek ve Dayanışma Günü',false),
  (5,19,'Atatürk''ü Anma, Gençlik ve Spor Bayramı',false),(7,15,'Demokrasi ve Millî Birlik Günü',false),
  (8,30,'Zafer Bayramı',false),(10,28,'Cumhuriyet Bayramı arifesi',true),(10,29,'Cumhuriyet Bayramı',false)) v(m,d,n,h);
insert into public.holidays (date, name, half_day) values
 ('2025-03-29','Ramazan Bayramı arifesi',true),('2025-03-30','Ramazan Bayramı 1. gün',false),('2025-03-31','Ramazan Bayramı 2. gün',false),('2025-04-01','Ramazan Bayramı 3. gün',false),
 ('2025-06-05','Kurban Bayramı arifesi',true),('2025-06-06','Kurban Bayramı 1. gün',false),('2025-06-07','Kurban Bayramı 2. gün',false),('2025-06-08','Kurban Bayramı 3. gün',false),('2025-06-09','Kurban Bayramı 4. gün',false),
 ('2026-03-19','Ramazan Bayramı arifesi',true),('2026-03-20','Ramazan Bayramı 1. gün',false),('2026-03-21','Ramazan Bayramı 2. gün',false),('2026-03-22','Ramazan Bayramı 3. gün',false),
 ('2026-05-26','Kurban Bayramı arifesi',true),('2026-05-27','Kurban Bayramı 1. gün',false),('2026-05-28','Kurban Bayramı 2. gün',false),('2026-05-29','Kurban Bayramı 3. gün',false),('2026-05-30','Kurban Bayramı 4. gün',false),
 ('2027-03-08','Ramazan Bayramı arifesi',true),('2027-03-09','Ramazan Bayramı 1. gün',false),('2027-03-10','Ramazan Bayramı 2. gün',false),('2027-03-11','Ramazan Bayramı 3. gün',false),
 ('2027-05-15','Kurban Bayramı arifesi',true),('2027-05-16','Kurban Bayramı 1. gün',false),('2027-05-17','Kurban Bayramı 2. gün',false),('2027-05-18','Kurban Bayramı 3. gün',false),('2027-05-19','Kurban Bayramı 4. gün',false);
