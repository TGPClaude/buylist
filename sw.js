// Maintenance: takes over from any installed version at once, clears its saved copy and reloads open apps onto the maintenance page.
// Everything else comes from the network, so when the real app is published again it loads straight away.
const PAGE='maintenance-3c0a2b43e0';
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(PAGE).then(c=>c.addAll(['./','icons/192.png'])))});
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const k of await caches.keys())if(k!==PAGE&&k!=='fonts')await caches.delete(k);
  await self.clients.claim();
  for(const w of await self.clients.matchAll({type:'window'}))w.navigate(w.url).catch(()=>{});
})()));
// Phone notifications keep working.
self.addEventListener('push',e=>{let m={};try{m=e.data.json()}catch{}e.waitUntil(self.registration.showNotification(m.title||'Buylist',{body:m.body||'',icon:'icons/192.png',tag:m.tag==='hello'?'hello':undefined}))});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(w=>w[0]?w[0].focus():self.clients.openWindow('./')))});
self.addEventListener('fetch',e=>{
  const q=e.request;if(q.method!=='GET'||new URL(q.url).origin!==location.origin)return;
  e.respondWith(fetch(q,{cache:'no-cache'}).catch(async()=>await caches.match(q,{ignoreSearch:true})||(q.mode==='navigate'?caches.match('./'):Response.error())));
});
