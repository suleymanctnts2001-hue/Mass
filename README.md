# MASS Hukuk · Büro Yönetim Uygulaması

Mac ve Windows'ta çalışan masaüstü uygulaması (Electron + React). Veriler Supabase'de (AB bölgesi) ortak tutulur; dosya bazlı yetki veritabanı seviyesinde (RLS) uygulanır.

## Hızlı bakış (demo)

```bash
npm install
npm run dev
```

`.env` yoksa uygulama **demo modunda** kurgusal verilerle açılır. Kullanıcılar: `ahmet` (ortak, yönetici), `selin`, `elif`, `mert`, `ayse` (kâtip) — şifre `demo1234`.
Tarayıcıda denemek için: `npm run dev:web` → http://localhost:5173

## Canlı sistem ve veri güvencesi

Kurulu uygulama her zaman canlı sunucuya (Supabase, AB · proje `Mass`) bağlanır; demo modu yalnızca geliştirmede (`npm run dev:web`) açılır. Önceki test sürümlerinden kalan yerel demo verileri ilk açılışta temizlenir. Bilgisayarlarda veri tutulmaz.

Girilen bilgiler şöyle korunur:
- **Çöp kutusu:** Silinen her kayıt (bir dosya silindiğinde belgeleri, süreleri, geçmişi dahil) ortakların görebildiği *Çöp kutusu*na düşer ve tek tıkla geri yüklenir. Ortaklar buradan **kalıcı silebilir** (tek tek ya da "Çöp kutusunu boşalt"): kalıcı silinen kayıtların verisi işlem kaydından da temizlenir, belge dosyaları sunucudan silinir; geri dönüşü yoktur.
- **Belge dosyaları** yalnızca çöp kutusundan kalıcı silindiğinde sunucudan silinir.
- **İşlem kaydı:** Her değişikliğin eski ve yeni hâli saklanır; işlem kaydı elle değiştirilemez ve silinemez (yalnızca kalıcı silmede ilgili verisi temizlenir).
- **Toplu silme yok:** Veritabanında TRUNCATE tüm tablolarda kapalıdır; dışarıdan kayıt olma kapalıdır.
- **Otomatik yerel yedek:** Yönetici bilgisayarındaki uygulama her gün tüm verilerin ve tüm belge dosyalarının yedeğini alır (Ayarlar → Yedek ve veri güvenliği). Yedek önce geçici klasöre yazılır, diskten geri okunup doğrulanır; doğrulanmazsa önceki yedekler aynen korunur. **Son 2 günün yedeği** saklanır (her günün en yenisi); 3. günün yedeği ve artık hiçbir yedekte geçmeyen belge dosyaları, yeni yedek doğrulandıktan sonra otomatik silinir. Klasörü OneDrive / iCloud içinde seçmeniz önerilir.
- **Güvenli geri yükleme:** Yedekten geri yükleme yalnızca sunucuda olmayan kayıtları ekler; hiçbir kaydı ezmez, silmez.
- Supabase Pro planında ayrıca sunucu tarafında günlük yedek (7 gün) ve isteğe bağlı dakika bazında geri dönüş (PITR) vardır.

Şema değişiklikleri: canlıya geçildikten sonra mevcut migration dosyaları değiştirilmez; her değişiklik yeni numaralı bir dosyayla (`0003_...sql`) yapılır ve yalnızca ekleme yapar.

## Ekranlar ve özellikler

| Bölüm | İçerik |
|---|---|
| Giriş | Kullanıcı adı + şifre, "Beni hatırla", 5 hatalı denemede 15 dk kilit, 15 dk hareketsizlikte ekran kilidi |
| Ana sayfa | Bugünkü duruşmalar, 7 günde dolan süreler, açık dosya, tahsil bekleyen; uyarılar (vekaletname, UYAP evrakı, düşük/eksi avans, geciken süre ve alacak); Ctrl/⌘+K hızlı arama |
| Müvekkiller | Kişi/şirket kartı, TCKN doğrulama, vekaletname (noter, yevmiye, kapsam, bitiş, taranmış PDF), yenileme hatırlatması, ücret sözleşmeleri, dosyalar |
| Dosyalar | Esas no, mahkeme, taraflar, tür, değer, sorumlu; aşama (ilk derece → istinaf → Yargıtay → icra); zaman sıralı geçmiş; belgeler (sürümlü); süreler; masraf; karşı taraf vekalet ücreti; notlar; **dosya bazlı erişim** (düzenler / görür / göremez) |
| Takvim ve süreler | Aylık takvim (süre/duruşma/hatırlatma renkleri, tatil ve adli tatil işaretleri), "sadece benim dosyalarım"; **süre hesaplayıcı** (HMK 92-93, adli tatil HMK 104 / İYUK 61 / CMK 331, hafta sonu, resmi ve dini bayram, yarım gün arife uyarısı, acele iş) → tek tıkla dosyaya ekle, 3–5 gün önce masaüstü bildirimi |
| Masraf ve tahsilat | Avans/harç/gider avansı/bilirkişi/yol hareketleri, otomatik bakiye, masraf dökümü PDF; aylık / yüzdelik / taksitli / sabit ücret sözleşmeleri, taksit takibi; serbest meslek makbuzu kaydı (KDV ve stopaj dökümü); tahsilat |
| Belgeler | UYAP PDF/UDF sürükle-bırak → mahkeme ve esas no okunur, dosya önerilir → onayla; dilekçe şablonları (.docx, `{muvekkil}` gibi alanlar dosyadan dolar, Word'de açılır, dosyaya sürüm olarak kaydedilir) |
| İcra takibi | İlamlı/ilamsız/kambiyo takipler; kapak hesabı (dönemsel yasal / ticari avans / sözleşmesel faiz, masraflar dosya kayıtlarından, tahsilatlar önce masraf ve faize mahsup), PDF; haciz işlemleri ve satış talebi süresi (İİK 106, 1 yıl) hatırlatması |
| Raporlar | Yaklaşan süreler, açık dosyalar, tahsil edilmemiş alacaklar, müvekkil bazında gelir; CSV/PDF |
| İşlem kaydı | Kim hangi dosyayı açtı / neyi ekledi-değiştirdi-sildi / ne dışa aktardı (yalnızca ortaklar görür, değiştirilemez) |
| Ayarlar | Hesabım (şifre), kullanıcılar ve roller, dosya yetkileri (yönetici), tatil tablosu, süre türleri, faiz oranları, yedek alma |

### Spesifikasyona ek olarak eklenenler
- Ekran kilidi (hareketsizlikte), hızlı arama (Ctrl/⌘+K), canlı güncelleme (başka kullanıcının değişikliği anında yansır)
- Ceza (CMK) ve idari yargı (İYUK) süreleri, düzenlenebilir süre türü ve tatil tabloları
- Geciken (yapıldı işaretlenmemiş) süre uyarısı, eksi avans uyarısı, vadesi 30 günü geçen alacak uyarısı
- Karşı taraf vekalet ücreti takibi, e-SMM için KDV/stopaj dökümü
- Belge sürümleri, şablondan üretilen dilekçenin dosyaya otomatik kaydı
- Takip açılınca ödeme emri tebliğ kontrolü hatırlatması
- Tam veri yedeği (JSON) ve rapor CSV dışa aktarımı — işlem kaydına yazılır
- Otomatik güncelleme: uygulama açılışta (ve 4 saatte bir) GitHub Releases'teki yeni sürümü denetler, arka planda indirir; kenar çubuğunda "Yeniden başlat ve güncelle" çıkar. Ayarlar → Hesap'ta "Güncellemeleri denetle" düğmesi vardır.
- Kullanıcılar ve yetkiler (yönetici): kullanıcı ekle / düzenle / sil, rol ve şifre değiştir, kişiye göre ya da dosyaya göre "Düzenler / Yalnızca görür / Göremez" yetkisi
- Silme: müvekkil (dosyası yoksa), dosya (esas no yazılarak onaylanır, yalnızca ortak), belge, masraf, tahsilat, takvim kaydı, icra takibi, haciz, vekaletname
- Tahsilat kalemi, masraf türü ve takvim türü listeden seçilebilir ya da elle yazılabilir; dosyalar 15'erli sayfalanır ve açılış tarihine göre süzülür

## Kurulum (gerçek kullanım)

### 1. Supabase
1. https://supabase.com → yeni proje, bölge **Frankfurt (eu-central-1)**. Günlük otomatik yedek için **Pro** plan önerilir (ücretsiz planda yedek yok).
2. SQL Editor'de `supabase/migrations/0001_init.sql` dosyasını çalıştırın.
3. Authentication → Providers → Email: "Confirm email" kapalı olabilir (kullanıcıları yönetici oluşturur). Authentication → Rate limits'i varsayılan bırakın.
4. Kullanıcı yönetimi fonksiyonunu yükleyin:
   ```bash
   npx supabase login
   npx supabase link --project-ref <proje-ref>
   npx supabase secrets set LOGIN_DOMAIN=mass-hukuk.local
   npx supabase functions deploy admin-users
   ```
5. İlk yönetici: `supabase/bootstrap_admin.sql` içindeki adımları izleyin. Diğer kullanıcıları uygulamadan (Kullanıcılar ve yetkiler) ekleyin.
6. Ayarlar → Faiz oranları'na TCMB **ticari avans faizi** dönemlerini girin; Ayarlar → Tatiller'de gelecek yılın bayram tarihlerini kontrol edin.

### 2. Yerel çalıştırma
`.env.example` → `.env` kopyalayın, `VITE_SUPABASE_URL` ve `VITE_SUPABASE_ANON_KEY` değerlerini girin, `npm run dev`.

### 3. Kurulum dosyaları (GitHub Actions — Mac gerekmez)
1. Bu klasörü bir GitHub deposuna gönderin.
2. Depo → Settings → Secrets and variables → Actions: `SUPABASE_URL`, `SUPABASE_ANON_KEY` ekleyin.
3. `main`'e her gönderimde test + derleme çalışır; `.dmg` ve `.exe` dosyaları ilgili çalıştırmanın **Artifacts** bölümünden indirilir.
4. Sürüm yayınlamak: `main` dalına her push'ta GitHub Actions sürümü `0.2.<çalışma no>` yapar, Mac ve Windows paketlerini derler ve GitHub Releases'e yayınlar. Kurulu uygulamalar açılışta yeni sürümü görür, indirir ve tek tıkla kurar; her seferinde baştan kurmak gerekmez. Otomatik güncelleme için depo herkese açık olmalıdır (özel depoda uygulamaya okuma token'ı gerekir). Mac'te otomatik güncelleme için uygulama **Uygulamalar (Applications)** klasöründe olmalıdır.

**macOS imzalama:** İmzasız `.dmg` ilk açılışta Gatekeeper uyarısı verir (Sağ tık → Aç, ya da Sistem Ayarları → Gizlilik ve Güvenlik → "Yine de aç"). Uyarısız dağıtım için Apple Developer hesabı (yıllık 99 $) ve `MAC_CERT_P12_BASE64`, `MAC_CERT_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` secret'ları gerekir. Windows'ta imzasız kurulum SmartScreen uyarısı verir ("Ek bilgi → Yine de çalıştır").

## Güvenlik ve KVKK
- Her tabloda RLS açık. Dosya ve bağlı tüm kayıtlar (geçmiş, belgeler, süreler, masraflar, icra) yalnızca `case_access` tablosunda yetkisi olan kullanıcıya döner; yazma için "düzenler" yetkisi gerekir. Belge dosyaları da (Storage) aynı kuralla korunur. Uygulama kurcalansa bile anon anahtarla başka dosyanın verisi okunamaz.
- Ücret sözleşmeleri ve faturalar yalnızca ortak ve avukat rolüne açıktır.
- Yönetici tüm dosyaların yalnızca künyesini (mahkeme, esas no, müvekkil) görür; içeriğe erişim için kendisine yetki vermesi gerekir ve bu da kayda geçer.
- Servis anahtarı (service_role) yalnızca Edge Function'da durur; uygulamaya gömülmez.
- İşlem kaydı veritabanı tetikleyicileriyle tutulur; istemci yazamaz veya silemez.
- Giriş kilidi: 5 hatalı denemede kullanıcı 15 dk kilitlenir ve kilit süresince RLS tüm veriye erişimi keser. Not: Kilit sayacı uygulama üzerinden yapılan girişlerde işler; Supabase Auth API'sine doğrudan yapılan denemeleri Supabase'in kendi hız sınırı korur.
- Bağlantı TLS ile şifreli; Supabase veriyi diskte şifreli saklar.

## Bilinen sınırlar
- UYAP resmi bir arayüz sunmadığı için evrak elle indirilip bırakılır. Taranmış (metin içermeyen) PDF'lerde esas no okunamaz → "Elle seçin".
- Süre hesabı öneridir; bayram tarihleri her yıl Diyanet takviminden doğrulanmalıdır (2025–2027 hazır).
- Vekalet ücreti (AAÜT) kapak hesabına elle girilir.
- e-SMM makbuzu GİB portalında düzenlenir; uygulama numarasını ve tahsilatı kaydeder.

## Geliştirme
```bash
npm run typecheck   # TypeScript
npm test            # süre hesabı, faiz/kapak hesabı, UYAP okuma testleri
npm run dist        # bu işletim sistemi için kurulum dosyası
```

Klasörler: `src/main` (Electron ana süreç), `src/renderer` (arayüz), `src/renderer/lib` (iş mantığı: `deadlines.ts`, `interest.ts`, `uyap.ts`, `templates.ts`, `supabaseBackend.ts`, `demoBackend.ts`), `supabase/` (şema, RLS, Edge Function).
