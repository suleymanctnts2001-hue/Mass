-- İlk yönetici hesabı (bir kez):
-- 1) Supabase panelinde Authentication > Users > "Add user": e-posta  ahmet@mass-hukuk.local , şifre belirleyin,
--    "Auto Confirm User" işaretli olsun. (Alan adı .env içindeki VITE_LOGIN_DOMAIN ile aynı olmalı.)
-- 2) Aşağıdaki sorguyu kullanıcı adını ve adı düzelterek çalıştırın:
insert into public.profiles (id, username, full_name, role, is_admin)
select id, 'ahmet', 'Ahmet Yılmaz', 'ortak', true from auth.users where email = 'ahmet@mass-hukuk.local';
-- Diğer kullanıcıları uygulamadan (Ayarlar > Kullanıcılar) ekleyebilirsiniz.
