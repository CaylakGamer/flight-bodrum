export const AIRPORTS = {
    BJV: {
        name: 'Milas-Bodrum',
        fr24Code: 'bjv',
        tavUrl: 'https://milas-bodrumairport.com/Home/getCurrentFlights?flightLeg=ARR',
        domesticPrefix: 'LT',
        enabled: true
    },
    // Şablon: yeni meydan eklerken bu yapıyı kopyala, tavUrl'i doldur ve enabled: true yap
    ADB: {
        name: 'İzmir Adnan Menderes',
        fr24Code: 'adb',
        tavUrl: '',
        domesticPrefix: 'LT',
        enabled: false
    }
};

export function getAirportConfig(code) {
    if (!code) return AIRPORTS.BJV;
    const cfg = AIRPORTS[String(code).trim().toUpperCase()];
    if (!cfg || cfg.enabled !== true) return null;
    return cfg;
}
