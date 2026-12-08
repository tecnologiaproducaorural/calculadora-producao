/* Funciona sem internet e se atualiza sozinho.
   A cada publicação, a montagem (ferramentas/montar.js) escreve aqui a versão e a lista de arquivos. Como este arquivo
   muda, o celular percebe a versão nova, baixa tudo de novo e passa a usar a versão nova (app.js recarrega a tela). */
'use strict';
var VERSAO = '__VERSAO__';
var ARQUIVOS = __ARQUIVOS__;
var CACHE = 'calc-producao-' + VERSAO;

self.addEventListener('install', function (ev) {
  ev.waitUntil(
    caches.open(CACHE).then(function (c) {
      // cache: 'reload' = busca na internet, não em cópia antiga do navegador
      return c.addAll(ARQUIVOS.map(function (u) { return new Request(u, { cache: 'reload' }); }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (ev) {
  ev.waitUntil(
    caches.keys().then(function (ks) {
      return Promise.all(ks.filter(function (k) { return k.indexOf('calc-producao-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (ev) {
  var req = ev.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    // abrir o aplicativo: usa a cópia guardada (abre na hora, com ou sem internet)
    ev.respondWith(caches.open(CACHE).then(function (c) {
      return c.match('./index.html').then(function (r) { return r || fetch(req); });
    }).catch(function () { return fetch(req); }));
    return;
  }
  ev.respondWith(caches.open(CACHE).then(function (c) {
    return c.match(req, { ignoreSearch: true }).then(function (r) { return r || fetch(req); });
  }));
});
