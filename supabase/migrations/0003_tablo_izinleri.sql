-- MASS Hukuk · tablo izinleri
-- Yeni Supabase projelerinde public şemadaki tablolara giriş yapmış kullanıcılar (authenticated) için
-- varsayılan izin verilmez. Burada açıkça verilir. Kimin hangi SATIRI görüp değiştirebileceğini yine
-- 0001'deki RLS kuralları belirler; bu izinler yalnızca kapıyı açar.
-- Giriş yapmamış (anon) kullanıcıya hiçbir tablo izni verilmez.

do $$
declare t text;
begin
  foreach t in array array['profiles','clients','powers_of_attorney','cases','case_access','case_events',
    'calendar_events','ledger','fee_agreements','invoices','counsel_fees','documents','document_versions',
    'inbox_documents','templates','enforcements','collections','seizures','holidays','deadline_types','interest_rates'] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

grant select on public.audit_log, public.restored_tx to authenticated;
grant select on public.audit_log, public.restored_tx, public.login_attempts to service_role;

-- Hiç kimse tabloları toptan boşaltamaz; giriş yapmamış kullanıcı hiçbir tabloya erişemez
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('revoke truncate on public.%I from anon, authenticated, service_role', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- Sonradan eklenecek tablolar için de aynı varsayılan
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated, service_role;
