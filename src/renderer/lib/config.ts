// Canlı sunucu bağlantısı. Bu anahtar (anon) herkese açık olacak şekilde tasarlanmıştır: tek başına hiçbir veriye
// erişim vermez; her erişim giriş yapmış kullanıcıya ve veritabanındaki yetki kurallarına (RLS) bağlıdır.
// Dışarıdan kayıt olma kapalıdır; kullanıcıları yalnızca yönetici ekler.
export const LIVE = {
  url: 'https://xdlbbjswpfzdkztrqubc.supabase.co',
  anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhkbGJianN3cGZ6ZGt6dHJxdWJjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY4MDgzNDUsImV4cCI6MjExMjM4NDM0NX0.AXBm5XF5s6rj3QUC-r6jabEXJhRHEL320e2BR2I_f_o',
  loginDomain: 'mass-hukuk.local',
};
