{
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const usd=n=>n==null||!isFinite(n)?'—':(n<0?'−':'')+'$'+Math.abs(n).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const SURE=.7,store={get(k,d){try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}},del(k){try{localStorage.removeItem(k)}catch{}}};
const say=(t,bad)=>{const m=$('#msg');m.textContent=t||'';m.className='msg'+(bad?' bad':'')};
const uid=()=>Date.now().toString(36)+'-'+Array.from(crypto.getRandomValues(new Uint8Array(6)),b=>(b%36).toString(36)).join('');

/* ---------- connection to the team database ---------- */
const URL_=window.TEAM_URL||'https://bavcepyydfgozjdosusr.supabase.co',KEY='sb_publishable_yuiCPIEBh5eP2pH7Kovbzg_-0jFqMgX';   // public by design; the database does the guarding
class Fail extends Error{constructor(code,detail){super(code);this.code=code;this.detail=detail}}
async function http(path,body,token){
  let r;try{r=await fetch(URL_+path,{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)})}catch{throw new Fail('offline')}
  const j=await r.json().catch(()=>null);if(r.ok)return j;
  if(r.status>=500||r.status===429)throw new Fail(r.status===429?'busy':'offline');
  throw new Fail(j?.error_code||j?.message||j?.error||'failed',j?.details);
}
let session=store.get('session',null),refreshing=null;
const keep=j=>{session={a:j.access_token,r:j.refresh_token,x:Date.now()+(j.expires_in||3600)*1000};store.set('session',session)};
async function token(){
  if(!session)throw new Fail('signed_out');
  if(session.x-Date.now()>60000)return session.a;
  refreshing??=http('/auth/v1/token?grant_type=refresh_token',{refresh_token:session.r}).then(keep).finally(()=>refreshing=null);
  try{await refreshing}catch(e){if(/refresh_token|invalid/.test(e.code))throw new Fail('signed_out');throw e}
  return session.a;
}
const rpc=async(f,b={})=>http('/rest/v1/rpc/'+f,b,await token());

/* ---------- state: last known copy, plus buys waiting for signal ---------- */
let D=null,byId=new Map(),S=store.get('team',null),Q=store.get('queue',[]),T=null,ov=new Map();
let view='buy',seg=null,setF='',who=null,live=null,POOL=null,lastK='';       // live: null until the first try, then whether the last one got through
const me=()=>S?.me,admin=()=>me()?.role==='admin';
function take(s){S=s;POOL=null;ov=new Map((s.changes||[]).map(o=>[o.pid,o]));store.set('team',s);const m=me();
  document.body.classList.toggle('out',!m);document.body.classList.toggle('admin',admin());document.body.classList.toggle('own',!!m)}
async function flush(){
  for(const b of[...Q]){
    try{await rpc('add_buy',{p_id:b.id,p_pid:b.pid,p_variant:b.v,p_qty:b.qty,p_offline:true,p_at:new Date(b.at).toISOString()})}
    catch(e){if(['offline','busy','signed_out','not_a_member'].includes(e.code))throw e;say(`One saved buy could not be added: ${b.qty} × ${byId.get(b.pid)?.n||'card'}.`,true)}
    Q=Q.filter(x=>x.id!==b.id);store.set('queue',Q)}
}
let syncing=null;
const sync=()=>syncing??=(async()=>{
  try{if(me())await flush();const s=await rpc('sync');live=true;
    if(!s.me&&me()){S=null;store.del('team');document.body.classList.add('out');joinScreen('Your access is turned off. Ask the person who invited you.');return}
    take(s);if(admin()&&view==='team')T=await rpc('admin_overview');
  }catch(e){live=false;if(e.code==='signed_out'&&me())say('Please sign in again to update.',true)}
  finally{syncing=null}
})();
const calm=()=>!document.querySelector('dialog[open]')&&!['INPUT','SELECT','TEXTAREA'].includes(document.activeElement?.tagName);
async function refresh(){await sync();if(!me())return;const k=JSON.stringify([S.counts,S.round?.id,S.rules,S.changes,S.buys?.length,Q.length,live]);if(view!=='team'&&k===lastK)return drawBar();if(calm()){lastK=k;draw()}else drawBar()}

/* ---------- rules ---------- */
const mkt=(c,v)=>{const x=(v&&c.v.find(a=>a[0]===v))||c.v[0];return x?x[1]:null};
const setName=g=>g.replace(/^[A-Z]+\d*: |^SM - |^XY - /,'');
const R=()=>S?.rules||{line:15,trainer:3,high:10,low:30};
// Pay: baby shinies have their own rate; otherwise a personal rate if the admin set one, or the tier this round's list has reached.
const baby=c=>isShiny(c)&&mkt(c)>=1&&mkt(c)<=10;
const isShiny=c=>c.r==='Shiny Rare'||c.r==='Shiny Holo Rare'&&!/ (V|VMAX|VSTAR)( |$)/.test(c.n);
// Half art ex: the regular Double Rare, numbered inside the set (084/103, never 138/103), plus two promos with the same half art.
const inSet=c=>{const x=/^(\d+)\/(\d+)$/.exec(c.no);return!!x&&+x[1]<=+x[2]};
const half=c=>c.r==='Double Rare'&&/ ex( |$)/.test(c.n)&&inSet(c)||c.p===696608||c.p===641610;
// The V rate: regular Vs, and VMAXs up to $5. Regular means numbered inside the set, with nothing like (Full Art) in the name. The promos were checked by picture.
const VP=new Set([220281,223757,232434,232611,238546,238553,247296,247297,251086,251089,251090,251101,253417,260711,262563,262571,268710,268712,478423,478424]);
const vcard=c=>!(/ VMAX/.test(c.n)&&mkt(c)>5)&&(c.k==='P'&&/^(Ultra Rare|Classic Collection)$/.test(c.r)&&/ (V|VMAX)( \(\d+\))?$/.test(c.n)&&inSet(c)||VP.has(c.p));
// First Partner starters (ME promos 037 to 063) follow every 30th Celebration rule.
const partner=p=>p>=684461&&p<=684469||p>=699870&&p<=699878||p>=709969&&p<=709977,tag=c=>c.g+' '+c.n+(partner(c.p)?' (30th Celebration)':''),thirty=c=>/30th Celebration/.test(tag(c));
// $1 to $10 has its own limit (none, to start with). 30th Celebration stays on the other limits.
const mid=c=>{const p=mkt(c);return p!=null&&p>=1&&p<=10&&!thirty(c)};
const cheapT=c=>{const p=mkt(c);return c.k==='T'&&p!=null&&p<=10&&!thirty(c)};       // trainers up to $10 have a flat rate
const tiers=()=>[...(R().tiers||[[0,80]])].sort((a,b)=>a[0]-b[0]);
const step=t=>tiers().filter(x=>x[0]<=t).pop();       // the step the next dollar falls in
// Each rate covers only the part of the list above its mark. The list gets one overall rate from that; cards already paid keep theirs and the rest picks up from there.
const steps=t=>tiers().reduce((a,[lo,p],i,T)=>a+Math.max(0,Math.min(t,T[i+1]?.[0]??t)-lo)*p/100,0);
const tier=(t,paid=0)=>t<=paid?step(t)[1]:(steps(t)-steps(paid))*100/(t-paid);
const paidSoFar=()=>sum((S?.buys||[]).filter(b=>b.round===S?.round?.id&&b.status==='paid'),val);
const pct=r=>+(+r).toFixed(1);
// Sets that pay the normal rates but never above a ceiling. Key, name, reason shown on the Rates tab, and which cards count (checked against set and card name).
const CEILINGS=[['s151','151','Poor QC',/^SV: Scarlet & Violet 151 /],['s30','30th Celebration, First Partners','Oversupplied',/30th Celebration/],['dr','Delta Reign','Too new',/^ME06: Delta Reign /]];
const ceil=k=>R().ceilings?.[k]??82.5,ceiling=c=>{const x=CEILINGS.find(x=>x[3].test(tag(c)));return x?ceil(x[0]):100};
const normal=(c,total)=>baby(c)?R().shiny??75:half(c)?R().half??70:cheapT(c)?R().trainer_pay??80:vcard(c)?R().v??80:me()?.rate??tier(total??sum(now(),val),paidSoFar());
const rateFor=(c,total)=>admin()?me().rate:Math.min(normal(c,total),ceiling(c));
const high=c=>(mkt(c)??99)>=R().line;
const listed=c=>ov.get(c.p)?.listed??!!c.pic;
const cap=c=>ov.get(c.p)?.cap??(lowMode()?((mkt(c)??0)>lowSplit()?R().low_cap_hi??20:R().low_cap??35):mid(c)?R().mid??null:c.k==='T'?R().trainer:high(c)?R().high:R().low);       // null means no limit
const note=c=>ov.get(c.p)?.note||c.note||'';
const FULL=/Illustration|Ultra Rare|Secret|Hyper|Full Art|Alternate/i,STARS=/pikachu|charizard|gengar|vaporeon|jolteon|flareon|espeon|umbreon|leafeon|glaceon|sylveon/i;
function verdict(c){
  const p=mkt(c),L=R().line,o=ov.get(c.p);
  if(o?.listed===false)return['bad','Not wanted right now'];
  if(lowMode()){if(o?.listed)return['good','On the list'];const w=lowWhy(c,bestV(c));return w?['bad','Not wanted: '+w]:['good','Wanted: '+LOWNAME()]}
  if(listed(c)){
    if(c.ask&&!o?.listed&&(p==null||p>L))return['warn','On the list, but ask before buying 30th Celebration singles over $'+L];
    return p==null?['warn','On the list. No market price available']:['good','On the list'];
  }
  if(p!=null&&c.v.every(x=>cheap(c,x[0])))return['bad','Not wanted: under $1'];
  if(c.k==='I')return['bad','Not wanted: no item cards'];
  if(/Black Bolt|White Flare/.test(c.g))return['bad','Not wanted: no Black Bolt or White Flare'];
  if(c.old)return['bad','Not wanted: older than Sword & Shield'];
  if(p==null)return['warn','Ask first. No market price available'];
  if(/Delta Reign/.test(c.g))return p<4?['good','Wanted: Delta Reign from $1 to $4']:['bad','Not wanted: Delta Reign needs to be under $4'];
  if(c.k==='T')return p<L?['warn','Ask first: only select trainers']:['bad','Not wanted: this trainer is not on the list'];
  if(isShiny(c))return baby(c)?['good','Wanted: baby shiny, $1 to $10']:['bad','Not wanted: baby shinies need to be $1 to $10'];
  if(/Chaos Rising/.test(c.g))return /Greninja/.test(c.n)&&/Special Illustration/.test(c.r)?['bad','Not wanted: Greninja special illustration rare']:p<L?['good','Wanted: any Chaos Rising card']:['warn','Ask first: over $'+L+' and not on the list'];
  if(p>=L)return['bad','Not wanted: $'+L+' or more and not on the list'];
  if(c.r==='Double Rare'&&STARS.test(c.n))return['good','Wanted: Pikachu, Charizard, Gengar and Eeveelution ex'];
  return FULL.test(c.r+' '+c.n)||/^Shiny/.test(c.r)?['good','Wanted: illustration rare or full art under $'+L]:['warn','Ask first: not an illustration rare or full art'];
}
/* ---------- $0.90 to $11.50 mode, called Low end (switched under Team). The database has the same rules in _low_why and _cap. ---------- */
const lowMax=()=>R().low_max??11.5,lowSplit=()=>R().low_split??5.5,LOWNAME=()=>'$0.90 to $'+(+lowMax()).toFixed(2);
const lowMode=()=>R().mode==='low',STAMPED=/\([^)]*(stamp|prerelease|staff|league|championship|regional|national|world|winner|finalist|top \d|holiday calendar|pok[eé]mon center|play! ?pok|professor program|gym|great ball|eb ?games|gamestop|target|walmart|best buy|toys ?r ?us|sdcc|comic.?con|pax|origins|e3|trick or trade|mcdonald|general mills|build.?a.?bear|kellogg|burger king|anniversary|library|illustration contest|in-store event|pok[eé]ween|pok[eé]mon day|pok[eé]mon together|futsal|european promo|jumbo|oversize)[^)]*\)/i,REVNAME=/\([^)]*reverse[^)]*\)/i,ALTHOLO=/\([^)]*(cosmos|cracked ice|water web|sheen|mirage|line holo|sparkle|energy holo|energy symbol|poke ?ball|master ball|dusk ball|love ball|friend ball|quick ball|pattern|non-holo|holo common)[^)]*\)/i,FULLNAME=/\((full art|alternate full art|texture full art|secret|alternate art secret)\)/i,RULEBOX=/ (ex|EX|GX|V|VMAX|VSTAR|V-UNION)( |$|\()/,FULLRAR=["Ultra Rare", "Illustration Rare", "Special Illustration Rare", "Secret Rare", "Hyper Rare", "Mega Hyper Rare", "Rainbow Rare", "Shiny Ultra Rare", "Shiny Holo Rare", "Shiny Rare", "Futuristic Rare", "Mega Attack Rare", "Black White Rare", "RGB Rare", "Double Rare"];
// Wanted: a full art, a half art ex, V, VMAX, VSTAR or GX, or a baby shiny. Never 30th Celebration, a reverse holo, a stamp or a special holo like cosmos.
const lowWhy=(c,v)=>{const x=(v&&c.v.find(a=>a[0]===v))||c.v[0],p=x?x[1]:null;
  return!c.ls||thirty(c)?'not a set we buy right now':c.k==='I'||c.st?'trainers must be Supporters':c.k==='E'?'no energy cards':/reverse/i.test(x?.[0]||'')||REVNAME.test(c.n)?'reverse holo':STAMPED.test(c.n)?'stamped':ALTHOLO.test(c.n)?'special holo version':!(FULLRAR.includes(c.r||'')||FULLNAME.test(c.n)||RULEBOX.test(c.n))?'not a full art, or a half art ex, V or GX':p==null?'no market price':p<0.9?'under $0.90':p>lowMax()?'over $'+(+lowMax()).toFixed(2):''};
const bestV=c=>(c.v.find(x=>!lowWhy(c,x[0]))||c.v[0])?.[0]||'';
const lowOk=c=>ov.get(c.p)?.listed===true||ov.get(c.p)?.listed!==false&&!lowWhy(c,bestV(c));
/* ---------- end of $0.90 to $11.50 mode rules ---------- */
// Never bought: baby shinies over $10, and anything under $1 that is not pictured. The database refuses these too.
const cheap=(c,v)=>{const p=mkt(c,v)??mkt(c);return p!=null&&p<1&&!c.pic};
const barred=(c,v)=>ov.get(c.p)?.listed!==true&&(lowMode()?!!lowWhy(c,v):isShiny(c)&&mkt(c)>10||cheap(c,v));
const low=c=>!high(c)&&(listed(c)||!cheap(c)&&((FULL.test(c.r+' '+c.n)||baby(c)||/^Shiny/.test(c.r))&&verdict(c)[0]==='good'));

/* ---------- counts and lists ---------- */
const have=pid=>(+S?.counts?.[pid]||0)+Q.filter(b=>b.pid===pid).reduce((a,b)=>a+b.qty,0);
const left=c=>{const k=cap(c);return k==null?null:Math.max(0,k-have(c.p))};
const mine=()=>{
  const w=Q.map(b=>({...b,m:mkt(byId.get(b.pid)||{v:[]},b.v),wait:true,status:'bought',round:S?.round?.id})),a=[...w,...(S?.buys||[]).map(b=>({...b,at:+new Date(b.at)}))];
  if(w.length){const t=a.filter(b=>b.round===S?.round?.id).reduce((x,b)=>x+(b.m??0)*b.qty,0);for(const b of w){const c=byId.get(b.pid);b.rate=c?rateFor(c,t):null}}return a};
const now=()=>mine().filter(b=>b.round===S?.round?.id);
const owed=b=>b.m==null||b.rate==null?0:b.m*b.rate/100*b.qty;
const sum=(L,f)=>L.reduce((a,b)=>a+f(b),0),qty=b=>b.qty,val=b=>(b.m??0)*b.qty;
function group(L){const m=new Map();for(const b of L){const k=b.pid+'|'+b.v,g=m.get(k);g?g.qty+=b.qty:m.set(k,{...b,key:k})}return[...m.values()].sort((a,b)=>val(b)-val(a))}
const nm=b=>{const c=byId.get(b.pid);return c?[c.n,c.no,setName(c.g)]:['Card '+b.pid,'','']};

/* ---------- drawing ---------- */
const pic=c=>c.im?`<span class="pic" style="background-image:url(img/s${c.im[0]}.jpg);background-position:${c.im[1]%5*25}% ${(c.im[1]/5|0)*100/3}%"></span>`:`<span class="pic"><img loading="lazy" alt="" src="https://tcgplayer-cdn.tcgplayer.com/product/${+c.p}_200w.jpg" onerror="this.remove()"></span>`;
// One buylist row: picture, name and number, set, how many the team has and how many are left. Pay and market price on the right.
const FIRE='<svg class="fi" viewBox="0 0 24 24" aria-hidden="true"><path d="M12.5 2c.6 3.6 5.5 6 5.5 11.5a6 6 0 0 1-12 0c0-2.8 1.4-4.6 2.9-6 .2 1.9 1 3 2.2 3.4-.5-3.2.2-6.2 1.4-8.9z"/></svg>';
// What you are short on (flagged by card or by set) and cards close to their limit get a badge.
const needOf=c=>!!S?.need&&(S.need.cards.includes(c.p)||S.need.sets.includes(shelf(c))),anyNeed=()=>!!(S?.need?.cards.length||S?.need?.sets.length);
const almost=(k,h)=>k!=null&&h<k&&k-h<=Math.max(2,Math.ceil(k*.15));
function item(c,vd){
  const h=have(c.p),k=cap(c),p=mkt(c,lowMode()?bestV(c):undefined),r=p==null?null:rateFor(c,TOTAL+p),out=k!=null&&h>=k,no=vd&&vd[0]!=='good',near=!no&&almost(k,h);
  const st=no?`<span class="st ${vd[0]}">${esc(vd[1])}</span>`:`<span class="st${near?' warn':''}">${h?FIRE+h+' sold · ':''}${k==null?'No limit':out?'<b class="bad">Filled</b>':near?'almost filled':(k-h)+' left'}</span>`;
  const bdg=no||out?'':needOf(c)?'<span class="bdg need">Need</span>':near?`<span class="bdg low">${k-h} left</span>`:'';
  return `<button class="item${out?' full':''}" data-c="${c.p}">${pic(c)}<span class="it"><b class="nm">${esc(c.n)}${c.no&&!c.n.includes(c.no)?' · '+esc(c.no):''}${bdg}</b><span class="set">${esc(shelf(c))}</span>${st}${note(c)?`<span class="st warn">${esc(note(c))}</span>`:''}</span><span class="rt">${no||r==null||!admin()?'':`<b class="pct mine">${pct(r)}%</b>`}<span class="price">${usd(p)}</span></span></button>`;
}
function find(q){const w=q.toLowerCase().split(/\s+/).filter(Boolean),o=[];if(!w.length)return o;
  for(const c of byId.values())if(w.every(x=>c.q.includes(x)))o.push(c);
  const rank={good:0,warn:1,bad:2};return o.sort((a,b)=>listed(b)-listed(a)||rank[verdict(a)[0]]-rank[verdict(b)[0]]||(mkt(b)??0)-(mkt(a)??0)).slice(0,40)}
let TOTAL=0,sort=store.get('sort','hot'),shown=60,LIST=[],needOnly=false;
const VIEWS=['buy','scan','mine','rates','team','acct'];
function draw(){
  if(!D||!me())return;TOTAL=sum(now(),val);document.body.dataset.v=view;
  for(const v of VIEWS){const b=$('#nav-'+v),on=view===v||v==='acct'&&(view==='past'||view==='rates'&&admin());on?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current')}
  if(view!=='scan')camOff();
  const V=$('#view'),q=$('#q').value.trim();
  if(view==='buy'&&q){chips([]);const r=find(q);LIST=[];V.innerHTML=r.length?`<div class="list">${r.map(c=>item(c,verdict(c))).join('')}</div>`:'<p class="note">No card found. Try just the name, or just the number, such as 116/086.</p>'}
  else({buy:drawBuy,scan:drawScan,mine:drawMine,rates:drawRates,past:drawPast,team:drawTeam,acct:drawAcct})[view](V);
  drawBar();
}
// Opening a set remembers the spot in the full list, so going back lands in the same place.
let spot=0;const openSet=n=>{if(!setF)spot=scrollY;setF=n;shown=60;draw();scrollTo(0,n?0:spot)};
// Every card on the buylist in one list. Hot is what the team is buying most; ties go to the higher price.
const pool=()=>POOL??=[...byId.values()].filter(lowMode()?lowOk:c=>high(c)&&listed(c)||low(c));
const SORTS=[['hot','Hot',FIRE],['best','Best %','',' class="mine adm"'],['down','Price','↓'],['up','Price','↑']];
function chips(names){
  if(document.activeElement?.id==='setF')return;
  $('#chips').innerHTML=`<label class="chip${setF?' on':''}"><span>${esc(setF||'All sets')}</span> ▾<select id="setF" aria-label="Set"><option value="">All sets</option>${names.map(n=>`<option ${n===setF?'selected':''}>${esc(n)}</option>`).join('')}</select></label>`+
    (anyNeed()?`<button id="needF" class="needc" aria-pressed="${needOnly}">Need more</button>`:'')+SORTS.map(([k,t,i,x])=>`<button data-sort="${k}"${x||''} aria-pressed="${sort===k}">${i}${t}</button>`).join('');
}
function drawBuy(V){
  const P=pool(),day=new Map();for(const c of P){const n=shelf(c),d=(c.day||'')+String(c.p).padStart(8,'0');if(!day.has(n)||d>day.get(n))day.set(n,d)}
  const names=[...day.keys()].sort((a,b)=>day.get(b).localeCompare(day.get(a)));   // newest sets first
  if(setF&&!names.includes(setF))setF='';chips(names);
  if(!anyNeed())needOnly=false;
  const K=(setF?P.filter(c=>shelf(c)===setF):P).filter(c=>!needOnly||needOf(c)).map(c=>{const p=mkt(c,lowMode()?bestV(c):undefined)??0;return[c,p,have(c.p)+(needOf(c)?1e6:0),sort==='best'?rateFor(c,TOTAL+p)??0:0]});
  const by=sort==='best'&&!admin()?'hot':sort;K.sort({hot:(a,b)=>b[2]-a[2]||b[1]-a[1],best:(a,b)=>b[3]-a[3]||b[1]-a[1],down:(a,b)=>b[1]-a[1],up:(a,b)=>a[1]-b[1]}[by]||((a,b)=>b[1]-a[1]));
  LIST=K.map(x=>x[0]);shown=Math.max(60,Math.min(shown,LIST.length));
  const ns=setF&&S.need?.sets.includes(setF);
  V.innerHTML=`${live===false?'<p class="warn">No signal. Counts may be out of date.</p>':''}${admin()&&setF?`<div class="needbar"><span>Need more of ${esc(setF)}?</span><button class="sc" data-needset="${esc(setF)}" role="switch" aria-checked="${!!ns}" aria-label="Need more of ${esc(setF)}"><i></i></button></div>`:''}${needOnly&&!LIST.length?'<p class="note">Nothing flagged in this set.</p>':''}<div class="list">${LIST.slice(0,shown).map(c=>item(c)).join('')}</div>${tail()}`;
}
const tail=()=>LIST.length>shown?`<button class="more" id="more">Show more</button>`:`<p class="end">${LIST.length} ${LIST.length===1?'card':'cards'}</p>`;
// Rows are added as you scroll, so a long list opens fast.
function more(){const m=$('#more');if(!m)return;const a=LIST.slice(shown,shown+60);shown+=a.length;$('.list').insertAdjacentHTML('beforeend',a.map(c=>item(c)).join(''));m.outerHTML=tail()}
addEventListener('scroll',()=>{if(view==='buy'&&innerHeight+scrollY>document.documentElement.scrollHeight-900)more()},{passive:true});
const shelf=c=>partner(c.p)?'First Partners':setName(c.g);
const age=new Map();const newest=(n,pool)=>{if(!age.has(n))age.set(n,Math.max(...pool.filter(c=>shelf(c)===n).map(c=>c.p)));return age.get(n)};
const ST={bought:'To hand in',received:'Received',paid:'Paid'};
const lineRows=(L,pay)=>`<ul class="lines">${group(L).map(b=>{const[n,no,g]=nm(b);return `<li><span><b>${b.qty} × ${esc(n)}</b><span class="sub">${esc(no)} · ${esc(g)}</span></span><span style="text-align:right"><b>${usd(b.m)}</b>${pay?`<span class="sub mine">you get ${usd(owed(b))}</span>`:''}</span></li>`}).join('')}</ul>`;
const bucks=n=>'$'+(+n).toLocaleString('en-US');
function payLine(t){if(admin())return'';if(me().rate!=null)return`<p class="note mine">Your rate is ${me().rate}% of market.</p>`;
  const n=tiers().find(x=>x[0]>t);return`<p class="note mine">Your list rate is ${pct(tier(t))}%.<b class="good">What you add next pays ${step(t)[1]}%${n?`, then ${n[1]}% after ${usd(n[0]-t)} more`:''}.</b></p>`}
// The admin sees what the team gets paid here, never their own rate.
function drawRates(V){
  const t=sum(now(),val),fixed=!admin()&&me().rate!=null,T_=tiers(),at=admin()||fixed?null:T_.filter(x=>x[0]<=t).pop(),
    upTo=top=>{const lo=Math.min(fixed?me().rate:T_[0][1],top),hi=fixed?lo:Math.min(Math.max(...T_.map(x=>x[1])),top);return lo===hi?lo:lo+'-'+hi},
    li=(a,p,on)=>`<li${on?' class="on"':''}><span>${a}${on?'<span class="sub">Your list is here</span>':''}</span><span class="num">${p}%</span></li>`;
  V.innerHTML=`<div class="mine"><h2 style="margin-top:0">${admin()?'Team rates':'Your rates'}${fixed?'':` <span class="aside">(up to ${Math.max(...T_.map(x=>x[1]))}%)</span>`}</h2><p class="note">Percent of market price. ${fixed?'':'Each rate covers that part of the list.'}</p>
  <ul class="rates">${fixed?li('Your list',me().rate):T_.map((x,i)=>li(!T_[1]?'Any list':T_[i+1]?`${bucks(x[0]||1)} - ${bucks(T_[i+1][0])}`:`${bucks(x[0])}+`,x[1],x===at)).join('')}</ul>
  ${admin()?`<h2>Set rates <span class="aside">(random, low demand, but will take at lower %s)</span></h2>
  <ul class="rates">${li('Baby shinies, $1 to $10',R().shiny??75)}${li("Half art ex's",R().half??70)}${li('V, and VMAX up to $5',R().v??80)}${li('Trainers up to $10, except 30th Celebration',R().trainer_pay??80)}${CEILINGS.map(([k,n,why])=>li(`${n} (${why})`,upTo(ceil(k)))).join('')}</ul>`:''}</div>`;
}
// How far the list is from the next pay level, in dollars. Rates are not shown here.
function meter(t){
  if(admin()||me().rate!=null)return'';const T_=tiers();if(T_.length<2)return'';
  const nx=T_.find(x=>x[0]>t),pv=[...T_].reverse().find(x=>x[0]<=t)?.[0]||0;
  if(!nx)return`<div class="meter mine"><span class="lab">Top pay level</span><p>Every card on this list pays the most it can.</p></div>`;
  return`<div class="meter mine"><div class="mh"><span class="lab">Next pay level</span><span class="lab good">${usd(nx[0]-t)} to go</span></div><div class="mbar"><i style="width:${Math.max(2,Math.min(100,(t-pv)/(nx[0]-pv)*100)).toFixed(1)}%"></i></div><div class="mh lab mute"><span>${bucks(pv||1)}</span><span>${bucks(nx[0])}</span></div><p>Bring <b>${usd(nx[0]-t)}</b> more in market value and every card after that pays more.</p></div>`;
}
function drawMine(V){
  const L=now();
  V.innerHTML=`<h2 style="margin-top:0">My list</h2>${meter(sum(L,val))}`+(L.length?`<dl><dt>Cards</dt><dd>${sum(L,qty)}</dd><dt>Market value</dt><dd>${usd(sum(L,val))}</dd><dt class="mine">You get</dt><dd class="good mine">${usd(sum(L,owed))}</dd></dl>${payLine(sum(L,val))}${Q.length?`<p class="warn"><b>${Q.length} waiting for signal.</b> They're saved on this phone.</p>`:''}<div class="acts"><button class="pri" id="share">Share list</button><button id="copy">Copy for spreadsheet</button></div>${lineRows(L,1)}
  <h2>Recent buys</h2><ul class="lines">${L.sort((a,b)=>b.at-a.at).slice(0,100).map(b=>`<li><span>${b.qty} × ${esc(nm(b)[0])}<span class="sub">${new Date(b.at).toLocaleString([],{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}${b.wait?' · waiting for signal':''}${b.over?' · <b class="bad">over the limit</b>':''}</span></span>${b.status==='bought'?`<button data-del="${esc(b.id)}">Remove</button>`:`<span class="tag good" style="justify-self:end">${ST[b.status]}</span>`}</li>`).join('')}</ul>`:'<p class="note">Nothing here yet. Scan or tap a card, choose how many, and it shows up here.</p>');
}
function drawAcct(V){
  const off=document.body.classList.contains('scalp');
  V.innerHTML=`<h2 class="pg">Account</h2><p class="note">Signed in as <b>${esc(me().name)}</b>.</p>
  <ul class="menu"><li><button class="sc" id="sc" role="switch" aria-checked="${off}"><span>${admin()?'Scalper mode':'Hide pay'}<small>Hides pay on this phone, for when people can see your screen.</small></span><i></i></button></li>
  ${admin()?'<li><button data-go="rates">Team rates</button></li>':''}<li><button data-go="past">History</button></li><li><button id="help">How it works</button></li></ul>
  ${alertsBox()}<p class="note">TCGplayer market prices from ${esc(D.asOf)}. <span id="off"><span>${window.offlineNote?.()||''}</span></span></p>${admin()?'<button id="out">Sign out</button>':''}`;
}
function drawPast(V){
  const L=mine().filter(b=>b.round!==S.round?.id),by=[...new Set(L.map(b=>b.round))].sort((a,b)=>b-a);
  V.innerHTML='<h2 style="margin-top:0">History</h2>'+(by.length?by.map(r=>{const a=L.filter(b=>b.round===r),st=['bought','received','paid'].filter(s=>a.some(b=>b.status===s));return `<details><summary>${new Date(Math.max(...a.map(b=>b.at))).toLocaleDateString([],{month:'short',day:'numeric',year:'numeric'})}: ${sum(a,qty)} cards<span class="mine">, ${usd(sum(a,owed))}</span> <span class="tag">${st.map(s=>ST[s]).join(', ')}</span></summary>${lineRows(a,1)}</details>`}).join(''):'<p class="note">Finished rounds are kept here.</p>');
}
function drawBar(){if(!me())return;const n=sum(now(),qty);$('#bar').textContent=n>999?'999+':n||''}

/* ---------- team: only the admin account gets any of this from the database ---------- */
function drawTeam(V){
  if(!T){V.innerHTML='<p class="note">Loading your team…</p>';return}
  const r=S.round.id,B=T.buys.filter(b=>b.round===r).map(b=>({...b,at:+new Date(b.at)})),my=me().rate,mem=new Map(T.members.map(m=>[m.id,m]));
  if(who){const m=mem.get(who);if(m)return drawPerson(V,m,T.buys.filter(b=>b.member===who).map(b=>({...b,at:+new Date(b.at)})))}
  const team=B.filter(b=>mem.get(b.member)?.role!=='admin'),over=B.filter(b=>b.over),codes=T.codes.filter(c=>c.active&&c.uses_left>0),s=T.settings;
  // Profit for the round: what the outlet pays you, less team pay, expected rejects and shipping. All live from this round's buys.
  const mk=sum(B,val),out=mk*(my??0)/100,pay=sum(team,owed),rej=out*(s.reject_pct??1.5)/100,ship=+(s.ship_cost??80),pr=out-pay-rej-ship,day=Date.now()-864e5;
  const fill=Object.entries(S.counts||{}).map(([p,n])=>{const c=byId.get(+p),k=c&&cap(c);return c&&k?{c,n:+n,k}:null}).filter(Boolean).sort((a,b)=>b.n/b.k-a.n/a.k||b.n-a.n).slice(0,5);
  const today=T.members.map(m=>{const a=B.filter(b=>b.member===m.id&&b.at>day);return{m,q:sum(a,qty),o:sum(a,owed)}}).filter(x=>x.q).sort((a,b)=>b.q-a.q);
  V.innerHTML=`<h2 style="margin-top:0">${esc(S.round.name)}</h2>
  <div class="cc mine"><span class="lab mute">Profit after costs, estimate</span><div class="ccbig ${pr<0?'bad':'good'}">${usd(pr)}</div><span class="lab mute">${mk?(pr/mk*100).toFixed(1)+'% of '+usd(mk)+' market':'Nothing bought yet this round'}</span>
   <dl><dt>Outlet pays you (${pct(my??0)}%)</dt><dd>${usd(out)}</dd><dt>Team pay</dt><dd>${usd(-pay)}</dd><dt>Rejects (${pct(s.reject_pct??1.5)}%)</dt><dd>${usd(-rej)}</dd><dt>Shipping</dt><dd>${usd(-ship)}</dd></dl></div>
  <div class="two cc2"><div class="cc"><span class="lab mute">Cash for Monday</span><b class="num">${usd(sum(team.filter(b=>b.status!=='paid'),owed))}</b></div><div class="cc"><span class="lab mute">Cards this round</span><b class="num">${sum(B,qty).toLocaleString()}</b></div></div>
  ${fill.length?`<h3 class="lab cch">Filling fastest</h3>${fill.map(x=>{const f=x.n/x.k;return`<div class="heat"><span>${esc(x.c.n)}</span><span class="mbar"><i class="${f>=.85?'r':f>=.5?'y':''}" style="width:${Math.min(100,f*100).toFixed(0)}%"></i></span><span class="lab">${x.n}/${x.k}</span></div>`}).join('')}`:''}
  ${today.length?`<h3 class="lab cch">Last 24 hours</h3>${today.map(x=>`<div class="heat"><span>${esc(x.m.name)}</span><span class="lab mute">${x.q} cards</span><b>${usd(x.o)}</b></div>`).join('')}`:''}
  ${over.length?`<p class="warn" style="margin:14px 0 0"><b>Bought over the limit without signal</b></p><ul class="lines">${over.map(b=>`<li><span>${b.qty} × ${esc(nm(b)[0])}<span class="sub">${esc(nm(b)[1])} · ${esc(mem.get(b.member)?.name)}</span></span><button data-del="${esc(b.id)}">Remove</button></li>`).join('')}</ul>`:''}
  <h2>People</h2>${T.members.map(m=>{const a=B.filter(b=>b.member===m.id);return `<button class="person" data-who="${esc(m.id)}"><span><b>${esc(m.name)}</b>${m.role==='admin'?' <span class="tag">You</span>':''}${m.active?'':' <span class="tag bad">No access</span>'}<span class="sub">${sum(a,qty)} cards, ${usd(sum(a,val))} market<span class="mine"> · ${m.rate==null?'standard pay':m.rate+'%'}</span></span></span><span class="num mine" style="font-size:22px">${usd(sum(a,owed))}</span></button>`}).join('')}
  <h2>Invite someone</h2><p class="note">Create a code for each person, then tap Send. The message has the link, their code and your rules. Each code works once.</p><div class="two"><div><label for="cl">Who is it for?</label><input id="cl" maxlength="40" autocomplete="off"></div><div><label for="cr">Own pay rate, %</label><input id="cr" inputmode="decimal" placeholder="Standard"></div></div><p class="sub" style="margin:6px 0 0">Leave the rate empty for standard pay.</p><div class="acts"><button class="pri" id="mk">Create invite</button><button id="lk">Share link only</button></div>
  ${codes.length?`<ul class="lines">${codes.map(c=>`<li><span><span class="codeb">${esc(c.code.slice(0,4))} ${esc(c.code.slice(4))}</span><span class="sub">${esc(c.label||'No name')} · ${c.rate==null?'standard pay':c.rate+'%'}</span></span><span class="two"><button data-inv="${esc(c.code)}">Send</button><button data-kill="${c.id}">Cancel</button></span></li>`).join('')}</ul>`:''}
  <h2>What the team buys</h2><p class="note">Switch any time. Everything set up for the full buylist is kept.</p><div class="seg" role="group" aria-label="What the team buys"><button data-mode="full" aria-pressed="${s.mode!=='low'}">Full buylist</button><button data-mode="low" aria-pressed="${s.mode==='low'}">Low end</button></div>
  <div class="two"><div><label for="lcap">Limit, up to $${(+(s.low_split??5.5)).toFixed(2)}</label><input id="lcap" inputmode="numeric" value="${s.cap_lowmode??35}"></div><div><label for="lcap2">Limit, over $${(+(s.low_split??5.5)).toFixed(2)}</label><input id="lcap2" inputmode="numeric" value="${s.cap_lowmode_hi??20}"></div></div><p class="sub" style="margin:6px 0 0">${s.mode==='low'?`Low end is on: Sun & Moon and newer, ${LOWNAME()}: full arts, half art ex, V and GX, and baby shinies. Trainers must be Supporters. No items, tools, stadiums, 30th Celebration, reverse holos, stamps or special holos. Tap Low end again to save new limits.`:'Pay stays the same in both.'}</p>
  <h2>Limits${s.mode==='low'?' (full buylist)':''}</h2><p class="note">How many of each card the whole team can buy. Leave either of the first two empty for no limit. Cards under $1, all 30th Celebration cards and First Partners use the other limits.</p><div class="two"><div><label for="lm">$1 to $10</label><input id="lm" inputmode="numeric" placeholder="No limit" value="${s.cap_mid??''}"></div><div><label for="ll">Others under $${s.price_line}</label><input id="ll" inputmode="numeric" placeholder="No limit" value="${s.cap_low??''}"></div><div><label for="lh">$${s.price_line} and up</label><input id="lh" inputmode="numeric" value="${s.cap_high}"></div><div><label for="lt">Other trainers</label><input id="lt" inputmode="numeric" value="${s.cap_trainer}"></div></div><h2>Standard pay</h2><p class="note">Based on the market value someone brings in during a round. Each rate covers only the amount above its mark, so a $2,500 list is paid part at the first rate and part at the second. Use the empty row to add one, or clear a row to remove it.</p>${[...tiers(),null].slice(0,6).map((t,i)=>{return `<div class="two"><div><label for="ta${i}">From, $</label><input id="ta${i}" inputmode="decimal" ${i?'':'disabled'} value="${t?t[0]:''}"></div><div><label for="tp${i}">Pay, %</label><input id="tp${i}" inputmode="decimal" value="${t?t[1]:''}"></div></div>`}).join('')}<div class="two"><div><label for="ts">Baby shinies, %</label><input id="ts" inputmode="decimal" value="${s.shiny_rate}"></div><div><label for="th">Half art ex's, %</label><input id="th" inputmode="decimal" value="${s.half_rate}"></div><div><label for="tt">Trainers up to $10, %</label><input id="tt" inputmode="decimal" value="${s.trainer_rate}"></div><div><label for="tv">V, VMAX up to $5, %</label><input id="tv" inputmode="decimal" value="${s.v_rate}"></div>${CEILINGS.map(([k,n])=>`<div><label for="max-${k}">${n} max, %</label><input id="max-${k}" inputmode="decimal" value="${s.ceilings[k]}"></div>`).join('')}</div><div class="acts"><button class="pri" id="lim">Save</button></div>
  <h2>Costs</h2><p class="note">Used for the profit estimate at the top. Nobody else sees them.</p><div class="two"><div><label for="cship">Shipping per round, $</label><input id="cship" inputmode="decimal" value="${s.ship_cost??80}"></div><div><label for="crej">Rejects, %</label><input id="crej" inputmode="decimal" value="${s.reject_pct??1.5}"></div></div><div class="acts"><button id="costs">Save costs</button></div>
  <h2>Finish this round</h2><p class="note">Starts everyone's counts from zero. Everything so far is kept in History.</p><div class="acts"><button id="tcopy">Copy team sheet</button><button id="nr">Start a new round</button></div>`;
}
function drawPerson(V,m,A){
  const r=S.round.id,c=A.filter(b=>b.round===r),un=A.filter(b=>b.status==='bought'),rc=A.filter(b=>b.status==='received');
  V.innerHTML=`<button class="link" id="back">Back to team</button><h2 style="margin-top:10px">${esc(m.name)}</h2><div class="stats"><span><span class="num">${sum(c,qty)}</span><small>cards this round</small></span><span><span class="num">${usd(sum(c,val))}</span><small>market value</small></span><span class="mine"><span class="num">${usd(sum(A.filter(b=>b.status!=='paid'),owed))}</span><small>not paid yet</small></span></div>
  ${m.role==='admin'?'':`<div class="acts" style="flex-wrap:wrap"><button data-st="received" ${un.length?'':'disabled'}>Received all (${sum(un,qty)})</button><button data-st="paid" ${rc.length?'':'disabled'}>Paid for received (${sum(rc,qty)})</button></div>`}
  <fieldset><legend>Settings</legend><div class="two"><div><label for="pn">Name</label><input id="pn" maxlength="40" value="${esc(m.name)}"></div><div><label for="pr">${m.role==='admin'?'What you get paid':'Own pay rate'}, %</label><input id="pr" inputmode="decimal" ${m.role==='admin'?'':'placeholder="Standard"'} value="${m.rate??''}"></div></div><p class="sub" style="margin:8px 0 0">${m.role==='admin'?'':'Leave the rate empty for standard pay. '}A change covers this round, except cards already paid.</p><div class="acts"><button class="pri" id="ps">Save</button>${m.role==='admin'?'':`<button id="pa">${m.active?'Pause access':'Give access back'}</button>`}</div></fieldset>
  ${m.role==='admin'?'':`<div class="acts"><button id="px" class="bad" style="flex:1">Remove from team</button></div><p class="sub" style="margin:6px 0 0">Deletes their name and every card they logged. This can't be undone.</p>`}
  <h2>Cards</h2>${A.length?`<ul class="lines">${A.slice(0,300).map(b=>{const[n,no,g]=nm(b);return `<li><span>${b.qty} × ${esc(n)}<span class="sub">${esc(no)} · ${esc(g)} · ${usd(b.m)}${b.over?' · <b class="bad">over the limit</b>':''}</span></span><span class="two" style="align-items:center"><span class="tag">${ST[b.status]}</span><button data-del="${esc(b.id)}">Remove</button></span></li>`}).join('')}</ul>`:'<p class="note">No cards yet.</p>'}`;
}

/* ---------- card sheet ---------- */
const WHY={limit_reached:d=>+d?`Someone got there first. Only ${+d} left.`:'Someone got there first. None left.',not_a_member:()=>'You no longer have access.',not_wanted:()=>'This card is not wanted at its current price.',bad_quantity:()=>'Enter between 1 and 200.',unknown_card:()=>'This card is not in the team list yet.',busy:()=>'Too many tries. Wait a minute.',offline:()=>'No signal. Try again in a moment.',signed_out:()=>'Please sign in again.'};
const why=e=>(WHY[e.code]||(()=>'That did not work. Try again.'))(e.detail);
function openCard(c){
  const d=$('#dlg'),vd=verdict(c);let v=lowMode()?bestV(c):c.v[0]?.[0]||'';const o=ov.get(c.p);
  d.innerHTML=`<div class="dh">${pic(c)}<div><h3>${esc(c.n)}</h3><span class="sub">${esc(c.no)} · ${esc(setName(c.g))}</span><p class="verdict ${vd[0]}">${esc(vd[1])}</p>${note(c)?`<p class="warn" style="margin:6px 0 0">${esc(note(c))}</p>`:''}</div></div>
  ${c.v.length>1?`<label for="dv">Version</label><select id="dv" style="width:100%">${c.v.map(a=>`<option value="${esc(a[0])}" ${a[0]===v?'selected':''}>${esc(a[0])}, ${usd(a[1])}</option>`).join('')}</select>`:''}
  <dl id="dd"></dl><label for="dq">How many are you buying?</label><div class="step"><button type="button" data-n="-1" aria-label="One fewer">−</button><input id="dq" inputmode="numeric" value="1"><button type="button" data-n="1" aria-label="One more">+</button></div>
  <p id="dw" class="verdict" role="status"></p><div class="acts"><button type="button" id="dx">Close</button><button type="button" class="pri" id="dl"></button></div>
  ${admin()?`<fieldset><legend>Admin</legend><div class="needbar" style="margin:4px 0 0"><span>Need more of this card</span><button class="sc" id="aneed" type="button" role="switch" aria-checked="${!!S.need?.cards.includes(c.p)}" aria-label="Need more of this card"><i></i></button></div><label for="ao">Buylist</label><select id="ao" style="width:100%"><option value="">Standard rules</option><option value="1" ${o?.listed===true?'selected':''}>Always on the list</option><option value="0" ${o?.listed===false?'selected':''}>Not wanted</option></select><div class="two"><div><label for="ac">Limit</label><input id="ac" inputmode="numeric" placeholder="Standard" value="${o?.cap??''}"></div><div><label for="an">Note</label><input id="an" maxlength="120" value="${esc(o?.note||'')}"></div></div><div class="acts"><button type="button" id="as">Save for everyone</button></div></fieldset>`:''}`;
  let stop='';
  const upd=()=>{const k=cap(c),l=left(c),p=mkt(c,v),n=parseInt($('#dq').value)||0,r=rateFor(c,sum(now(),val)+(p??0)*Math.max(1,n)),no=barred(c,v),ok=!no&&n>=1&&n<=200&&(l==null||n<=l);
    $('#dd').innerHTML=`<dt>Market price</dt><dd>${usd(p)}</dd>${no?'':`${r==null?'':`<dt class="mine">You get${admin()?` (${pct(r)}%)`:''}</dt><dd class="good mine">${usd(p==null?null:p*r/100)}</dd>`}<dt>${k==null?'Limit':'Left for the team'}</dt><dd>${k==null?'None':`${l} of ${k}`}</dd>`}`;
    const w=$('#dw');w.className='verdict '+(stop||!ok?'bad':'');w.textContent=stop||(no?(lowMode()?'Not wanted: '+lowWhy(c,v)+'.':isShiny(c)&&mkt(c)>10?'Baby shinies over $10 can\'t be added.':'Cards under $1 can\'t be added.'):n<1||n>200?'Enter between 1 and 200.':l===0?'All taken.':!ok?`Only ${l} left.`:l==null?'':`${l-n} left after this.`);
    const b=$('#dl');b.disabled=!ok;b.textContent=no?'Not buying':vd[0]==='bad'?'Add anyway':'Lock it in'};
  d.oninput=e=>{stop='';if(e.target.id==='dv')v=e.target.value;if(['dv','dq'].includes(e.target.id))upd()};
  d.onclick=async e=>{
    const t=e.target;if(t===d||t.id==='dx')return d.close();
    if(t.dataset?.n){stop='';$('#dq').value=Math.max(1,(parseInt($('#dq').value)||0)+ +t.dataset.n);return upd()}
    if(t.closest('#aneed')){const b=t.closest('#aneed'),on=b.getAttribute('aria-checked')!=='true';b.disabled=true;
      try{await rpc('admin_set_need',{p_pid:c.p,p_need:on});b.setAttribute('aria-checked',on);await refresh()}catch(x){stop=why(x);upd()}b.disabled=false;return}
    if(t.id==='as'){t.disabled=true;const a=$('#ao').value,k=$('#ac').value.trim();
      try{await rpc('admin_set_card',{p_pid:c.p,p_listed:a===''?null:a==='1',p_cap:k===''?null:Math.max(0,parseInt(k)||0),p_note:$('#an').value});d.close();say('Saved for everyone.');await refresh()}catch(x){t.disabled=false;stop=why(x);upd()}return}
    if(t.id==='dl'){const n=parseInt($('#dq').value);t.disabled=true;t.textContent='Saving…';
      const b={id:uid(),pid:c.p,v,qty:n,at:Date.now()};
      try{await rpc('add_buy',{p_id:b.id,p_pid:b.pid,p_variant:v,p_qty:n});S.counts[c.p]=(+S.counts[c.p]||0)+n;d.close();say(`Locked in ${n} × ${c.n}.`);refresh()}
      catch(x){if(x.code==='offline'){Q.push(b);store.set('queue',Q);live=false;d.close();say(`No signal. ${n} × ${c.n} is saved on this phone and will sync later.`);draw();return}
        stop=why(x);await sync();upd()}}
  };
  upd();d.showModal();
}
$('#dlg').addEventListener('close',()=>{if(me())draw()});

/* ---------- photo: compare the picture itself, on this device ---------- */
let matcher=null;
const loadMatcher=()=>matcher??=fetch('prints.json?v=fb6bd053de').then(r=>{if(!r.ok)throw r.status;return r.json()}).then(j=>Matcher(j)).catch(e=>{matcher=null;throw e});
// A photo from the camera roll or the phone's camera app, when the live camera can't be used.
async function scan(f){go('scan');say('Matching your photo…');
  try{const[m,b]=await Promise.all([loadMatcher(),createImageBitmap(f)]);await new Promise(r=>setTimeout(r,30));const h=m.find(b);b.close?.();say('');found(h)||say('Not sure about this one. Fill the frame with one card and avoid glare.',true)}catch{say('That photo could not be matched. Try again, or search by name.',true)}}
// A match goes to the top of the tray. Cards that share the same art come together, so the right printing can be picked.
function found(h){
  const L=h.filter(x=>byId.has(x.pid));if(!(L[0]?.score>=SURE))return false;
  const pids=L.filter(x=>x.score>L[0].score-.05).slice(0,4).map(x=>x.pid);
  scans=[{pids,at:Date.now()},...scans.filter(x=>x.pids.join()!==pids.join())].slice(0,30);navigator.vibrate?.(40);drawTray();return true;
}

/* ---------- Scan tab: live camera on top, scanned cards below ---------- */
let scans=[],cam=null;
const READY='Tap here to scan',tip=t=>{const e=$('#tip');if(e)e.textContent=t},nap=t=>new Promise(r=>setTimeout(r,t));
const camOff=()=>{cam?.s?.getTracks().forEach(t=>t.stop());cam=null};
const HAND='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V10m0-.5a1.5 1.5 0 0 1 3 0V11m0-.5a1.5 1.5 0 0 1 3 0v4.5a6 6 0 0 1-6 6h-.6a6 6 0 0 1-4.6-2.2L4.2 15a1.5 1.5 0 0 1 2.3-1.9L9 15.5"/></svg>';
function drawScan(V){
  if(!$('#cam')){V.innerHTML=`<div id="cam"><video playsinline muted autoplay></video><div class="f"><i></i><i></i><i></i><i></i></div><div class="tap">${HAND}<b id="tip" role="status">${READY}</b></div><span class="lang">Pokémon · English</span></div>
    <div class="tray"><div class="trh"><button class="lnk" id="sclear">Clear</button></div><div id="tray"></div></div>`;camOn()}
  drawTray();
}
function drawTray(){const t=$('#tray');if(!t)return;$('#cam')?.classList.toggle('used',scans.length>0);
  t.innerHTML=scans.length?scans.map(x=>{const L=x.pids.map(p=>byId.get(p));return(L.length>1?'<p class="pick">Same art, more than one printing. Match the number.</p>':'')+L.map(c=>item(c,verdict(c))).join('')}).join(''):'<div class="empty"><b>Tap above to scan</b><span>Your scanned cards show up here</span></div>'}
async function camOn(){
  if(cam)return;const me_={busy:true};cam=me_;
  if(!navigator.mediaDevices?.getUserMedia){me_.none=true;return tip('Tap here to take a photo')}
  tip('Starting camera…');
  try{
    const s=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}}});
    if(cam!==me_)return s.getTracks().forEach(t=>t.stop());me_.s=s;const v=$('#cam video');v.srcObject=s;await v.play();
    tip('Getting ready…');me_.m=await loadMatcher();if(cam!==me_)return;me_.busy=false;tip(READY);
  }catch(e){if(cam!==me_)return;me_.none=true;me_.busy=false;tip(e?.name==='NotAllowedError'?'Camera is blocked. Tap to take a photo instead':'Tap here to take a photo')}
}
function grab(){ // the frame plus a margin, cut from the video at the size it is shown
  const v=$('#cam video'),f=$('#cam .f').getBoundingClientRect(),V=v.getBoundingClientRect(),k=Math.max(V.width/v.videoWidth,V.height/v.videoHeight);
  const ox=(v.videoWidth*k-V.width)/2,oy=(v.videoHeight*k-V.height)/2,p=f.width*.14,c=document.createElement('canvas'),w=f.width+2*p,h=f.height+2*p;
  c.width=360;c.height=Math.round(360*h/w);c.getContext('2d').drawImage(v,(f.left-p-V.left+ox)/k,(f.top-p-V.top+oy)/k,w/k,h/k,0,0,c.width,c.height);
  return[c,f.width/w];
}
// Looks only when tapped, and only at the card in the frame. A few quick looks per tap, so a small shake does not spoil it.
async function shoot(){
  const me_=cam;if(!me_)return;if(me_.none)return $('#photo').click();if(me_.busy||!me_.m)return;
  me_.busy=true;const box=$('#cam');box.classList.add('busy');tip('Scanning…');let best=[];
  try{for(let n=0;n<5;n++){await nap(n?70:20);if(cam!==me_)return;
    const[c,w]=grab(),r=me_.m.track(c,w,n%2===1).filter(x=>byId.has(x.pid));if(r[0]&&(!best[0]||r[0].score>best[0].score))best=r;if(best[0]?.score>=SURE)break}}catch{best=[]}
  if(cam!==me_)return;me_.busy=false;box.classList.remove('busy');
  tip(found(best)?READY:'Not sure. Fill the frame, avoid glare, tap again');
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)camOff();else if(view==='scan'&&me()&&$('#cam'))camOn()});
window.APP={loadMatcher,openCard,byId,SURE};

/* ---------- invites: the message, the welcome page and the rules ---------- */
// Change the rules here. They show on the welcome page, in the invite message and under the ? button.
const RULES=[['NM only','Every card must be near mint.'],
  ['Hand cards in unsleeved','Put them in an empty ETB or a white row box. Drop them off, or I pick them up.'],
  ['Bigger lists pay more','Your payout rate goes up as your list grows.'],
  ['Loyalty counts','I\'m looking for steady volume from people who stick with it, not just leftovers you couldn\'t sell elsewhere.']];
const rulesHtml=()=>`<ul class="house">${RULES.filter((_,i)=>!(i===2&&!admin()&&me()?.rate!=null)).map(([h,t])=>`<li><b>${esc(h)}</b>${esc(t)}</li>`).join('')}</ul>`;
const spaced=c=>c.slice(0,4)+' '+c.slice(4),home=()=>location.origin+location.pathname;
// The message you send. No percentages here or on the welcome page: people see the rates in the app. A fixed rate person gets no line about bigger lists.
const invite=(code,fixed)=>`You're invited to buy cards with my team!

1. Open this link on your phone
${home()}${code?'#join='+code:''}

2. Add it to your home screen
iPhone (Safari): Share > Add to Home Screen
Android (Chrome): 3 dots > Add to Home screen

3. Open Buylist from your home screen
${code?`Your code: ${spaced(code)} (works once)`:'I\'ll send you a code to get in'}

Rules
${['NM cards only','Unsleeved, in an empty ETB or white row box','Drop them off, or I pick them up',...(fixed?[]:['Volume matters, bigger lists pay more']),'All rates are listed in the app','Loyalty is valued'].map(x=>'• '+x).join('\n')}`;
// Small pictures of the buttons to look for.
const ICON={share:'<path d="M12 15V3m0 0L8 7m4-4 4 4M7 10H5v11h14V10h-2"/>',add:'<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8m-4-4h8"/>',dots:'<path d="M12 5h.01M12 12h.01M12 19h.01" stroke-width="4"/>'};
const icon=k=>k?`<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`:'';
const installed=()=>matchMedia('(display-mode: standalone)').matches||!!navigator.standalone;
const linkCode=()=>((location.hash.match(/^#join=([A-Za-z0-9]{6,12})$/)||[])[1]||'').toUpperCase();
let installer=null;addEventListener('beforeinstallprompt',e=>{e.preventDefault();installer=e;if($('#hi'))welcome()});addEventListener('hashchange',()=>{if($('#hi'))welcome()});
// Shown to anyone who opens the link in a browser. The app on the home screen goes straight to the access code.
function welcome(){
  document.body.classList.add('out');say('');
  const ua=navigator.userAgent,ios=/iPhone|iPad|iPod/.test(ua)||/Macintosh/.test(ua)&&navigator.maxTouchPoints>1,droid=/Android/.test(ua),code=linkCode(),
    inside=/Instagram|FBAN|FBAV|FB_IAB|Messenger|Snapchat|TikTok|musical_ly|Discord/i.test(ua),last=['Open Buylist from your home screen',`Enter your access code and your name there${ios?', not on this page':''}.`],
    steps=[...(inside?[[`Open this page in ${ios?'Safari':'Chrome'}`,'Tap the menu in the corner and choose to open it in your browser.']]:[]),
      ...(ios?[['Tap the Share button','It\'s the square with an arrow. If you don\'t see it, tap the three dots first.','share'],['Choose Add to Home Screen','Scroll down to find it, then tap Add.','add'],last]
      :droid?[...(installer?[]:[['Open the browser menu','Tap the three dots in the corner.','dots'],['Choose Add to Home screen','Then tap Install or Add.','add']]),last]
      :[['Open this link on your phone','The app uses your phone\'s camera to scan cards.']])];
  $('#view').innerHTML=`<div id="hi"><h2 style="margin-top:4px">Buy cards with the team</h2><p class="note">Scan a card to see if it's wanted, the market price and how many are left, then lock it in.</p>
  <h3>Get the app</h3>${installer&&!ios?'<button class="pri wide" id="hiI">Install Buylist</button>':''}<ol class="how">${steps.map(([h,t,k])=>`<li><b>${esc(h)}${icon(k)}</b>${esc(t)}</li>`).join('')}</ol>
  ${code?`<div class="yourcode"><span><span class="sub">Your access code, works once</span><span class="codeb">${esc(spaced(code))}</span></span><button id="hiC">Copy code</button></div>`:'<p class="note">No access code yet? Ask the person who sent you this link.</p>'}
  <h3>The rules</h3>${rulesHtml()}
  <button class="wide" id="hiG">${ios||droid?'Use it in this browser instead':'Enter an access code here'}</button><p><button class="link" id="hiA">Admin sign in</button></p></div>`;
  $('#hi').onclick=async e=>{const i=e.target.id;
    if(i==='hiG')joinScreen();if(i==='hiA')joinScreen('',true);
    if(i==='hiI'){const p=installer;installer=null;await p.prompt();welcome()}
    if(i==='hiC')try{await navigator.clipboard.writeText(code);e.target.textContent='Copied'}catch{e.target.textContent='Press and hold the code'}};
  scrollTo(0,0);
}

/* ---------- joining and signing in ---------- */
function joinScreen(msg,owner){
  document.body.classList.add('out');say(msg||'',!!msg);const pre=linkCode();scrollTo(0,0);
  $('#view').innerHTML=`<form id="join"><img src="icons/192.png?v=855dfecaf9" width="96" height="96" alt="">${owner?`<h2>Sign in</h2><label for="em">Email</label><input id="em" type="email" autocomplete="username" required><label for="pw">Password</label><input id="pw" type="password" autocomplete="current-password" required><button class="pri">Sign in</button><p><button type="button" class="link" id="swap">I have an access code</button></p>`
    :`<h2>Join the team</h2><p class="note">Enter the access code you were sent. It works once, so use it on the phone you'll take to shows.</p><label for="code">Access code</label><input id="code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="12" value="${esc(pre)}" required><label for="nm">Your name</label><input id="nm" autocomplete="name" maxlength="40" required><button class="pri">Join</button><p><button type="button" class="link" id="swap">Admin sign in</button></p>`}</form>`;
  $('#swap').onclick=()=>joinScreen('',!owner);
  $('#join').onsubmit=async e=>{e.preventDefault();const b=$('#join .pri'),t=b.textContent;b.disabled=true;b.textContent='One moment…';say('');
    try{
      if(owner)keep(await http('/auth/v1/token?grant_type=password',{email:$('#em').value.trim(),password:$('#pw').value}));
      else{let ok=false;if(session)try{await token();ok=true}catch(x){if(x.code!=='signed_out')throw x}
        if(!ok)keep(await http('/auth/v1/signup',{data:{}}));
        await rpc('join_team',{p_code:$('#code').value,p_name:$('#nm').value})}
      const s=await rpc('sync');if(!s.me)throw new Fail('no_team');live=true;take(s);if(location.hash)history.replaceState(null,'',location.pathname);await carry();view='buy';draw();if(!store.get('intro'))intro();
    }catch(x){b.disabled=false;b.textContent=t;say({bad_code:'That code does not work. Check it, or ask for a new one.',bad_name:'Enter your name.',invalid_credentials:'Wrong email or password.',already_joined:'This phone no longer has access. Ask the person who invited you.',no_team:'This account is not on the team yet.'}[x.code]||why(x),true)}};
}
// Buys logged before accounts existed lived only on this phone. Bring the open ones along once.
async function carry(){
  const K='buylist:',ks=Object.keys(localStorage),sent=new Set(ks.filter(k=>k.startsWith(K+'subs/')).flatMap(k=>store.get(k)?.ids||[])),
    old=ks.filter(k=>k.startsWith(K+'buys/')).map(k=>[k.slice(K.length+5),store.get(k)]).filter(([i,b])=>b&&!sent.has(i)&&byId.has(b.pid));
  if(store.get('carried')||!old.length)return;
  Q.push(...old.map(([i,b])=>({id:('old-'+i).toLowerCase().slice(0,40),pid:b.pid,v:b.v||'',qty:b.qty,at:b.at})));store.set('queue',Q);store.set('carried',1);await sync();say(`Brought over ${old.length} earlier ${old.length===1?'buy':'buys'} from this phone.`);
}
function intro(){
  const d=$('#intro'),app=installed();
  d.innerHTML=`<img src="icons/192.png?v=855dfecaf9" width="72" height="72" alt="" style="border-radius:16px"><h3 style="font-size:32px;margin:10px 0 4px">Know what to buy at any table</h3>
  <ol class="how"><li><b>Scan a card</b>Line it up in the frame and tap the screen, or search by name.</li><li><b>Check the answer</b>See if it's wanted, the market price and how many are left.</li><li><b>Add it to your list</b>Every card is first come, first served. Adding one locks it in for you.</li></ol><h3 class="ih">The rules</h3>${rulesHtml()}
  <p class="note" style="margin:0">Prices follow the market and can change.${app?'':' For one-tap access, use your browser’s Share or menu button and choose Add to Home Screen.'}</p><div class="acts"><button class="pri" id="inx">Get started</button></div>`;
  d.onclick=e=>{if(e.target===d||e.target.id==='inx'){d.close();store.set('intro',1);setTimeout(askAlerts,400)}};d.showModal();d.scrollTop=0;
}

/* ---------- phone notifications: only when a card gets filled ---------- */
const canAlert=()=>'serviceWorker'in navigator&&'PushManager'in window&&'Notification'in window;
const worker=()=>Promise.race([navigator.serviceWorker.ready,new Promise((_,no)=>setTimeout(()=>no(new Fail('no_worker')),8000))]);
const keyBytes=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0)),sameKey=(a,b)=>!!a&&b64u(a)===b,b64u=a=>btoa(String.fromCharCode(...new Uint8Array(a))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
async function register(){
  const reg=await worker(),{key}=await rpc('alerts_key');if(!key)throw new Fail('no_key');
  let s=await reg.pushManager.getSubscription();if(s&&!sameKey(s.options?.applicationServerKey,key)){await s.unsubscribe();s=null}
  s??=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:keyBytes(key)});const j=s.toJSON();
  await rpc('alerts_on',{p_endpoint:j.endpoint,p_p256dh:j.keys.p256dh,p_auth:j.keys.auth});store.set('alerts',{e:j.endpoint,at:Date.now()});
}
// The phone only lets us ask straight after a tap, so asking always comes first.
async function alertsOn(){
  const p=await Notification.requestPermission();store.set('askalerts',1);
  if(p!=='granted')return say(p==='denied'?'Notifications are blocked for Buylist. You can allow them in your phone settings.':'Notifications are still off.',true);
  try{await register();say('Card alerts are on.')}catch{say('Card alerts could not be turned on. Check your signal and try again.',true)}
}
async function alertsOff(){
  const on=store.get('alerts');store.del('alerts');
  try{const s=await(await worker()).pushManager.getSubscription();if(s)await s.unsubscribe()}catch{}
  if(on?.e)try{await rpc('alerts_off',{p_endpoint:on.e})}catch{}
}
// Phones change the address now and then. Check it when the app opens, at most once a day unless it changed.
async function keepAlerts(){
  const on=store.get('alerts');if(!on||!me()||!canAlert()||Notification.permission!=='granted')return;
  try{const s=await(await worker()).pushManager.getSubscription();if(!s||s.endpoint!==on.e||Date.now()-on.at>864e5)await register()}catch{}
}
const alertsBox=()=>{const on=canAlert()&&store.get('alerts')&&Notification.permission==='granted';
  return `<h2>Card alerts</h2><p class="note">A notification when the team fills a card. Nothing else.</p>${canAlert()?`<button id="${on?'alOff':'alOn'}">${on?'Turn off':'Turn on'}</button>`:`<p class="note">${/iPhone|iPad/.test(navigator.userAgent)&&!installed()?'Add Buylist to your home screen to get these.':'This browser can\'t show notifications.'}</p>`}`};
// Asked once, after joining.
function askAlerts(){
  if(!me()||!live||!canAlert()||Notification.permission!=='default'||store.get('askalerts')||!store.get('intro')||document.querySelector('dialog[open]'))return;
  const d=$('#intro');d.innerHTML=`<h3 style="font-size:30px">Know when a card is filled</h3><p class="note" style="margin:8px 0 0">Get a notification when the team hits the limit on a card, so you don't buy extras. That's the only one you'll get.</p><div class="acts"><button id="anN">Not now</button><button class="pri" id="anY">Turn on alerts</button></div>`;
  d.onclick=e=>{const i=e.target.id;if(i==='anY'){alertsOn();d.close()}else if(i==='anN'||e.target===d){store.set('askalerts',1);d.close()}};d.showModal();
}

/* ---------- events ---------- */
const hide=on=>{document.body.classList.toggle('scalp',on);$('#sc')?.setAttribute('aria-checked',on);store.set('hidepay',on)};hide(store.get('hidepay',false));
for(const t of['gesturestart','gesturechange'])document.addEventListener(t,e=>e.preventDefault(),{passive:false});
// iPhones can still slide the whole page, so a drag that starts out sideways is stopped here. Up and down is left alone.
{let x=0,y=0,way=0;addEventListener('touchstart',e=>{x=e.touches[0].clientX;y=e.touches[0].clientY;way=0},{passive:true});
addEventListener('touchmove',e=>{const t=e.touches[0],a=Math.abs(t.clientX-x),b=Math.abs(t.clientY-y);if(!way&&a+b>3)way=a>b?1:2;
  if((way===1||e.touches.length>1)&&e.cancelable&&!/^(INPUT|TEXTAREA)$/.test(e.target.tagName))e.preventDefault()},{passive:false})}
function go(v){view=v;who=null;if(v!=='buy')$('#q').value='';say('');shown=60;if(v!=='scan')camOff();draw();scrollTo(0,0);if(v==='team')refresh()}
for(const v of VIEWS)$('#nav-'+v).onclick=()=>{if(v==='buy'&&view==='buy'&&!$('#q').value)setF='';go(v)};       // tapping Buylist again closes the open set
$('#q').oninput=()=>{view='buy';shown=60;say('');draw()};
$('#chips').onclick=e=>{if(e.target.closest('#needF')){needOnly=!needOnly;shown=60;draw();return scrollTo(0,0)}const b=e.target.closest('[data-sort]');if(!b)return;sort=b.dataset.sort;store.set('sort',sort);shown=60;draw();scrollTo(0,0)};
$('#chips').onchange=e=>{if(e.target.id==='setF'){e.target.blur();openSet(e.target.value)}};
$('#photo').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)scan(f)};
const sure=(b,t)=>{if(b.dataset.sure)return true;b.dataset.sure=1;b.textContent=t;return false};
const copy=async(rows,msg)=>{await navigator.clipboard.writeText(rows.map(r=>r.map(x=>{x=String(x??'').replace(/[\t\r\n]+/g,' ');return /^[=+@-]/.test(x)?"'"+x:x}).join('\t')).join('\n'));say(msg);scrollTo(0,0)};
const send=async text=>{if(navigator.share){try{return await navigator.share({text})}catch(x){if(x?.name==='AbortError')return}}await navigator.clipboard.writeText(text);say('Copied. Paste it into a message.');scrollTo(0,0)};
const num=(s,lo,hi)=>{const n=parseFloat($(s).value);return isFinite(n)?Math.min(hi,Math.max(lo,n)):null};
$('#view').addEventListener('click',async e=>{
  const c=e.target.closest('[data-c]');if(c)return openCard(byId.get(+c.dataset.c));
  if(e.target.closest('#cam'))return shoot();
  const b=e.target.closest('button');if(!b||b.closest('#join'))return;const d=b.dataset;
  try{
    if(b.id==='more')return more();
    if(b.id==='sclear'){scans=[];return drawTray()}
    if(b.id==='sc'){hide(!document.body.classList.contains('scalp'));return}
    if(b.id==='help')return intro();
    if(d.go)return go(d.go);
    if(d.seg){seg=d.seg;setF='';spot=0;return draw()}
    if(d.set)return openSet(d.set);
    if(b.id==='allS')return openSet('');
    if(d.del){if(!sure(b,'Tap again'))return;b.disabled=true;if(Q.some(x=>x.id===d.del)){Q=Q.filter(x=>x.id!==d.del);store.set('queue',Q)}else await rpc('remove_buy',{p_id:d.del});b.blur();return void await refresh()}
    if(b.id==='share'){const L=now();return void await send(group(L).map(x=>{const[n,no,g]=nm(x);return `${x.qty}x ${n} ${no} (${g}) ${usd(x.m)}`}).join('\n')+`\n\n${sum(L,qty)} cards, ${usd(sum(L,val))} market`)}
    if(b.id==='copy')return void await copy([['Qty','Card','Number','Set','Version','Market each'],...group(now()).map(x=>[x.qty,...nm(x),x.v,x.m??''])],'Copied. Paste it into a spreadsheet.');
    if(b.id==='alOn')return void await alertsOn().then(()=>{b.blur();if(view==='mine')draw()});
    if(b.id==='alOff'){b.disabled=true;await alertsOff();b.blur();draw();return say('Card alerts are off.')}
    if(b.id==='out'){if(Q.length)return say('Some buys are still waiting for signal. Sync before signing out.',true);if(!sure(b,'Tap again to sign out'))return;if(store.get('alerts'))await alertsOff();session=null;S=null;T=null;store.del('session');store.del('team');return joinScreen('',true)}
    if(!admin())return;
    if(d.needset!=null){const on=b.getAttribute('aria-checked')!=='true';b.disabled=true;await rpc('admin_set_need',{p_set:d.needset,p_need:on});await refresh();return say(on?`Need more: ${d.needset} is flagged for the team.`:`${d.needset} is no longer flagged.`)}
    if(b.id==='costs'){b.disabled=true;await rpc('admin_set_costs',{p_ship:num('#cship',0,100000)??80,p_reject:num('#crej',0,100)??1.5});b.blur();await refresh();return say('Saved.')}
    if(d.who){who=d.who;draw();return scrollTo(0,0)}
    if(b.id==='back'){who=null;draw();return scrollTo(0,0)}
    if(b.id==='mk'){b.disabled=true;const l=$('#cl').value,r=await rpc('admin_create_code',{p_label:l,p_rate:num('#cr',0,100)});b.blur();await refresh();return say(`Invite ready${l?' for '+l:''}. Tap Send next to ${r.code.slice(0,4)} ${r.code.slice(4)}.`)}
    if(d.inv)return void await send(invite(d.inv,T.codes.find(x=>x.code===d.inv)?.rate!=null));
    if(b.id==='lk')return void await send(invite());
    if(d.kill){if(!sure(b,'Sure?'))return;await rpc('admin_set_code',{p_id:+d.kill,p_active:false});b.blur();return void await refresh()}
    if(d.mode){b.disabled=true;await rpc('admin_set_mode',{p_mode:d.mode,p_cap:num('#lcap',0,9999)??35,p_cap_hi:num('#lcap2',0,9999)??20});b.blur();seg=null;setF='';await refresh();return say(d.mode==='low'?`The team is on low end: ${LOWNAME()} cards.`:'The team is back on the full buylist.')}
    if(b.id==='lim'){b.disabled=true;const opt=q=>$(q).value.trim()===''?null:num(q,0,9999);await rpc('admin_set_settings',{p_tiers:[0,1,2,3,4,5].filter(i=>$('#ta'+i)).map(i=>[i?num('#ta'+i,1,1e6):0,num('#tp'+i,0,100)]).filter(x=>x[0]!=null&&x[1]!=null).sort((x,y)=>x[0]-y[0]),p_shiny:num('#ts',0,100)??75,p_trainer:num('#lt',0,999)??3,p_high:num('#lh',0,999)??10,p_low:opt('#ll'),p_mid:opt('#lm'),p_half:num('#th',0,100)??70,p_trainer_rate:num('#tt',0,100)??80,p_v:num('#tv',0,100)??80,p_ceilings:Object.fromEntries(CEILINGS.map(([k])=>[k,num('#max-'+k,0,100)??82.5]))});b.blur();await refresh();return say('Saved for everyone.')}
    if(d.st){const from=d.st==='received'?'bought':'received',ids=T.buys.filter(x=>x.member===who&&x.status===from).map(x=>x.id);if(!sure(b,`Tap again: ${d.st} ${ids.length} ${ids.length===1?'buy':'buys'}`))return;b.disabled=true;await rpc('admin_set_status',{p_ids:ids,p_status:d.st});b.blur();return void await refresh()}
    if(b.id==='ps'||b.id==='pa'){const m=T.members.find(x=>x.id===who);let on=m.active;if(b.id==='pa'){if(!sure(b,'Tap again'))return;on=!on}b.disabled=true;await rpc('admin_set_member',{p_id:who,p_name:$('#pn').value,p_rate:num('#pr',0,100),p_active:on});b.blur();await refresh();return say('Saved.')}
    if(b.id==='px'){const m=T.members.find(x=>x.id===who),a=T.buys.filter(x=>x.member===who),un=sum(a.filter(x=>x.status!=='paid'),owed);
      if(!sure(b,`Tap again: delete ${m.name}${a.length?`, ${sum(a,qty)} cards${un>0?` and ${usd(un)} unpaid`:''}`:''}`))return;
      b.disabled=true;await rpc('admin_remove_member',{p_id:who});who=null;b.blur();await refresh();scrollTo(0,0);return say(`${m.name} is off the team.`)}
    if(b.id==='tcopy'){const n=new Map(T.members.map(m=>[m.id,m.name]));return void await copy([['Person','Qty','Card','Number','Set','Version','Market each','Their pay','Status'],...T.buys.filter(x=>x.round===S.round.id).map(x=>[n.get(x.member),x.qty,...nm(x),x.v,x.m??'',owed(x).toFixed(2),ST[x.status]])],'Team sheet copied. Paste it into a spreadsheet.')}
    if(b.id==='nr'){if(!sure(b,'Tap again to start over'))return;b.disabled=true;await rpc('admin_new_round',{p_name:''});b.blur();await refresh();return say('New round started. All counts are back to zero.')}
  }catch(x){b.disabled=false;say(x instanceof Fail?why(x):'That did not work. Try again.',true);scrollTo(0,0)}
});

/* ---------- start ---------- */
// The loading screen stays until there is something to show, and at least long enough not to flicker.
const loaded=()=>{const s=$('#splash');if(!s||s.dataset.going)return;s.dataset.going=1;setTimeout(()=>{s.classList.add('done');setTimeout(()=>s.remove(),300)},Math.max(0,800-performance.now()))};
(async()=>{
  try{
    const[a,b]=await Promise.all(['cards.json','catalog.json'].map(f=>fetch(f).then(r=>{if(!r.ok)throw r.status;return r.json()})));
    for(const[p,n,no,g,r,k,v,st]of b.rows){const c={p,n,no,st:st===1,g:b.sets[g][0],old:b.sets[g][1],ls:b.sets[g][2]===1,day:b.sets[g][3]||'',r:b.rar[r],k,v};c.q=(n+' '+no+' '+c.g).toLowerCase();byId.set(p,c)}
    for(const x of a.cards){const c=byId.get(x.p);if(c)Object.assign(c,x,{pic:true})}D=a;
  }catch{loaded();return say('The card list did not load. Reload the page.',true)}
  say('');const enter=()=>installed()?joinScreen():welcome();
  if(S?.me){take(S);draw();loaded();await refresh();keepAlerts();setTimeout(askAlerts,1200)}
  else if(session){try{const s=await rpc('sync');if(s.me){live=true;take(s);draw()}else enter()}catch{enter()}}
  else enter();
  loaded();
  setInterval(()=>{if(!document.hidden&&me())refresh()},20000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&me())refresh()});addEventListener('online',()=>me()&&refresh());
})();
}
