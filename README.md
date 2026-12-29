# Tarif Defteri

Mutfakta, telefondan kullanmak için kişisel tarif uygulaması. Tarifin pişirme adımlarının yanında "fasulyeyi akşamdan ıslat" gibi ön hazırlıklarını da saklar.

**Şu an: 5. faz.** Yemek planlama ve alışveriş listesi, mutfak envanteri, linkten, metinden ve ekran görüntüsünden AI ile tarif alma, eldeki malzemelere göre tarif bulma, tarif ekleme ve düzenleme, arama ve etiketler, porsiyon ölçekleme, ölçü dönüşümü, zamanlayıcılar, pişirme modu, JSON yedek. AI ile uyarlama ve ortak kullanım sonraki fazlarda.

## Bilgisayarda çalıştırma

Node.js 24 gerekir.

```sh
npm install
npm run dev
```

AI ile içe aktarmayı yerelde denemek için proje köküne `.env.local` dosyası koy ve içine `ANTHROPIC_API_KEY=...` yaz. Bu dosya GitHub'a gitmez. Anahtar yoksa uygulamanın kalanı yine çalışır.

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
4. AI ile içe aktarma için https://platform.claude.com adresinden bir API anahtarı al ve `ANTHROPIC_API_KEY` adıyla ekle. Claude aboneliğinden ayrı ücretlendirilir.
5. **Deployments** bölümünden son yayını **Redeploy** ile yenile, çünkü yeni ayarlar ancak yeni yayında geçerli olur. Tablolar ilk açılışta kendiliğinden kurulur.
6. Adresi telefonda aç ve ana ekrana ekle:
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
- **İçe aktar:** Bir tarifin linkini ya da metnini yapıştır veya ekran görüntülerini seç. AI tarifi Türkçeye çevirip forma doldurur, sen kontrol edip kaydedersin. Kaynak link notlara eklenir. Instagram gönderileri linkten okunamaz, açıklamanın ekran görüntüsünü kullan.
- **Claude'dan tarif alma:** Claude'un tarif kartını paylaştığı artifact'in içeriğini kopyala, **İçe aktar** ekranında **Panodan yapıştır**'a dokun. Bu yol AI kullanmaz. claude.ai otomatik erişime kapalı olduğu için içerik yalnızca linkten çekilemez.
- **Etiketler:** Hazır etiketler iki grupta durur: tür (çorba, salata, tatlı...) ve ana malzeme (tavuk, balık, sebze...). Kendi etiketlerini de yazabilirsin. Filtrede aynı gruptan seçilenlerin herhangi biri, farklı gruplardan seçilenlerin hepsi aranır. Liste `shared/tags.ts` dosyasında.
- **Mutfağım:** Evdekileri "2 süt, yarım kilo kıyma" gibi yaz ya da telefonun mikrofonuyla söyle. Market fişinin, sipariş ekranının veya aldıklarının fotoğrafını da seçebilirsin; AI listeyi çıkarır, sen kontrol edip eklersin. Miktar yazmak zorunlu değil. Aynı ürün yeniden eklenince miktarlar toplanır.
- **Pişirdim, mutfaktan düş:** Tarifin altında ve pişirme modunun sonunda çıkar. Seçili porsiyona göre ne kalacağını gösterir, onaylayınca mutfağı günceller. "2 soğan" ile "1 kg soğan" gibi farklı ölçülerde ortalama ağırlık kullanılır ve `≈` ile gösterilir. Hesaplanamayanlarda "Bitti" ya da "Hâlâ var" seçersin.
- **Ne pişirsem?:** Tarifleri mutfağındakilere göre en az eksikten başlayarak sıralar, miktarı yetmeyebilecekleri de yazar. Mutlaka kullanmak istediğin malzemeleri eklersen yalnızca onları kullanan tarifler kalır. "Evde hep var" listesindekiler (başta su, tuz, karabiber) eksik sayılmaz. Mutfak bütün cihazlarda ortaktır, bu ekrandaki seçimlerin ise yalnızca o cihazda saklanır. Yanlış eşleşen bir malzeme görürsen kurallar `shared/matching.ts` dosyasında.
- **Yarın ne yesem?:** Önceden hazırlık isteyen tarifleri başa alır, eksikleri ve en geç başlama saatini gösterir. **Planla** deyince yemek ana ekranda görünür. Başlama saati adım sürelerinin toplamından hesaplanır, süresi yazmayan adım 5 dakika sayılır.
- **Alışveriş:** Planlanan yemeklerin eksikleri mutfağa bakılarak hesaplanır; planı iptal edince ya da malzeme mutfağa girince liste kendiliğinden düzelir. Kendi eklediklerin ayrı durur. Aldıklarını işaretleyip tek seferde mutfağa eklersin. İşaretler yalnızca o cihazda saklanır.
- **Yedek:** Ayarlar > Yedekle. Arada bir indirip sakla. Yedekte yalnızca tarifler var; mutfak, plan ve alışveriş listesi yok.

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

### AI maliyeti

Her içe aktarma ve fiş okuma tek bir Claude Haiku 5.5 isteğidir. Maliyeti düşük tutmak için:

- Tarif siteleri tarifi çoğunlukla arama motorları için yapılandırılmış veri olarak da yayımlar. Varsa yalnızca o, yoksa sayfanın görünen metni gönderilir.
- Görüntüler yüklenmeden önce telefonda küçültülür.
- Model en düşük düşünme düzeyinde çalışır ve kısa bir formatta yanıt verir.
- JSON, Claude tarifleri ve Mutfağım'a yazdıkların AI'a hiç gitmez.

Her isteğin token sayısı ve tahmini tutarı sunucu günlüğüne yazılır (Vercel > Logs, "AI import"). Model ve fiyatlar `server/extract.ts` dosyasında.

## Bilinen sınırlar

- Telefon kilitliyken veya başka bir uygulamadayken zamanlayıcının sesi gecikebilir ya da çalmayabilir. Süre yine doğru ilerler. Pişirme modu ekranı açık tutar.
- iPhone sessizdeyken zamanlayıcının sesi duyulmayabilir.
- İnternet yokken tarifler okunur, ama kaydedilemez. Yazdıkların telefonda taslak olarak kalır.
- Uygulama bildirim göndermez. Hazırlığa başlama saatini ana ekranda görürsün.

## Yol haritası

1. **Tarif defteri** (tamamlandı)
2. **"Şu malzemeleri kullan"** (tamamlandı)
3. **AI ile içe aktarma** (tamamlandı)
4. **Mutfak envanteri** (tamamlandı)
5. **"Yarın ne yesem?"** (tamamlandı)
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
