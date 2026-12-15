// Saves the whole app on the phone so it opens without signal. Prices are checked online first.
// FILES maps each file to a fingerprint, so an update only downloads what changed.
const V='buylist-b221f1bfa7',FILES={"./": "4ce8a905e4", "matcher.js": "112c0616e5", "app.js": "ea7464ff18", "local.js": "a7afe2d49e", "prints.json": "daily", "cards.json": "daily", "catalog.json": "daily", "app.webmanifest": "03b88e890a", "icons/180.png": "27939a981b", "icons/192.png": "855dfecaf9", "img/s0.jpg": "fffce84e40", "img/s1.jpg": "59c4f9e9cb", "img/s2.jpg": "edd8a3318a", "img/s3.jpg": "3eb8e0b780", "img/s4.jpg": "1ddf423a88", "img/s5.jpg": "3fa7712828", "img/s6.jpg": "ec4213a1b0", "img/s7.jpg": "6af0088019", "img/s8.jpg": "0840e8f775", "img/s9.jpg": "0ecf2edff2", "img/s10.jpg": "020832f7f2", "img/s11.jpg": "ebbbc41225", "img/s12.jpg": "a922b0ad25", "img/s13.jpg": "9944d6849c", "img/s14.jpg": "4b16825e93", "img/s15.jpg": "327574b569", "img/s16.jpg": "b1f59f15bf", "img/s17.jpg": "bb855d8770", "img/s18.jpg": "cad258eb88", "img/s19.jpg": "01a7e920d8", "img/s20.jpg": "9284ce9d91", "img/s21.jpg": "907288b924", "img/s22.jpg": "9bf84a4b92", "img/s23.jpg": "b146a8ab8d", "img/s24.jpg": "271fba2fd9", "img/s25.jpg": "c56976a33b"},FRESH=/(cards|catalog|prints)\.json$/;
self.addEventListener('install',e=>e.waitUntil((async()=>{
  // Coming back from the maintenance page: take over at once, there is nothing open to interrupt.
  if((await caches.keys()).some(k=>k.startsWith('maintenance-')))self.skipWaiting();
  const c=await caches.open(V),old=[];for(const k of await caches.keys())if(k.startsWith('buylist-')&&k!==V)old.push(await caches.open(k));
  await Promise.all(Object.entries(FILES).map(async([f,h])=>{
    for(const o of old){const m=await o.match('__hash/'+f);if(m&&await m.text()===h){const r=await o.match(f);if(r){await c.put(f,r);await c.put('__hash/'+f,new Response(h));return}}}
    const r=await fetch(f,{cache:'no-cache'});if(!r.ok)throw new Error(f);await c.put(f,r);await c.put('__hash/'+f,new Response(h));
  }));
})()));
// A new version waits until the person taps Refresh, so nothing changes mid-scan.
self.addEventListener('message',e=>{if(e.data==='go')self.skipWaiting()});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('buylist-')&&x!==V||x.startsWith('maintenance-')).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
// Phone notifications: shown as sent, and a tap opens the app.
self.addEventListener('push',e=>{let m={};try{m=e.data.json()}catch{}e.waitUntil(self.registration.showNotification(m.title||'Buylist',{body:m.body||'',icon:'icons/192.png',tag:m.tag==='hello'?'hello':undefined}))});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(w=>w[0]?w[0].focus():self.clients.openWindow('./')))});
self.addEventListener('fetch',e=>{
  const q=e.request,u=new URL(q.url);if(q.method!=='GET')return;
  if(u.origin!==location.origin){ // fonts
    if(/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname))e.respondWith(caches.open('fonts').then(async c=>await c.match(q)||fetch(q).then(r=>{c.put(q,r.clone());return r})));
    return}
  e.respondWith(caches.open(V).then(async c=>{
    const hit=await c.match(q,{ignoreSearch:true});
    if(hit&&!FRESH.test(u.pathname))return hit;
    const net=fetch(q,{cache:'no-cache'}).then(r=>{if(r.ok)c.put(u.origin+u.pathname,r.clone());return r});
    if(!hit)return net;
    net.catch(()=>{});return Promise.race([net.then(r=>r.ok?r:hit).catch(()=>hit),new Promise(r=>setTimeout(()=>r(hit),4000))]);
  }));
});
