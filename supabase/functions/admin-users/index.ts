// Supabase Edge Function: kullanıcı oluşturma ve şifre sıfırlama.
// Servis anahtarı yalnızca sunucuda durur; masaüstü uygulamasına asla konmaz.
// Dağıtım:  supabase functions deploy admin-users
// Gerekli gizli değişken: LOGIN_DOMAIN (ör. mass-hukuk.local) — SUPABASE_URL ve SUPABASE_SERVICE_ROLE_KEY otomatik gelir.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const domain = Deno.env.get('LOGIN_DOMAIN') ?? 'mass-hukuk.local';
    const authHeader = req.headers.get('Authorization') ?? '';

    // Çağıranın yönetici olduğunu, onun kimliğiyle (RLS altında) doğrula
    const asCaller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authHeader } } });
    const { data: isAdmin, error: adminErr } = await asCaller.rpc('is_admin');
    if (adminErr || !isAdmin) return json({ error: 'Bu işlem için yönetici yetkisi gerekir.' }, 403);

    const admin = createClient(url, service, { auth: { persistSession: false } });
    const body = await req.json();

    if (body.action === 'create') {
      const username = String(body.username ?? '').trim().toLowerCase();
      if (!/^[a-z0-9._-]{3,32}$/.test(username)) return json({ error: 'Kullanıcı adı 3-32 karakter; harf, rakam, nokta, tire.' }, 400);
      if (String(body.password ?? '').length < 10) return json({ error: 'Şifre en az 10 karakter olmalı.' }, 400);
      if (!['ortak', 'avukat', 'stajyer', 'katip'].includes(body.role)) return json({ error: 'Geçersiz rol.' }, 400);
      const { data, error } = await admin.auth.admin.createUser({
        email: `${username}@${domain}`,
        password: body.password,
        email_confirm: true,
        user_metadata: { username, full_name: body.full_name },
      });
      if (error) return json({ error: error.message }, 400);
      const { error: pErr } = await admin.from('profiles').insert({
        id: data.user.id, username, full_name: body.full_name, role: body.role, is_admin: !!body.is_admin,
      });
      if (pErr) {
        await admin.auth.admin.deleteUser(data.user.id);
        return json({ error: pErr.message }, 400);
      }
      return json({ ok: true, id: data.user.id });
    }

    if (body.action === 'reset_password') {
      if (String(body.password ?? '').length < 10) return json({ error: 'Şifre en az 10 karakter olmalı.' }, 400);
      const { error } = await admin.auth.admin.updateUserById(body.id, { password: body.password });
      if (error) return json({ error: error.message }, 400);
      await admin.from('login_attempts').delete().eq('username', body.username ?? '');
      return json({ ok: true });
    }

    if (body.action === 'delete') {
      const { count } = await admin.from('cases').select('id', { count: 'exact', head: true }).eq('responsible_id', body.id);
      if (count) return json({ error: `Kullanıcı ${count} dosyanın sorumlusu. Önce bu dosyaların sorumlusunu değiştirin ya da kullanıcıyı pasif yapın.` }, 400);
      const { data: me } = await asCaller.auth.getUser();
      if (me.user?.id === body.id) return json({ error: 'Kendinizi silemezsiniz.' }, 400);
      const { error } = await admin.auth.admin.deleteUser(body.id);
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true });
    }

    if (body.action === 'set_active') {
      // Pasif kullanıcının oturumları da kapatılır
      const { error } = await admin.auth.admin.updateUserById(body.id, { ban_duration: body.active ? 'none' : '876000h' });
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true });
    }

    return json({ error: 'Bilinmeyen işlem' }, 400);
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
