import { getAirportConfig } from '../lib/airports.js';

export default async function handler(req, res) {
    // Tarayıcıdaki CORS hatalarını engeller
    res.setHeader('Access-Control-Allow-Origin', '*');

    // Boşluk/tire temizleyip büyük harfe çevirir; tam eşleştirme için kullanılır
    const normalizeFlightNo = (s) => (s || '').replace(/[\s-]/g, '').toUpperCase();

    try {
        const isTavOnly = req.query.tavOnly === 'true';
        const airportCode = (req.query.airport || 'BJV').toUpperCase();
        const scope = ['intl', 'dom', 'all'].includes(req.query.scope) ? req.query.scope : 'intl';
        const cfg = getAirportConfig(airportCode);

        if (!cfg) {
            res.setHeader('Cache-Control', 'no-store');
            return res.status(200).json({ mode: 'error', data: [] });
        }

        const currentTimestamp = Date.now();
        const tavUrl = `${cfg.tavUrl}&_=${currentTimestamp}`;

        let tavFlights = [];

        // 1. ADIM: TAV VERİSİNİ GÜVENLİ BİR ŞEKİLDE ÇEK
        try {
            const tavResponse = await fetch(tavUrl, {
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
                    'Accept': 'application/json, text/javascript, */*; q=0.01',
                    'X-Requested-With': 'XMLHttpRequest'
                }
            });

            const tavText = await tavResponse.text();

            // Eğer dönen veri '<' ile başlıyorsa (Yani Cloudflare bot koruması HTML'i geldiyse)
            if (!tavText.trim().startsWith('<')) {
                const tavData = JSON.parse(tavText);
                tavFlights = tavData.data?.flights || [];
            } else {
                console.warn("TAV Sunucusu Vercel'i engelledi (WAF/Cloudflare devrede). Yedek sisteme geçiliyor.");
            }
        } catch (err) {
            console.error("TAV Fetch Hatası:", err.message);
        }

        const parseTavDate = (dateStr) => {
            if (!dateStr) return null;
            const parts = dateStr.split(' ');
            if (parts.length < 2) return null;
            const d = parts[0].split('.');
            const t = parts[1].split(':');
            return Date.UTC(d[2], d[1] - 1, d[0], t[0] - 3, t[1]);
        };

        const checkLanded = (t) => {
            let actual = parseTavDate(t.atad);
            if (!actual && t.remark) {
                const tr = (t.remark.remarkTr || "").trim().toUpperCase();
                const en = (t.remark.remarkEn || "").trim().toUpperCase();
                if (tr === "İNDİ" || tr === "INDI" || en === "LANDED" || en === "ARRIVED") {
                    actual = Date.now();
                }
            }
            return actual;
        };

        // Eğer sadece 30 saniyelik hızlı TAV taraması yapılıyorsa ve TAV çöktüyse boş dön (500 verme)
        if (isTavOnly) {
            const fastUpdates = tavFlights.map(t => ({
                flightNo: normalizeFlightNo((t.airlineIata || '') + (t.flightNumber || '')),
                flightNumOnly: t.flightNumber,
                landedAt: checkLanded(t),
                statusText: t.remark ? (t.remark.remarkTr || "") : ""
            }));
            res.setHeader('Cache-Control', 's-maxage=25, stale-while-revalidate=15');
            return res.status(200).json({ mode: 'tav_fast', data: fastUpdates });
        }

        // 2. ADIM: FLIGHTRADAR24 (SCRAPER API) VERİSİNİ GÜVENLİ ŞEKİLDE ÇEK
        let fr24Flights = [];
        const SCRAPER_API_KEY = process.env.SCRAPER_API_KEY;
        if (!SCRAPER_API_KEY) {
            console.warn("SCRAPER_API_KEY ortam değişkeni tanımlı değil, FR24 atlanıyor.");
        } else {
            try {
                const targetUrl = `https://api.flightradar24.com/common/v1/airport.json?code=${cfg.fr24Code}&plugin[]=schedule&plugin-setting[schedule][mode]=arrivals`;
                const proxyUrl = `https://api.scraperapi.com/?api_key=${SCRAPER_API_KEY}&url=${encodeURIComponent(targetUrl)}&keep_headers=true`;

                const response = await fetch(proxyUrl, { headers: { 'User-Agent': 'Mozilla/5.0' } });
                const frText = await response.text();

                // Aynı JSON crash kontrolü FR24 için de geçerli
                if (!frText.trim().startsWith('<')) {
                    const data = JSON.parse(frText);
                    fr24Flights = data.result?.response?.airport?.pluginData?.schedule?.arrivals?.data?.map(i => i.flight) || [];
                } else {
                    console.warn("FR24 (ScraperAPI) kotaları dolmuş veya HTML döndürüyor.");
                }
            } catch (e) {
                console.warn("FlightRadar24 Hatası:", e.message);
            }
        }

        // 3. ADIM: AKILLI VERİ BİRLEŞTİRME (TAV Çalışıyorsa TAV'ı, Çalışmıyorsa FR24'ü temel al)

        const filteredFlights = [];

        const isDomestic = (icao) => !!(icao && icao.startsWith(cfg.domesticPrefix));
        const inScope = (icao) => {
            if (!icao) return false;
            if (scope === 'all') return true;
            if (scope === 'dom') return isDomestic(icao);
            return !isDomestic(icao);
        };

        if (tavFlights.length > 0) {
            // TAV ENGELLEMEDİYSE: Eski normal çalışma stili
            tavFlights.forEach(tavFlight => {
                const tavFlightNoOnly = tavFlight.flightNumber;
                const fullTavFlightNo = normalizeFlightNo((tavFlight.airlineIata || '') + (tavFlight.flightNumber || ''));

                const frFlight = fr24Flights.find(f => {
                    const frNoDefault = normalizeFlightNo(f.identification?.number?.default);
                    const frNoAlternative = normalizeFlightNo(f.identification?.number?.alternative);
                    return (!!frNoDefault && frNoDefault === fullTavFlightNo) ||
                           (!!frNoAlternative && frNoAlternative === fullTavFlightNo);
                });

                let originCode = "";
                let originCity = "";
                let airlineName = tavFlight.airlineName || "Bilinmiyor";
                let iataLogo = tavFlight.airlineIata || "";

                if (frFlight && frFlight.airport?.origin) {
                    originCode = frFlight.airport.origin.code?.icao || "";
                    originCity = (frFlight.airport.origin.position?.region?.city || "") + " (" + (frFlight.airport.origin.code?.iata || "") + ")";
                    airlineName = frFlight.airline?.name || airlineName;
                    iataLogo = frFlight.airline?.code?.iata || iataLogo;
                } else if (tavFlight.path && tavFlight.path.origin) {
                    originCode = tavFlight.path.origin.originIcao || "";
                    const originIata = tavFlight.path.origin.originIata || "";
                    const originName = tavFlight.path.origin.originTr || "";
                    originCity = originName + (originIata ? ` (${originIata})` : "");
                }

                if (inScope(originCode)) {
                    let scheduledTime, estimatedTime, landedAt, statusText;

                    if (frFlight) {
                        scheduledTime = frFlight.time.scheduled.arrival * 1000;
                        estimatedTime = frFlight.time.estimated.arrival ? (frFlight.time.estimated.arrival * 1000) : scheduledTime;
                        landedAt = frFlight.time.real.arrival ? (frFlight.time.real.arrival * 1000) : checkLanded(tavFlight);
                        statusText = frFlight.status.text;
                    } else {
                        scheduledTime = parseTavDate(tavFlight.stad) || Date.now();
                        estimatedTime = parseTavDate(tavFlight.etad) || scheduledTime;
                        landedAt = checkLanded(tavFlight);
                        statusText = tavFlight.remark ? tavFlight.remark.remarkTr : "Bilinmiyor";
                    }

                    if (landedAt && (!statusText || (!statusText.toUpperCase().includes("İND") && !statusText.toUpperCase().includes("LAND")))) {
                        statusText = "İNDİ";
                    }

                    filteredFlights.push({
                        date: new Date(scheduledTime).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul' }),
                        scheduledTime: scheduledTime,
                        estimatedTime: estimatedTime,
                        origin: originCity,
                        airline: airlineName,
                        iata: iataLogo,
                        flightNo: frFlight ? frFlight.identification.number.default : fullTavFlightNo,
                        flightNumOnly: tavFlightNoOnly,
                        landedAt: landedAt,
                        statusText: statusText
                    });
                }
            });
        }
        else if (fr24Flights.length > 0) {
            // TAV ENGELLENDİYSE YEDEK PLAN: Sadece FR24 Radarı ile siteyi ayakta tut
            fr24Flights.forEach(frFlight => {
                let originCode = frFlight.airport?.origin?.code?.icao || "";
                let originCity = (frFlight.airport?.origin?.position?.region?.city || "") + " (" + (frFlight.airport?.origin?.code?.iata || "") + ")";
                let airlineName = frFlight.airline?.name || "Bilinmiyor";
                let iataLogo = frFlight.airline?.code?.iata || "";
                let flightNo = frFlight.identification?.number?.default || "";
                let flightNumOnly = flightNo.replace(/^[A-Za-z]+/, "");

                if (inScope(originCode)) {
                    let scheduledTime = frFlight.time.scheduled.arrival * 1000;
                    let estimatedTime = frFlight.time.estimated.arrival ? (frFlight.time.estimated.arrival * 1000) : scheduledTime;
                    let landedAt = frFlight.time.real.arrival ? (frFlight.time.real.arrival * 1000) : null;
                    let statusText = frFlight.status.text || "Bilinmiyor";

                    if (landedAt && (!statusText.toUpperCase().includes("İND") && !statusText.toUpperCase().includes("LAND"))) {
                        statusText = "İNDİ";
                    }

                    filteredFlights.push({
                        date: new Date(scheduledTime).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul' }),
                        scheduledTime: scheduledTime,
                        estimatedTime: estimatedTime,
                        origin: originCity,
                        airline: airlineName,
                        iata: iataLogo,
                        flightNo: flightNo,
                        flightNumOnly: flightNumOnly,
                        landedAt: landedAt,
                        statusText: statusText
                    });
                }
            });
        }

        res.setHeader('Cache-Control', 's-maxage=120, stale-while-revalidate=60');
        res.status(200).json({ mode: 'full', data: filteredFlights });

    } catch (error) {
        // En son çare çökme engelleyici: 500 hatası basıp ekranı beyaz bırakmak yerine boş tablo basar.
        console.error("Genel Hata:", error.message);
        res.setHeader('Cache-Control', 'no-store');
        res.status(200).json({ mode: 'error', data: [] });
    }
}
