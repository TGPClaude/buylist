// Live camera, working without signal, and app updates.
window.STANDALONE=true;
{
  /* live camera */
  let stream=null,box=null,m=null,busy=false;
  const css=document.createElement('style');
  css.textContent=`#cam{position:fixed;inset:0;background:#000;z-index:5;color:#fff}#cam video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
  #cam .f{position:absolute;left:50%;top:46%;transform:translate(-50%,-50%);width:min(72vw,46dvh);aspect-ratio:5/7;border:3px solid #fff;border-radius:14px;box-shadow:0 0 0 200vmax #0008}#cam.hit .f{border-color:#62c777}
  #cam .t{position:absolute;inset:auto 0 0;padding:14px 18px calc(18px + env(safe-area-inset-bottom));display:flex;gap:12px;align-items:center;justify-content:space-between}#cam .t span{font-weight:600;position:absolute;left:0;right:0;bottom:100%;text-align:center;padding:0 18px 12px;text-shadow:0 1px 4px #000}#cam button{background:#fff;color:#090c09;border:0}#cam .go{flex:1;min-height:60px;font-size:20px;background:#62c777}#cam .go:disabled{opacity:.55}`;
  document.head.append(css);
  function close(){stream?.getTracks().forEach(t=>t.stop());stream=null;busy=false;box?.remove();box=null}
  const tip=t=>{if(box)box.querySelector('span').textContent=t};
  async function openCam(){
    if(box)return;box=document.createElement('div');box.id='cam';box.innerHTML='<video playsinline muted autoplay></video><div class="f"></div><div class="t"><span role="status">Starting camera…</span><button type="button" class="x">Done</button><button type="button" class="go" disabled>Scan</button></div>';
    box.querySelector('.x').onclick=close;box.querySelector('.go').onclick=box.querySelector('.f').onclick=shoot;document.body.append(box);busy=true;
    try{
      const s=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}}});
      if(!box)return s.getTracks().forEach(t=>t.stop());stream=s;const v=box.querySelector('video');v.srcObject=s;await v.play();
      tip('Getting ready…');m=await APP.loadMatcher();if(!box)return;busy=false;box.querySelector('.go').disabled=false;tip(READY);
    }catch(e){tip(e?.name==='NotAllowedError'?'Camera is blocked. Allow it in your phone settings for this app.':'Camera did not start. Close and try again.')}
  }
  function grab(){ // the frame plus a margin, cut from the video at the size it is shown
    const v=box.querySelector('video'),f=box.querySelector('.f').getBoundingClientRect(),V=v.getBoundingClientRect(),k=Math.max(V.width/v.videoWidth,V.height/v.videoHeight);
    const ox=(v.videoWidth*k-V.width)/2,oy=(v.videoHeight*k-V.height)/2,p=f.width*.14,c=document.createElement('canvas'),w=f.width+2*p,h=f.height+2*p;
    c.width=360;c.height=Math.round(360*h/w);c.getContext('2d').drawImage(v,(f.left-p-V.left+ox)/k,(f.top-p-V.top+oy)/k,w/k,h/k,0,0,c.width,c.height);
    return[c,f.width/w];
  }
  // Looks only when tapped, and only at the card in the frame. A few quick looks per tap, so a small shake does not spoil it.
  const READY='Line up one card and tap Scan',nap=t=>new Promise(r=>setTimeout(r,t));
  async function shoot(){
    if(busy||!box||!m)return;busy=true;const mine=box,b=box.querySelector('.go');b.disabled=true;b.textContent='Scanning…';tip('');let best=[];
    try{for(let n=0;n<5;n++){
      await nap(n?70:20);if(box!==mine)return;
      const[c,w]=grab(),r=m.track(c,w,n%2===1).filter(x=>APP.byId.has(x.pid));if(r[0]&&(!best[0]||r[0].score>best[0].score))best=r;if(best[0]?.score>=APP.SURE)break}
    }catch{best=[]}
    if(box!==mine)return;busy=false;b.disabled=false;b.textContent='Scan';
    if(!(best[0]?.score>=APP.SURE))return tip('Not sure about that one. Fill the frame, avoid glare and tap again');
    navigator.vibrate?.(40);tip(READY);
    if(best.filter(x=>x.score>best[0].score-.05).length>1){close();APP.show(best)}else APP.openCard(APP.byId.get(best[0].pid));
  }
  document.addEventListener('click',e=>{
    if(e.target.closest('#snapL')&&navigator.mediaDevices?.getUserMedia){e.preventDefault();openCam()}
  },true);
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&box)close()});
  let ready=false;
  window.offlineNote=()=>ready?'Works without signal.':'Keep the app open on Wi-Fi for a minute to use it without signal.';
  navigator.serviceWorker?.ready.then(()=>{ready=true;const e=document.querySelector('#off span');if(e)e.textContent=offlineNote()});
  if('serviceWorker'in navigator){
    const sw=navigator.serviceWorker;let going=false;
    const offer=w=>{if(document.querySelector('#upd'))return;const b=document.createElement('button');b.id='upd';b.textContent='Update ready, tap to refresh';
      b.style.cssText='display:block;width:100%;border-radius:0;border:0;background:#62c777;color:#090c09;font-weight:700;padding-top:env(safe-area-inset-top)';b.onclick=()=>{going=true;b.textContent='Updating…';w.postMessage('go')};document.body.prepend(b)};
    sw.addEventListener('controllerchange',()=>{if(going)location.reload()});
    addEventListener('load',()=>sw.register('sw.js',{updateViaCache:'none'}).then(r=>{
      if(r.waiting)offer(r.waiting);
      r.addEventListener('updatefound',()=>{const w=r.installing;w.addEventListener('statechange',()=>{if(w.state==='installed'&&r.active)offer(w)})});
      document.addEventListener('visibilitychange',()=>{if(!document.hidden)r.update().catch(()=>{})});
    }).catch(()=>{}));
  }
}
