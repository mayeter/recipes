# Tarif Defteri

Mutfakta, telefondan kullanmak için kişisel tarif uygulaması. Tarifin pişirme adımlarının yanında "fasulyeyi akşamdan ıslat" gibi ön hazırlıklarını da saklar.

**Şu an: 2. faz.** Eldeki malzemelere göre tarif bulma, tarif ekleme ve düzenleme, arama ve etiketler, porsiyon ölçekleme, ölçü dönüşümü, zamanlayıcılar, pişirme modu, JSON yedek. AI özellikleri ve mutfak envanteri sonraki fazlarda.

## Bilgisayarda çalıştırma

Node.js 24 gerekir.

```sh
npm install
npm run dev
```

Ardından http://localhost:5173 adresini aç. Yerelde parola sorulmaz. Tarifler proje içindeki `.data` klasöründe durur; bu klasörü silersen yereldeki tariflerin de silinir.

| Komut | Ne yapar |
| --- | --- |
| `npm test` | Otomatik testleri çalıştırır |
| `npm run build` | Tür kontrolü yapar ve yayın sürümünü derler |
| `npm run preview` | Derlenen sürümü yerelde açar |

`dev` ve `preview` aynı veri klasörünü kullanır, ikisini aynı anda çalıştırma.

## Telefona kurma

Önce uygulamayı internete koymak gerekir. Ekranı açık tutma ve çevrimdışı açılma yalnızca HTTPS adreslerinde çalışır.

1. Projeyi GitHub'a gönder. Vercel'de **Add New > Project** ile depoyu seç ve içe aktar. Derleme ayarlarını değiştirmen gerekmez.
2. **Environment Variables** altında `APP_PASSWORD` ekle ve yayınla. En az 12 karakter olmalı. Uygulamaya bu parolayla gireceksin.
3. Projenin **Storage** bölümünden **Neon** (Postgres) ekle ve projeye bağla. `DATABASE_URL` ayarının oluştuğunu kontrol et.
4. **Deployments** bölümünden son yayını **Redeploy** ile yenile, çünkü yeni ayarlar ancak yeni yayında geçerli olur. Tablolar ilk açılışta kendiliğinden kurulur.
5. Adresi telefonda aç ve ana ekrana ekle:
   - iPhone: Safari > Paylaş > Ana Ekrana Ekle
   - Android: Chrome > menü > Ana ekrana ekle

Yereldeki tarifler yayına kendiliğinden geçmez. Ayarlar ekranından yedek indirip yayındaki uygulamada geri yükle.

Sonrasında ana dala gönderilen her değişiklik kendiliğinden yayınlanır.

`APP_PASSWORD` değişip yeniden yayınlanınca bütün cihazlarda oturum kapanır.

## Kullanım

- **Adımda malzeme:** Adım metninin altındaki malzeme düğmesine dokun. Metne `{0002}` gibi bir başvuru eklenir ve tarifte "1 yk zeytinyağı" olarak görünür. Porsiyonla birlikte ölçeklenir.
- **Bölünen malzeme:** Yağın yarısı başta, yarısı sonda gerekiyorsa iki ayrı malzeme satırı ekle.
- **Göz kararı:** Miktarı boş bırak.
- **Miktar yazımı:** `1,5`, `1/2`, `1 1/2` ve `1½` kabul edilir.
- **Claude'dan tarif alma:** Claude'un tarif kartını paylaştığı artifact'in içeriğini kopyala, listede **Yapıştır**'a dokun. Tarif forma dolar, kontrol edip kaydedersin. Artifact linkini yapıştırırsan uygulama içeriği açacağın adresi gösterir. claude.ai otomatik erişime kapalı olduğu için içerik yalnızca linkten çekilemez.
- **Elimdekilerle ne yapabilirim?:** Evdeki malzemeleri seç ya da yaz, tarifler en az eksikten başlayarak sıralanır. "Evde hep var" listesindekiler (başta su, tuz, karabiber) eksik sayılmaz. Miktarlar karşılaştırılmaz. Seçimlerin yalnızca o cihazda saklanır. Yanlış eşleşen bir malzeme görürsen kurallar `shared/matching.ts` dosyasında.
- **Yedek:** Ayarlar > Yedekle. Arada bir indirip sakla.

### Ölçüler

Tarif ekranında "Tarifteki gibi", "Kaşık, bardak" ve "Gram, ml" arasında geçiş yapılır. Kayıtlı tarif değişmez.

| Ölçü | Kabul edilen değer |
| --- | --- |
| yemek kaşığı (yk), tbsp | 15 ml |
| tatlı kaşığı (tk) | 10 ml |
| çay kaşığı (çk), tsp | 5 ml |
| su bardağı | 200 ml |
| çay bardağı | 100 ml |
| cup | 240 ml |
| fl oz | 30 ml |
| oz / lb | 28,35 g / 453,6 g |

Un, şeker, pirinç gibi bilinen malzemelerde hacim grama çevrilir ve yaklaşık olduğu için `≈` ile gösterilir. Diğerleri ml olarak kalır. Değerler `shared/units.ts` dosyasında.

## Bilinen sınırlar

- Telefon kilitliyken veya başka bir uygulamadayken zamanlayıcının sesi gecikebilir ya da çalmayabilir. Süre yine doğru ilerler. Pişirme modu ekranı açık tutar.
- iPhone sessizdeyken zamanlayıcının sesi duyulmayabilir.
- İnternet yokken tarifler okunur, ama kaydedilemez. Yazdıkların telefonda taslak olarak kalır.

## Yol haritası

1. **Tarif defteri** (tamamlandı)
2. **"Şu malzemeleri kullan"** (tamamlandı)
3. **AI ile içe aktarma:** web sayfası, yapıştırılan metin veya ekran görüntüsünü tarife çevirir.
4. **Mutfak envanteri:** fiş fotoğrafı, serbest metin veya elle giriş; "mutfaktakileri kullan" ve pişirince stoktan düşme.
5. **"Yarın ne yesem?":** önceden hazırlık isteyen tarifleri öne çıkarır, evdeki eksikleri yarının alışveriş listesine ekler ve hazırlığa ne zaman başlanacağını söyler.
6. **AI ile uyarlama:** uygun tarif çıkmazsa en yakın tarifi en az değişiklikle uyarlar.
7. **Ortak kullanım:** kişisel hesaplar, ortak envanter, tarif paylaşma.

## Kod yapısı

Arayüz Türkçe, kod İngilizcedir.

| Klasör | İçerik |
| --- | --- |
| `shared/` | Veri modeli, birimler, ölçekleme, zamanlayıcı mantığı |
| `server/` | API (Hono) ve veritabanı |
| `api/` | Vercel giriş noktası |
| `src/` | Arayüz (React) |
| `tests/` | Otomatik testler |

Veritabanı yayında Neon Postgres, yerelde kurulum istemeyen gömülü Postgres'tir (PGlite).
