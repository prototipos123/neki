importScripts('./avisos-sistema.js?v=1');
self.addEventListener('push', event => {
  if (!event.data) return;
  let data;
  try { data = event.data.json(); } catch (err) { return; }
  var msg = data && data.message;
  if (msg && (msg.message || msg.title)) {
    event.waitUntil(self.registration.showNotification(msg.title || 'Nequi', {
      body: msg.message || '',
      lang: 'es-CO',
      icon: './icon-192.png',
      badge: './icon-192.png',
      tag: msg.id || ('aviso-' + (msg.time || Date.now()))
    }));
    return;
  }
  if (data && data.group) event.waitUntil(self.avisosSistema.receive(self.registration, data));
});
/* Service worker: guarda la app para abrirla sin conexión y sirve actualizaciones OTA descargadas desde commits. */
var C='nequi-v42',OTA='nequi-ota-current',FILES=['./','./index.html','./binance.html','./demo/styles.css','./demo/sim.js','./demo/state.js','./demo/market.js','./demo/charts.js','./demo/ai.js','./demo/icons.js','./demo/app.js','./laboratorio.html','./receipt-city.webp','./conexion-pruebas.js?v=20','./avisos-sistema.js?v=1','./notificaciones.js?v=8','./enlace-internet.js?v=3','./acceso-remoto.js?v=3','./actualizaciones.js?v=3','./version.json','./manifest.webmanifest','./icon-192.png','./icon-512.png','./icon-maskable-512.png','./apple-touch-icon.png'];
self.addEventListener('install',function(e){e.waitUntil(caches.open(C).then(function(c){return c.addAll(FILES)}).then(function(){return self.skipWaiting()}))});
self.addEventListener('activate',function(e){e.waitUntil(caches.keys().then(function(k){return Promise.all(k.filter(function(n){return n.startsWith('nequi-v')&&n!==C}).map(function(n){return caches.delete(n)}))}).then(function(){return self.clients.claim()}))});
self.addEventListener('message',function(e){if(e.data&&e.data.type==='SKIP_WAITING')self.skipWaiting()});
self.addEventListener('fetch',function(e){
  if(e.request.method!=='GET')return;
  var url=new URL(e.request.url);
  if(url.origin!==self.location.origin)return;
  if(url.pathname.startsWith('/api/')||url.pathname.includes('/api/avisos'))return;
  e.respondWith(
    caches.open(OTA).then(function(ota){
      return ota.match(e.request,{ignoreSearch:true});
    }).then(function(otaHit){
      if(otaHit)return otaHit;
      return fetch(e.request).then(function(r){
        if(r&&r.ok){var cp=r.clone();caches.open(C).then(function(c){c.put(e.request,cp)})}
        return r;
      }).catch(function(){return caches.match(e.request,{ignoreSearch:true})});
    })
  );
});
self.addEventListener('notificationclick', function(event) {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({type: 'window', includeUncontrolled: true}).then(function(windows) {
    var start = new URL('./', self.registration.scope);
    var app = windows.find(function(client) {
      var path = new URL(client.url).pathname;
      return path === start.pathname || path === start.pathname + 'index.html';
    });
    return app ? app.focus() : self.clients.openWindow(start.href);
  }));
});
