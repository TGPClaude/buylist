// Live camera, working without signal, and app updates.
window.STANDALONE=true;
{
  /* live camera */
  let stream=null,timer=0,box=null,last=null,misses=0,held=null,busy=false;
  const css=document.createElement('style');
  css.textContent=`#cam{position:fixed;inset:0;background:#000;z-index:5;color:#fff}#cam video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
  #cam .f{position:absolute;left:50%;top:46%;transform:translate(-50%,-50%);width:min(72vw,46dvh);aspect-ratio:5/7;border:3px solid #fff;border-radius:14px;box-shadow:0 0 0 200vmax #0008}#cam.hit .f{border-color:#62c777}
  #cam .t{position:absolute;inset:auto 0 0;padding:14px 18px calc(18px + env(safe-area-inset-bottom));display:flex;gap:12px;align-items:center;justify-content:space-between}#cam .t span{font-weight:600}#cam button{background:#fff;color:#090c09;border:0}`;
  document.head.append(css);
  function close(){clearTimeout(timer);stream?.getTracks().forEach(t=>t.stop());stream=null;box?.remove();box=null}
  const tip=t=>{if(box)box.querySelector('span').textContent=t};
  async function openCam(){
    if(box)return;box=document.createElement('div');box.id='cam';box.innerHTML='<video playsinline muted autoplay></video><div class="f"></div><div class="t"><span role="status">Starting camera…</span><button type="button">Done</button></div>';
    box.querySelector('button').onclick=close;document.body.append(box);last=held=null;misses=0;
    try{
      const s=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}}});
      if(!box)return s.getTracks().forEach(t=>t.stop());stream=s;const v=box.querySelector('video');v.srcObject=s;await v.play();
      tip('Loading card matcher…');const m=await APP.loadMatcher();tip('Fit the card in the frame');loop(m);
    }catch(e){tip(e?.name==='NotAllowedError'?'Camera is blocked. Allow it in your phone settings for this app.':'Camera did not start. Close and try again.')}
  }
  function grab(){ // the frame plus a margin, cut from the video at the size it is shown
    const v=box.querySelector('video'),f=box.querySelector('.f').getBoundingClientRect(),V=v.getBoundingClientRect(),k=Math.max(V.width/v.videoWidth,V.height/v.videoHeight);
    const ox=(v.videoWidth*k-V.width)/2,oy=(v.videoHeight*k-V.height)/2,p=f.width*.14,c=document.createElement('canvas'),w=f.width+2*p,h=f.height+2*p;
    c.width=360;c.height=Math.round(360*h/w);c.getContext('2d').drawImage(v,(f.left-p-V.left+ox)/k,(f.top-p-V.top+oy)/k,w/k,h/k,0,0,c.width,c.height);
    return[c,f.width/w];
  }
  function loop(m){
    timer=setTimeout(()=>{
      if(!box)return;if(document.hidden||document.querySelector('dialog[open]'))return loop(m);
      const[c,w]=grab(),r=m.track(c,w,misses>2&&misses%3===0).filter(x=>APP.byId.has(x.pid)),h=r[0];
      box.classList.toggle('hit',!!h&&h.score>=APP.SURE);
      if(!h||h.score<APP.SURE){misses++;last=null;if(misses>1)held=null;tip(misses>12?'Move closer, lay it flat, avoid glare':'Fit the card in the frame')}
      else if(h.pid===held)tip('Got it. Next card');
      else if(h.pid!==last){last=h.pid;misses=0}              // needs two looks in a row to agree
      else{held=h.pid;last=null;misses=0;navigator.vibrate?.(40);
        if(r.filter(x=>x.score>h.score-.05).length>1){close();APP.show(r)}else{tip('Got it. Next card');APP.openCard(APP.byId.get(h.pid))}}
      loop(m);
    },90);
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
