# Gelir Gider

Kişisel, tek kullanıcılı, internetsiz çalışan TL gelir-gider uygulaması (iOS). Expo (React Native) + TypeScript + SQLite.

Kapsam ve kararlar için dokümana bak: "Gelir-gider uygulaması: kapsam ve teknik plan".

## Durum

**Faz 0 tamam:** proje iskeleti, 5 sekme (Ana, Kalemler, Ekle, Kartlar, Ayarlar), SQLite şeması, migration mekanizması ve başlangıç verisi (kartlar, limitler, kategoriler, bilinen ekstre tarihleri, okul taksidi).

**Faz 1 sürüyor.** Çalışanlar:

- **Ekle:** hızlı kalem girişi (tutar, gelir/gider, kaynak, kategori, tarih, taksit, açıklama). Kart seçilince harcamanın hangi ekstreye düştüğünü ve son ödeme tarihini gösterir.
- **Kalemler:** ay seçici, kalem listesi. Kaleme dokunarak düzenle veya sil.
- **Ana:** Nakit akışı / Harcama anahtarı, ay özeti (gelir, gider, net) ve o ayın satırları.
- **Kartlar:** kart başına gerçek limit, güncel kullanılan limit, doluluk yüzdesi ve kişisel limitler (düzenlenebilir). 4 aylık ekstre takvimi: gerçek kesim ve son ödeme tarihini gir, girmediğin ay tahmini kalır. "Tahmine dön" ile girişi geri alırsın.
- **Hesaplar:** ekstre, taksit ve iki görünüm `src/domain/` altında, testlerle doğrulandı.

Sırada: kaynak/kategori yönetimi, tekrarlayan kalemler, kalem listesinde filtre, CSV/JSON dışa aktarma ve geri yükleme.

Bilinen davranış: Kalemler'den düzenlemeye geçip kaydetmeden başka sekmeye gidersen Ekle sekmesi düzenleme modunda kalır. "Vazgeç" ile çıkılır.

## Windows'ta çalıştırma

1. [Node.js LTS](https://nodejs.org) kur (Node 20.19 veya üstü). VS Code'da proje klasörünü aç.
2. Terminalde (VS Code içinde `Ctrl+ö`):

   ```
   npm install
   npx expo start
   ```

3. iPhone'daki **Expo Go** uygulamasıyla terminaldeki QR kodu okut (Kamera uygulaması da olur).
   Telefon ve bilgisayar **aynı Wi-Fi ağında** olmalı. Bağlanmazsa `npx expo start --tunnel` dene.
4. Uygulama açılınca Ana sekmesinde "Şema sürümü: 1, Kaynak: 6, Kategori: 23, Kalem: 1, Ekstre kaydı: 6" görmelisin.

Başlangıç verisi yalnızca ilk açılışta yüklenir. Girdiğin kalemler de aynı veritabanında durur. Faz 0'da veri henüz önemli olmadığı için, veritabanını sıfırlamak istersen Expo Go'yu telefondan silip yeniden kurman yeterli olur. İleride bunun için Ayarlar'a bir sıfırlama düğmesi koyarız.

## Komutlar

| Komut | Ne yapar |
| --- | --- |
| `npx expo start` | Geliştirme sunucusunu başlatır |
| `npm run typecheck` | TypeScript tip kontrolü |
| `npm test` | Ekstre, taksit ve görünüm hesaplarının birim testleri (telefon gerekmez) |
| `npm run verify-db` | Şemayı ve başlangıç verisini bilgisayarda gerçek bir SQLite'ta çalıştırıp doğrular (telefon gerekmez) |

## Proje yapısı

```
src/app/        ekranlar (sekmeler)
src/db/         şema, migration, başlangıç verisi, sorgular
src/domain/     ekstre, taksit ve görünüm hesapları (saf fonksiyonlar) + testleri
src/lib/        yardımcılar (para biçimi)
src/components/ ortak bileşenler
scripts/        doğrulama betikleri
```

## Kurallar

- Tutarlar kuruş cinsinden tam sayı olarak saklanır (53.000 TL = 5300000).
- Tarihler `YYYY-MM-DD`, aylar `YYYY-MM` metnidir.
- Şema değişikliği için `src/db/migrate.ts` içine yeni bir sürüm eklenir, mevcut migration değiştirilmez.
- Yeni Expo paketleri `npx expo install <paket>` ile eklenir (SDK uyumlu sürümü seçer).


## Yedek ve geri yükleme

Ayarlar sekmesinde üç düğme var:

- **Yedek al (JSON):** Tüm veriyi (kalemler, kaynaklar, kategoriler, ekstre tarihleri, ayarlar) tek dosyaya yazar ve paylaşım ekranını açar. "Dosyalara Kaydet" ile iCloud Drive'a ya da AirDrop ile bilgisayara gönderebilirsin.
- **Kalemleri CSV olarak ver:** Excel'de (Türkçe) doğrudan açılır. Ayraç `;`, ondalık `,`.
- **Yedekten geri yükle:** JSON yedeğini seçersin, özet gösterilir, onaylarsan telefondaki tüm veri yedekle değiştirilir. İşlem tek parçadır: dosya bozuksa hiçbir şey değişmez.

Kod: `src/db/backup.ts` (testli), `src/lib/backup-io.ts` (dosya ve paylaşım).

## Kategoriler ve kaynaklar

Ayarlar sekmesinden yönetilir (`src/db/manage.ts`, testli):

- **Kategoriler:** ekle, yeniden adlandır, sil. Kullanılan kategori silinirken kalemleri başka bir kategoriye taşırsın. Gelir ve gider için en az bir kategori kalır.
- **Kaynaklar:** kart, taksit planı veya nakit ekle. Kartlarda kesim günü (ya da ayın son günü) ve son ödeme farkı, taksit planında vade günü düzenlenir. Kalemi olan kaynak silinemez; pasif yapılır (formlarda ve Kartlar sekmesinde gizlenir, geçmiş kalemler durur). Son nakit kaynak kaldırılamaz.

## Tekrarlayan kalemler

Ayarlar > Tekrarlayan kalemler. Kural (ad, tutar, kaynak, kategori, ayın günü, başlangıç, isteğe bağlı bitiş) ayda bir kalem üretir. Üretim uygulama açılırken ve Ana/Kalemler sekmelerine girildiğinde çalışır, başlangıçtan 12 ay ilerisine kadar (bitiş tarihi varsa ona kadar) eksik ayları ekler, böylece gelecek aylar da görünür (`src/db/recurring.ts`, testli).

- Üretilen kalem sıradan bir kalemdir; düzenlenir ya da silinir. Silinen ay yeniden üretilmez.
- Kuralı güncellersen tarihi gelmemiş kalemler de yeni değerleri alır, geçmişe dokunulmaz.
- Kuralı silersen bu ayın ve sonraki ayların, elle değiştirilmemiş kalemleri de silinir; geçmiş aylar kalır.
- Şema sürümü 2'ye çıktı (`recurring_ay` alanı, `recurring_skip` tablosu). Mevcut veri otomatik taşınır; sürüm 1'deki yedekler de geri yüklenebilir.

## Kalem süzgeci

Kalemler sekmesinde "Süzgeç" düğmesi: gelir/gider, birden çok kaynak, birden çok kategori ve metin araması (açıklama, kategori ve kaynak adında). Seçili ay içinde çalışır; süzgeç açıkken kalem sayısı ve toplamlar görünür (`src/domain/filter.ts`, testli).

## Kart uyarıları (K1-K5)

Kod: `src/domain/alerts.ts` (kurallar), `src/db/alerts.ts` (alert_state ile "bir kez göster"), `src/lib/alert-ui.ts` (pencere). Hepsi testli.

- K1-K3: güncel kullanılan limit, gerçek limitin %80 / %90 / %100'üne ulaştı (eşikler `settings` tablosunda). K4: bu ayki kart harcaması kişisel aylık limiti aştı. K5: kullanılan limit kişisel borç limitini aştı.
- Uyarılar şu anlarda hesaplanır: Ana sekmesine girince, kalem kaydedilince, Kartlar'da limitler kaydedilince. Arka planda çalışan bir şey yok.
- Ana sekmesindeki "Uyarılar" kartı geçerli olan uyarıları listeler (aynı kartta K1-K3'ten yalnızca en yükseği). İlk kez ulaşılan eşik ayrıca bir pencerede gösterilir; oran eşiğin altına inip yeniden çıkmadıkça tekrar gösterilmez.
- Güncel kullanılan limit 7 günden eskiyse Ana'da küçük bir hatırlatma çıkar.

## Görünüm (açık/koyu) ve sekme çubuğu

- Ayarlar > Görünüm: Sistem / Açık / Koyu. Tercih `settings.tema` alanında saklanır (şema sürümü 3) ve yedeğe girer.
- Ekranların kaydırma alanı alt sekme çubuğunun üstünde biter (`src/components/screen.tsx`). Çubuğun yüksekliği `src/constants/theme.ts` içindeki `TabBarHeight` (güvenli alan hariç) ile ayarlanır; telefonda boşluk fazla ya da az görünürse bu sayıyı değiştir.

## Tekrarlayan kural güncellemesi

Kuralı kaydedince, kuraldan üretilmiş ve elle değiştirilmemiş kalemler yeni değerleri alır: bu ay ve sonrası (isteğe bağlı olarak "Geçmiş aylara da uygula" ile tüm aylar). Yeni başlangıç/bitiş dışında kalanlar silinir.

## Kartlar ekranı

Her kart varsayılan olarak kapalı gelir: ad, doluluk yüzdesi, kullanılan tutar, doluluk çubuğu ve sıradaki son ödeme tarihi görünür. Karta dokununca açılır; içinde "Limitler" ve "Ekstre takvimi" bölümleri ayrı ayrı açılıp kapanır.

## Bildirimler (K6, K7)

Ayarlar > Bildirimler. Yerel bildirimlerdir (sunucu yok); Expo Go'da çalışır.

- **K6:** Kartların son ödeme tarihinden (gerçek ya da tahmini) ve okul taksidinin her vadesinden N gün önce, seçilen saatte hatırlatır (varsayılan 3 gün önce, 10:00). Gövdede kartın adı ve tarih yazar; taksitte tutar da yazar.
- **K7:** Her ayın 1'inde seçilen saatte "yedek al" hatırlatması.
- İzni Ayarlar'daki düğmeyle verirsin. "Deneme bildirimi gönder" 5 saniye sonra bir bildirim gösterir.
- Plan şu anlarda yeniden kurulur: Ana sekmesine girince, kalem kaydedince, Kartlar'da değişiklik yapınca, bildirim ayarı değişince, yedekten geri yükleyince. Bekleyen bildirimler silinip güncel plana göre yazılır. iOS en fazla 64 bekleyen bildirim tutar; en yakın 60'ı kurulur.
- Mantık: `src/domain/reminders.ts` (testli), toplama: `src/db/reminders.ts` (testli), kurma: `src/lib/notifications.ts` (cihazda).
- Uygulamayı uzun süre hiç açmazsan kurulu bildirimler biter; açınca yenilenir.

### Bildirimleri kapatma
Ayarlar > Bildirimler: "Tüm bildirimleri kapat ve sil" düğmesi K6 ve K7'yi kapatır, bekleyen bildirimlerin hepsini iptal eder. "Tüm bildirimleri aç" geri açar. iOS izninin kendisi uygulamadan geri alınamaz; "iPhone bildirim ayarlarını aç" düğmesi ilgili sayfaya götürür.

### Analiz (Faz 3)
Ana ekranın üstündeki "Analiz" kartından açılır (sekme çubuğunun üstüne ayrı bir sayfa olarak biner; ‹ Ana ile ya da sağa kaydırarak dönülür). Harcama görünümü üzerinden hesaplanır:
özet (gelir, harcama, tasarruf oranı, geçen aya göre değişim), aylık trend (son 6/12 ay), kategori dağılımı
(geçen ayla karşılaştırmalı), aylık ortalama (3/6/12 ay; içinde bulunulan ay dahil değil), yıllık karşılaştırma
(Ocak'tan seçili aya, geçen yılın aynı dönemiyle). Grafikler ek kütüphane gerektirmez. Hesaplar `src/domain/analysis.ts`.
