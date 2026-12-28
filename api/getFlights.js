export default async function handler(req, res) {
    // Tarayıcıdaki CORS hatalarını engeller
    res.setHeader('Access-Control-Allow-Origin', '*');
    
    try {
        const isTavOnly = req.query.tavOnly === 'true';
        const currentTimestamp = Date.now();
        const tavUrl = `https://milas-bodrumairport.com/Home/getCurrentFlights?flightLeg=ARR&_=${currentTimestamp}`;
        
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
            if(!dateStr) return null;
            const parts = dateStr.split(' ');
            if(parts.length < 2) return null;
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
                flightNumOnly: t.flightNumber,
                landedAt: checkLanded(t),
                statusText: t.remark ? (t.remark.remarkTr || "") : ""
            }));
            return res.status(200).json({ mode: 'tav_fast', data: fastUpdates });
        }

        // 2. ADIM: FLIGHTRADAR24 (SCRAPER API) VERİSİNİ GÜVENLİ ŞEKİLDE ÇEK
        // 2. ADIM: FLIGHTRADAR24 (SCRAPER API) VERİSİNİ GÜVENLİ ŞEKİLDE ÇEK
        let fr24Flights = [];
        const SCRAPER_API_KEY = process.env.SCRAPER_API_KEY;
        if (!SCRAPER_API_KEY) {
            console.warn("SCRAPER_API_KEY ortam değişkeni tanımlı değil, FR24 atlanıyor.");
        } else {
            try {
                const targetUrl = 'https://api.flightradar24.com/common/v1/airport.json?code=bjv&plugin[]=schedule&plugin-setting[schedule][mode]=arrivals';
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
        
        if (tavFlights.length > 0) {
            // TAV ENGELLEMEDİYSE: Eski normal çalışma stili
            tavFlights.forEach(tavFlight => {
                const tavFlightNoOnly = tavFlight.flightNumber;
                const tavAirlineIata = tavFlight.airlineIata || "";
                const fullTavFlightNo = tavAirlineIata + tavFlightNoOnly;

                const frFlight = fr24Flights.find(f => {
                    const frNo = f.identification?.number?.default || "";
                    return frNo.includes(tavFlightNoOnly);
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

                if (originCode && !originCode.startsWith("LT")) {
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
                        date: new Date(scheduledTime).toLocaleDateString('tr-TR'),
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
                
                // Sadece dış hatlar (LT ile başlamayanlar)
                if (originCode && !originCode.startsWith("LT")) {
                    let scheduledTime = frFlight.time.scheduled.arrival * 1000;
                    let estimatedTime = frFlight.time.estimated.arrival ? (frFlight.time.estimated.arrival * 1000) : scheduledTime;
                    let landedAt = frFlight.time.real.arrival ? (frFlight.time.real.arrival * 1000) : null;
                    let statusText = frFlight.status.text || "Bilinmiyor";

                    if (landedAt && (!statusText.toUpperCase().includes("İND") && !statusText.toUpperCase().includes("LAND"))) {
                        statusText = "İNDİ";
                    }

                    filteredFlights.push({
                        date: new Date(scheduledTime).toLocaleDateString('tr-TR'),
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

        res.status(200).json({ mode: 'full', data: filteredFlights });

    } catch (error) {
        // En son çare çökme engelleyici: 500 hatası basıp ekranı beyaz bırakmak yerine boş tablo basar.
        console.error("Genel Hata:", error.message);
        res.status(200).json({ mode: 'error', data: [] });
    }
}