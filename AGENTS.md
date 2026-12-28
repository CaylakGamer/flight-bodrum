# FLIGHT_BODRUM (BJV Dış Hatlar Geliş PWA)

## 1. IDE & Kota Kuralları
- Sadece kullanıcı mesajında açıkça belirtilen dosyaları oku; tüm repoyu tarama.
- Açıklama, özet veya gereksiz yorum yazmadan yalnızca istenen kod değişikliğini uygula.
- Kullanıcı açıkça onaylamadan otomatik build, deploy veya test komutu çalıştırma.
- Gizli anahtarları (API key vb.) asla koda gömme; daima `process.env` üzerinden oku.
- Dış ağır kütüphane veya gereksiz CDN bağımlılığı ekleme; proje sade Vanilla JS + Vercel Serverless Function olarak kalacak.

## 2. Proje Haritası
- `index.html`: Ana PWA arayüzü, tablo/mobil kart görünümü, geri sayım sayacı, bildirim/alarm yönetimi ve `localStorage` kalıcılığı.
- `api/getFlights.js`: Vercel Serverless Function; TAV ve FlightRadar24 (ScraperAPI) verilerini çekip birleştirir.
- `manifest.json`: PWA uygulama kimliği ve tam ekran ayarları.
- `sw.js`: Service Worker (PWA kurulumu ve önbellekleme).
- `icon.svg`: Uygulama ve bildirim ikonu.
- `.gitignore`: `.env`, `.vercel` ve yerel artıkların Git'e gitmesini engeller.
- `.antigravityignore` / `.kilocodeignore`: Ajan tarama hariç tutma kuralları.
- `AGENTS.md`: Proje hafızası ve ilerleme kaydı.

## 3. Yapılanlar ve İlerleme Kaydı
### Tamamlananlar
- **v3.7 (Mevcut Taban):** TAV + FR24 yedekli veri çekimi, 30/60 sn kotasız TAV hızlı tarama, mobil kart görünümü, vardiya ikonu (19:00–08:00 gece), iniş alarmı ve "KABİNE GEÇİNİZ" uyarısı.
- **Adım 1 (Güvenlik & GitHub Geçişi):** `SCRAPER_API_KEY` değeri `process.env.SCRAPER_API_KEY` ortam değişkenine alındı; `.gitignore`, `.antigravityignore`, `.kilocodeignore` ve `AGENTS.md` oluşturuldu; proje GitHub'a taşınıp Vercel'e bağlandı.

### Sıradaki Adımlar
- **Adım 2 (Backend - `api/getFlights.js`):** TAV/FR24 tam uçuş eşleştirmesi, `Europe/Istanbul` saat dilimi düzeltmesi, Vercel `s-maxage` önbellekleme.
- **Adım 3 (Kış Dönemi Test Modu):** `?mock=true` simülasyon senaryoları ve isteğe bağlı İç Hat / Dış Hat geçişi.
- **Adım 4 (Arayüz & PWA - `index.html`, `sw.js`):** Saniyelik döngüde sadece sayaç metinlerini güncelleme, iptal uçuşların `localStorage`'dan temizlenmesi, `sw.js` app-shell önbelleklemesi.