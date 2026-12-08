/* MIRAI — offline cache. Bump VERSION whenever any file below changes. */
var VERSION = 'mirai-v4';
var SHELL = [
    './', './index.html', './manifest.json', './css/app.css?v=4', './images/icon.svg',
    './js/config.js?v=4', './js/license.js?v=4', './js/brand.js?v=4', './js/store.js?v=4', './js/ui.js?v=4', './js/print.js?v=4', './js/app.js?v=4',
    './js/views/dashboard.js?v=4', './js/views/pos.js?v=4', './js/views/transactions.js?v=4', './js/views/products.js?v=4',
    './js/views/inventory.js?v=4', './js/views/expenses.js?v=4', './js/views/cash.js?v=4', './js/views/reports.js?v=4',
    './js/views/users.js?v=4', './js/views/settings.js?v=4'
];
self.addEventListener('install', function (e) {
    e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
    e.waitUntil(caches.keys().then(function (keys) {
        return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); }));
});
// Cache first: the app never needs the network once installed.
self.addEventListener('fetch', function (e) {
    if (e.request.method !== 'GET') return;
    e.respondWith(caches.match(e.request).then(function (hit) {
        return hit || fetch(e.request).then(function (res) {
            if (res && res.ok && new URL(e.request.url).origin === location.origin) {
                var copy = res.clone();
                caches.open(VERSION).then(function (c) { c.put(e.request, copy); });
            }
            return res;
        }).catch(function () { return caches.match('./index.html'); });
    }));
});
