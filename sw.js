self.addEventListener('install', (e) => {
    self.skipWaiting();
});

self.addEventListener('activate', (e) => {
    return self.clients.claim();
});

self.addEventListener('fetch', (e) => {
    // Çevrimdışı önbellekleme eklenmedi, sadece PWA kurulumunu tetikler
});