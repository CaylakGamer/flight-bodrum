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
- `package.json`: Vercel fonksiyonlarının ESM (`"type": "module"`) olarak çalışmasını sağlar.
- `lib/airports.js`: Havalimanı yapılandırma haritası (`AIRPORTS`) ve `getAirportConfig(code)` yardımcısı (BJV aktif, ADB `enabled: false` şablon).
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
- **Adım 2A (Backend - `api/getFlights.js`):** `lib/airports.js` üzerinden `airport`/`scope` parametreleri, `normalizeFlightNo` ile tam TAV↔FR24 eşleştirmesi (gevşek `.includes()` kaldırıldı), `Europe/Istanbul` saat dilimli tarih, Vercel Edge `Cache-Control` başlıkları (tam veri 120/60, `tavOnly` 25/15, hata `no-store`), `tavOnly` yanıtına `flightNo` eklendi; declare edilmemiş `filteredFlights` hatası düzeltildi.

### Sıradaki Adımlar
- **Adım 3 (Kış Dönemi Test Modu):** `?mock=true` simülasyon senaryoları ve isteğe bağlı İç Hat / Dış Hat geçişi.
- **Adım 4 (Arayüz & PWA - `index.html`, `sw.js`):** Saniyelik döngüde sadece sayaç metinlerini güncelleme, iptal uçuşların `localStorage`'dan temizlenmesi, `sw.js` app-shell önbelleklemesi.