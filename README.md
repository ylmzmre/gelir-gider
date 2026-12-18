# Gelir Gider

Kişisel, tek kullanıcılı, internetsiz çalışan TL gelir-gider uygulaması (iOS). Expo (React Native) + TypeScript + SQLite.

Kapsam ve kararlar için dokümana bak: "Gelir-gider uygulaması: kapsam ve teknik plan".

## Durum

**Faz 0 tamam:** proje iskeleti, 5 sekme (Ana, Kalemler, Ekle, Kartlar, Ayarlar), SQLite şeması, migration mekanizması ve başlangıç verisi (kartlar, limitler, kategoriler, bilinen ekstre tarihleri, okul taksidi).

**Faz 1 başladı:** ekstre, taksit ve iki görünümün (harcama / nakit akışı) hesapları `src/domain/` altında yazıldı ve 22 testle doğrulandı. Henüz ekrana bağlanmadı.

**Sırada:** kalem ekleme/düzenleme ekranı, ay özeti, ekstre takvimi girişi, CSV/JSON dışa aktarma.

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

Başlangıç verisi yalnızca ilk açılışta yüklenir. Faz 0'da veri henüz önemli olmadığı için, veritabanını sıfırlamak istersen Expo Go'yu telefondan silip yeniden kurman yeterli olur. İleride bunun için Ayarlar'a bir sıfırlama düğmesi koyarız.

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
