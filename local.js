// Working without signal, and app updates.
window.STANDALONE=true;
{
  let ready=false;
  window.offlineNote=()=>ready?'Works without signal.':'Keep the app open on Wi-Fi for a minute to use it without signal.';
  navigator.serviceWorker?.ready.then(()=>{ready=true;const e=document.querySelector('#off span');if(e)e.textContent=offlineNote()});
  if('serviceWorker'in navigator){
    const sw=navigator.serviceWorker;let going=false;
    const offer=async w=>{if(document.querySelector('#upd'))return;
      // Coming off the maintenance page there is nothing to interrupt, so switch straight away.
      if((await caches.keys().catch(()=>[])).some(k=>k.startsWith('maintenance-'))){going=true;return w.postMessage('go')}
      const b=document.createElement('button');b.id='upd';b.textContent='Update ready, tap to refresh';
      b.style.cssText='display:block;width:100%;border-radius:0;border:0;background:#f2eee6;color:#000;font:600 13px/1 \'IBM Plex Mono\',monospace;letter-spacing:.1em;text-transform:uppercase;min-height:46px;padding-top:env(safe-area-inset-top)';b.onclick=()=>{going=true;b.textContent='Updating…';w.postMessage('go')};document.body.prepend(b)};
    sw.addEventListener('controllerchange',()=>{if(going)location.reload()});
    addEventListener('load',()=>sw.register('sw.js',{updateViaCache:'none'}).then(r=>{
      if(r.waiting)offer(r.waiting);
      r.addEventListener('updatefound',()=>{const w=r.installing;w.addEventListener('statechange',()=>{if(w.state==='installed'&&r.active)offer(w)})});
      document.addEventListener('visibilitychange',()=>{if(!document.hidden)r.update().catch(()=>{})});
    }).catch(()=>{}));
  }
}
