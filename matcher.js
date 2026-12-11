// Finds which catalog card a photo shows by comparing colour and artwork. Runs entirely on the device.
// Each catalog card is an 18x26 RGB thumbnail, normalised per channel, squeezed to K numbers by a fixed basis.
function Matcher(j){
  const W=18,H=26,DIM=W*H*3,K=j.k,C1=48,N=j.ids.length;
  const bytes=s=>{const b=atob(s),a=new Uint8Array(b.length);for(let i=0;i<a.length;i++)a[i]=b.charCodeAt(i);return a};
  const bi=new Int16Array(bytes(j.basis).buffer),basis=Float32Array.from(bi,(x,i)=>x*j.bscale[i/DIM|0]),raw=new Int8Array(bytes(j.prints).buffer),P=new Float32Array(N*K);
  for(let k=0;k<K;k++)for(let i=0;i<N;i++)P[i*K+k]=raw[i*K+k]*j.scale[k];
  const head=new Float32Array(N*C1);for(let i=0;i<N;i++){let s=0;for(let k=0;k<C1;k++)s+=P[i*K+k]**2;s=1/Math.sqrt(s);for(let k=0;k<C1;k++)head[i*C1+k]=P[i*K+k]*s}

  // Photo copies at several sizes, so each sample reads already-averaged pixels.
  function levels(src){
    const out=[],sw=src.width,sh=src.height;let cur=src;
    for(const m of[512,256,128,64]){const k=Math.min(1,m/Math.max(sw,sh)),c=document.createElement('canvas');c.width=Math.max(8,Math.round(sw*k));c.height=Math.max(8,Math.round(sh*k));
      const x=c.getContext('2d',{willReadFrequently:true});x.imageSmoothingQuality='high';x.drawImage(cur,0,0,c.width,c.height);out.push({w:c.width,h:c.height,d:x.getImageData(0,0,c.width,c.height).data});cur=c}
    return out;
  }
  const v=new Float32Array(DIM),q=new Float32Array(K);
  // quad: 8 numbers, corners TL TR BR BL as fractions of the photo.
  function project(L,Q){
    const base=L[0],cw=Math.hypot((Q[2]-Q[0])*base.w,(Q[3]-Q[1])*base.h)/20;
    let l=0;while(l<3&&cw/(1<<l)>1.6)l++;
    const I=L[l],{w,h,d}=I;
    // projective map from the unit square to the quad
    const x0=Q[0]*w,y0=Q[1]*h,x1=Q[2]*w,y1=Q[3]*h,x2=Q[4]*w,y2=Q[5]*h,x3=Q[6]*w,y3=Q[7]*h;
    const dx1=x1-x2,dx2=x3-x2,sx=x0-x1+x2-x3,dy1=y1-y2,dy2=y3-y2,sy=y0-y1+y2-y3,de=dx1*dy2-dx2*dy1;if(Math.abs(de)<1e-6)return false;
    const g=(sx*dy2-dx2*sy)/de,hh=(dx1*sy-sx*dy1)/de,a=x1-x0+g*x1,b=x3-x0+hh*x3,dd=y1-y0+g*y1,e=y3-y0+hh*y3;
    let o=0;const m=[0,0,0],s2=[0,0,0];
    for(let r=0;r<H;r++)for(let c=0;c<W;c++){
      let R=0,G=0,B=0;
      for(let t=0;t<4;t++){
        const u=(c+1+(t&1?.75:.25))/20,y=(r+1+(t&2?.75:.25))/28,z=g*u+hh*y+1;
        let px=(a*u+b*y+x0)/z-.5,py=(dd*u+e*y+y0)/z-.5;
        px=px<0?0:px>w-1.001?w-1.001:px;py=py<0?0:py>h-1.001?h-1.001:py;
        const ix=px|0,iy=py|0,fx=px-ix,fy=py-iy,p=(iy*w+ix)*4,n=p+w*4,w0=(1-fx)*(1-fy),w1=fx*(1-fy),w2=(1-fx)*fy,w3=fx*fy;
        R+=d[p]*w0+d[p+4]*w1+d[n]*w2+d[n+4]*w3;G+=d[p+1]*w0+d[p+5]*w1+d[n+1]*w2+d[n+5]*w3;B+=d[p+2]*w0+d[p+6]*w1+d[n+2]*w2+d[n+6]*w3;
      }
      v[o++]=R/4;v[o++]=G/4;v[o++]=B/4;
    }
    for(let i=0;i<DIM;i++){const k=i%3;m[k]+=v[i];s2[k]+=v[i]*v[i]}
    const n=W*H;let nn=0;for(let k=0;k<3;k++){m[k]/=n;s2[k]=Math.sqrt(Math.max(0,s2[k]/n-m[k]*m[k]))+8}
    for(let i=0;i<DIM;i++){v[i]=(v[i]-m[i%3])/s2[i%3];nn+=v[i]*v[i]}
    nn=1/Math.sqrt(nn||1);for(let i=0;i<DIM;i++)v[i]*=nn;
    return true;
  }
  function squeeze(k){for(let c=0;c<k;c++){const o=c*DIM;let a=0,b=0,d=0,e=0;for(let i=0,p=o;i<DIM;i+=4,p+=4){a+=v[i]*basis[p];b+=v[i+1]*basis[p+1];d+=v[i+2]*basis[p+2];e+=v[i+3]*basis[p+3]}q[c]=a+b+d+e}let n=0;for(let c=0;c<k;c++)n+=q[c]*q[c];n=1/Math.sqrt(n||1);for(let c=0;c<k;c++)q[c]*=n}
  function coarse(L,Q){if(!project(L,Q))return-1;squeeze(C1);let b=-1;for(let i=0,o=0;i<N;i++){let s=0;for(let k=0;k<C1;k++)s+=head[o++]*q[k];if(s>b)b=s}return b}
  // The buylist cards get a closer look before anything else: few cards, so many outlines can be tried.
  const at=new Map(j.ids.map((p,i)=>[p,i])),F=j.lo.ids.map(p=>at.get(p)),fp=new Float32Array(F.length*K);
  F.forEach((i,n)=>fp.set(P.subarray(i*K,i*K+K),n*K));
  function near(L,Q){if(!project(L,Q))return[];squeeze(K);let b=-1,bi=0;for(let n=0,o=0;n<F.length;n++){let s=0,s1=0,s2=0,s3=0;for(let k=0;k<K;k+=4,o+=4){s+=fp[o]*q[k];s1+=fp[o+1]*q[k+1];s2+=fp[o+2]*q[k+2];s3+=fp[o+3]*q[k+3]}s+=s1+s2+s3;if(s>b){b=s;bi=n}}return{s:b,i:F[bi]}}
  // Quick first pass: 9x13 samples, buylist cards only.
  const K1=j.lo.k,D1=351,b1=new Float32Array(bytes(j.lo.basis).buffer),p1=new Float32Array(bytes(j.lo.prints).buffer),v1=new Float32Array(D1),q1=new Float32Array(K1);
  function quick(L,Q){
    const cw=Math.hypot((Q[2]-Q[0])*L[0].w,(Q[3]-Q[1])*L[0].h)/10;let l=0;while(l<3&&cw/(1<<l)>1.5)l++;
    const{w,h,d}=L[l],ax=(Q[2]-Q[0])*w,ay=(Q[3]-Q[1])*h,bx=(Q[6]-Q[0])*w,by=(Q[7]-Q[1])*h;let o=0,m0=0,m1=0,m2=0,a0=0,a1=0,a2=0;
    for(let r=0;r<13;r++)for(let c=0;c<9;c++){const u=(c+1)/10,t=(r+1)/14;let x=Q[0]*w+ax*u+bx*t-.5,y=Q[1]*h+ay*u+by*t-.5;
      x=x<0?0:x>w-1.001?w-1.001:x;y=y<0?0:y>h-1.001?h-1.001:y;const ix=x|0,iy=y|0,fx=x-ix,fy=y-iy,p=(iy*w+ix)*4,n=p+w*4,w0=(1-fx)*(1-fy),w1=fx*(1-fy),w2=(1-fx)*fy,w3=fx*fy;
      const R=d[p]*w0+d[p+4]*w1+d[n]*w2+d[n+4]*w3,G=d[p+1]*w0+d[p+5]*w1+d[n+1]*w2+d[n+5]*w3,B=d[p+2]*w0+d[p+6]*w1+d[n+2]*w2+d[n+6]*w3;
      v1[o++]=R;v1[o++]=G;v1[o++]=B;m0+=R;m1+=G;m2+=B;a0+=R*R;a1+=G*G;a2+=B*B}
    m0/=117;m1/=117;m2/=117;a0=1/(Math.sqrt(Math.max(0,a0/117-m0*m0))+8);a1=1/(Math.sqrt(Math.max(0,a1/117-m1*m1))+8);a2=1/(Math.sqrt(Math.max(0,a2/117-m2*m2))+8);
    for(let i=0;i<D1;i+=3){v1[i]=(v1[i]-m0)*a0;v1[i+1]=(v1[i+1]-m1)*a1;v1[i+2]=(v1[i+2]-m2)*a2}
    let nn=0;for(let c=0,p=0;c<K1;c++){let s=0,s1=0,s2=0;for(let i=0;i<D1;i+=3,p+=3){s+=v1[i]*b1[p];s1+=v1[i+1]*b1[p+1];s2+=v1[i+2]*b1[p+2]}s+=s1+s2;q1[c]=s;nn+=s*s}
    let b=-1;for(let n=0,o=0;n<F.length;n++){let s=0,s1=0,s2=0,s3=0;for(let k=0;k<K1;k+=4,o+=4){s+=p1[o]*q1[k];s1+=p1[o+1]*q1[k+1];s2+=p1[o+2]*q1[k+2];s3+=p1[o+3]*q1[k+3]}s+=s1+s2+s3;if(s>b)b=s}
    return b/Math.sqrt(nn||1);
  }
  function full(L,Q,n){if(!project(L,Q))return[];squeeze(K);const top=[];
    for(let i=0,o=0;i<N;i++,o+=K){let s=0;for(let k=0;k<K;k++)s+=P[o+k]*q[k];if(top.length<n||s>top[top.length-1].score){top.push({i,score:s});top.sort((x,y)=>y.score-x.score);if(top.length>n)top.pop()}}return top}
  // One card's fingerprint turned back into a picture, so trying an outline against it is cheap.
  function template(i){const t=new Float32Array(DIM);for(let k=0;k<K;k++){const p=P[i*K+k],o=k*DIM;for(let d=0;d<DIM;d++)t[d]+=p*basis[o+d]}return t}
  function against(L,Q,t){if(!project(L,Q))return-1;let s=0;for(let d=0;d<DIM;d++)s+=v[d]*t[d];return s}
  function quad(cx,cy,wd,rot,A){const hw=wd/2,hh=wd*.7*1,co=Math.cos(rot),si=Math.sin(rot),Q=[];
    for(const[x,y]of[[-hw,-hh],[hw,-hh],[hw,hh],[-hw,hh]])Q.push(cx+x*co-y*si,cy+(x*si+y*co)*A);return Q}
  function find(src){
    const L=levels(src),A=L[0].w/L[0].h,c=[];      // widths are fractions of photo width
    const maxW=Math.min(1,1/(1.4*A)),best=new Map(),tm=new Map();let top=0;
    const grid=(sizes,stepX,stepY,turns,fn)=>{for(const f of sizes){const wd=maxW*f,hf=wd*1.4*A,sx=wd*stepX,sy=hf*stepY,rx=Math.min((1-wd)/2+.03,.16),ry=Math.min((1-hf)/2+.03,.16);
      for(let x=-Math.floor(rx/sx);x<=rx/sx;x++)for(let y=-Math.floor(ry/sy);y<=ry/sy;y++)for(const r of turns)fn(quad(.5+x*sx,.5+y*sy,wd,r,A))}};
    // Slide, resize, turn and bend an outline until it fits one card, then rank every card on that outline.
    function fit(Q,i){
      if(!tm.has(i))tm.set(i,template(i));const tp=tm.get(i);
      let s=against(L,Q,tp),d=.035;const s0=s;
      for(let n=0;n<10&&d>.003;n++){let up=false;const M=n<3?MOVES.slice(0,4):MOVES;
        for(const mv of M)for(const g of[d,-d]){const R=Q.map((e,i)=>e+mv[i]*g*(i%2?A:1));if(!cardish(R,A))continue;const u=against(L,R,tp);if(u>s+1e-4){s=u;Q=R;up=true}}
        if(!up)d/=2;if(n===3&&s<s0*1.12)break}
      const f=full(L,Q,6);for(const u of f){const o=best.get(u.i);if(!o||u.score>o)best.set(u.i,u.score)}
      if(f[0].score>top)top=f[0].score;
    }
    const out=()=>[...best].sort((a,b)=>b[1]-a[1]).slice(0,8).map(([i,score])=>({pid:j.ids[i],score}));
    if(F.length){
      grid([1,.94,.88,.82,.76,.7,.65,.6,.55,.5,.46,.42],.07,.05,[-.14,-.07,0,.07,.14],Q=>c.push({Q,s:quick(L,Q)}));
      c.sort((a,b)=>b.s-a.s);c.length=Math.min(c.length,220);for(const z of c){const t=near(L,z.Q);z.s=t.s;z.i=t.i}
      c.sort((a,b)=>b.s-a.s);const used=new Map();let n=0;
      for(const z of c){if(n>=45)break;const u=used.get(z.i)||0;if(u>=3)continue;used.set(z.i,u+1);n++;fit(z.Q.slice(),z.i);if(top>.72)return out()}
    }
    const c2=[],seen=[];
    grid([.96,.84,.73,.64,.56,.48],.09,.065,[0],Q=>c2.push({Q,s:coarse(L,Q)}));
    c2.sort((a,b)=>b.s-a.s);
    for(const z of c2){
      if(seen.length>=j_tries||top>.72)break;
      if(seen.some(o=>o.every((e,i)=>Math.abs(e-z.Q[i])<.012)))continue;seen.push(z.Q);
      for(const t of full(L,z.Q,3))fit(z.Q.slice(),t.i);
    }
    return out();
  }
  const j_tries=18;
  function cardish(Q,A){const l=(a,b)=>Math.hypot(Q[a]-Q[b],(Q[a+1]-Q[b+1])/A),t=l(0,2),b=l(6,4),e=l(0,6),r=l(2,4),k=(e+r)/(t+b);
    return t>.2&&k>1.2&&k<1.62&&Math.abs(t-b)<.18*(t+b)/2&&Math.abs(e-r)<.18*(e+r)/2}
  // Live camera: the card is already lined up with the on-screen frame, so only small errors need trying.
  // Outlines are searched around the middle; width is the card's share of the picture's width.
  function track(src,width,deep){
    const L=levels(src),A=L[0].w/L[0].h,c=[],best=new Map(),tm=new Map();
    for(const f of[1.08,1,.93,.86])for(const r of[-.06,0,.06])for(let x=-2;x<=2;x++)for(let y=-2;y<=2;y++){const wd=width*f,Q=quad(.5+x*wd*.06,.5+y*wd*1.4*A*.045,wd,r,A);c.push({Q,s:quick(L,Q)})}
    c.sort((a,b)=>b.s-a.s);const list=[];
    for(const z of c.slice(0,24)){const t=near(L,z.Q);list.push({Q:z.Q,s:t.s,i:t.i})}
    list.sort((a,b)=>b.s-a.s);let tries=list.slice(0,4);
    if(deep){tries=[];for(const f of[1.03,.93])for(const x of[-.04,.04])for(const y of[-.03,.03]){const wd=width*f,Q=quad(.5+x*wd,.5+y*wd*1.4*A,wd,0,A);for(const t of full(L,Q,2))tries.push({Q,s:t.score,i:t.i})}tries.sort((a,b)=>b.s-a.s);tries.length=6}
    for(const z of tries){
      if(!tm.has(z.i))tm.set(z.i,template(z.i));const tp=tm.get(z.i);let Q=z.Q.slice(),s=against(L,Q,tp),d=.03;
      for(let n=0;n<8&&d>.004;n++){let up=false;for(const mv of n<3?MOVES.slice(0,4):MOVES)for(const g of[d,-d]){const R=Q.map((e,i)=>e+mv[i]*g*(i%2?A:1));if(!cardish(R,A))continue;const u=against(L,R,tp);if(u>s+1e-4){s=u;Q=R;up=true}}if(!up)d/=2}
      const f=full(L,Q,6);for(const u of f){const o=best.get(u.i);if(!o||u.score>o)best.set(u.i,u.score)}
      if(f[0].score>.72)break;
    }
    return[...best].sort((a,b)=>b[1]-a[1]).slice(0,8).map(([i,score])=>({pid:j.ids[i],score}));
  }
  const MOVES=[[1,0,1,0,1,0,1,0],[0,1,0,1,0,1,0,1],[-.5,-.7,.5,-.7,.5,.7,-.5,.7],[.7,-.5,.7,.5,-.7,.5,-.7,-.5],[-1,0,1,0,1,0,-1,0],[0,-1,0,-1,0,1,0,1],[0,-1,0,1,0,1,0,-1],[1,0,1,0,-1,0,-1,0]];
  for(let i=0;i<8;i++){const m=Array(8).fill(0);m[i]=1;MOVES.push(m)}
  return{find,track};
}
