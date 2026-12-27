{
// ---------- helpers ----------
const $=i=>document.getElementById(i), esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
let seq=0;const uid=()=>Date.now().toString(36)+(1296+seq++%40000).toString(36).padStart(4,'0')+Math.random().toString(36).slice(2,6), arr=x=>Array.isArray(x)?x:[], copy=x=>JSON.parse(JSON.stringify(x));
const pad=n=>String(n).padStart(2,'0'), hm=m=>pad(Math.floor(m/60)%24)+':'+pad(m%60), endHm=m=>hm(m)+(m>=1440?' +1':'');
const mins=s=>{const m=/^\s*(\d{1,2})[:.](\d{2})(?::\d{2})?\s*([ap])?\.?m?/i.exec(s||'');if(!m)return null;let h=+m[1];if(m[3])h=h%12+(/p/i.test(m[3])?12:0);return h<24&&+m[2]<60?h*60+ +m[2]:null};
const durTxt=m=>m<60?m+' min':Math.floor(m/60)+' h'+(m%60?' '+m%60+' min':'');
const today=()=>{const d=new Date;return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
const isD=s=>/^\d{4}-\d\d-\d\d$/.test(s||'')&&!isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const addD=(s,n)=>new Date(Date.parse(s)+n*864e5).toISOString().slice(0,10), diffD=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/864e5);
const fd=(s,o)=>isD(s)?new Date(s).toLocaleDateString('en-GB',{timeZone:'UTC',...(o||{weekday:'short',day:'numeric',month:'short'})}):'';
const url=u=>{u=String(u||'').trim();if(!u)return'';if(!/^[a-z][a-z\d+.-]*:/i.test(u))u='https://'+u;try{const x=new URL(u);return /^https?:$/.test(x.protocol)?x.href:''}catch{return''}};
const mapOf=e=>url(e.map)||(e.place?'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(e.place):'');
const curOk=c=>/^[A-Z]{3}$/.test(c), dec=c=>{try{return new Intl.NumberFormat('en',{style:'currency',currency:c}).resolvedOptions().maximumFractionDigits}catch{return 2}};
const money=(v,c)=>(v<0?'-':'')+c+' '+Math.abs(v).toLocaleString('en',{minimumFractionDigits:dec(c),maximumFractionDigits:dec(c)});
const I=(p)=>`<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const PLANE='<path d="M3 13l18-9-5 17-4-7z"/><path d="M12 14l9-10"/>';
const CATS=['Sightseeing','Food','Transport','Stay','Activity','Shopping','Other'], ECATS=['Food','Transport','Stay','Tickets','Shopping','Other'], SETTLE='Settle-up';

// ---------- state: every record is a small JSON document ----------
const PHO={}; // photo id -> data URL
const putPhoto=async(d,id=uid())=>{await Store.putPhoto(id,d);PHO[id]=d;return id};
let PH=['rcpt','receipt'];
let S={}, U={v:'plan',day:'',trip:'',step:5,ripple:true,who:'',steps:true,wish:'',paste:''}, F=null, UNDO=[], db=null, assets=null, dl=null, mode='load', ready=false, dragging=false, stale=false, sorter=null, tt, CHECK=null;
try{Object.assign(U,JSON.parse(localStorage.getItem('trip.ui')||'{}'))}catch{}
const keepUI=()=>{try{localStorage.setItem('trip.ui',JSON.stringify(U))}catch{}};
const all=(k,t=U.trip)=>Object.values(S).filter(x=>x.k===k&&(k==='trip'||x.t===t));
const T=()=>S[U.trip], buds=()=>all('buddy').sort((a,b)=>a.n-b.n), bn=i=>S[i]?.name||'Someone';
const evs=d=>all('event').filter(e=>e.date===d).sort((a,b)=>a.n-b.n||a.start-b.start);
const flights=()=>all('flight').sort((a,b)=>(a.dd+a.dt).localeCompare(b.dd+b.dt));
const stays=()=>all('stay').sort((a,b)=>(a.pd+a.pt).localeCompare(b.pd+b.pt));
const imgs=x=>[x,...arr(x.alts)].flatMap(o=>[...arr(o.rcpt),...arr(o.timg)]);
const exps=()=>all('exp').sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id));
const whoTxt=w=>{w=arr(w).filter(i=>S[i]);return !w.length||w.length===buds().length?'Everyone':w.map(bn).join(', ')};
function days(){const t=T(),s=new Set;if(!t)return[];const n=Math.min(120,Math.max(0,diffD(t.start,t.end)));for(let i=0;i<=n;i++)s.add(addD(t.start,i));all('event').forEach(e=>s.add(e.date));return[...s].sort()}

// ---------- saving ----------
const dirty=new Set, busy=new Set; let st, failed=false;
function status(){const e=$('stat');e.textContent=mode==='load'?'':failed?'Not saved. Tap to retry':dirty.size||busy.size?'Saving…':mode==='local'?'Saved on this device':'Saved'}
function mut(fn,msg){
  const a={};for(const i in S)a[i]=JSON.stringify(S[i]);fn();
  const ch=[];for(const i of new Set([...Object.keys(a),...Object.keys(S)])){const b=S[i]&&JSON.stringify(S[i]);if(a[i]!==b)ch.push([i,a[i]])}
  if(ch.length){UNDO.push(ch);if(UNDO.length>40)UNDO.shift();ch.forEach(c=>dirty.add(c[0]));later()}
  render();if(msg)toast(msg,ch.length>0);
}
function undo(){const ch=UNDO.pop();if(!ch)return;ch.forEach(([i,o])=>{o?S[i]=JSON.parse(o):delete S[i];dirty.add(i)});if(!T())U.trip=all('trip')[0]?.id||'';later();render();toast('Undone')}
function later(){failed=false;status();clearTimeout(st);st=setTimeout(flush,500)}
async function flush(){
  clearTimeout(st);
  if(mode==='local'){const was=[...dirty];dirty.clear();try{await Store.saveItems(JSON.stringify(S))}catch{was.forEach(i=>dirty.add(i));failed=true;toast('This browser is out of space. Export your JSON to keep it safe.')}return status()}
  if(!db)return;
  const jobs=[...dirty].filter(i=>!busy.has(i));let k=0;
  const work=async()=>{while(k<jobs.length){const i=jobs[k++];dirty.delete(i);busy.add(i);const r=db.doc('items/'+i),go=()=>S[i]?r.set(copy(S[i])):r.delete();
    try{try{await go()}catch(e){if(e?.code!=='unavailable'&&e?.code!=='resource_exhausted')throw e;await new Promise(z=>setTimeout(z,1200+Math.random()*1200));await go()}}
    catch(e){dirty.add(i);failed=e?.code||'error'}busy.delete(i)}};
  await Promise.all([1,2,3,4].map(work));
  if(failed)toast(failed==='invalid_argument'?'Could not save. You may only have view access to this trip.':failed==='quota_exceeded'?'Storage is full. Delete an old trip, then retry.':'Could not save just now. Tap “Not saved” to retry.');
  status();if(dirty.size&&!failed)later();
}
function remote(snap){
  const n={};snap.docs.forEach(d=>{const x=d.data();if(x&&x.k)n[d.id]=x});
  for(const i of new Set([...dirty,...busy])){if(S[i])n[i]=S[i];else delete n[i]}
  S=n;for(const i in S)S[i]=copy(S[i]);
  if(!snap.metadata.fromCache)ready=true;
  if(ready||all('trip').length)soft();status();
}
function soft(){const a=document.activeElement;if(dragging||(a&&$('main').contains(a)&&/INPUT|TEXTAREA|SELECT/.test(a.tagName)))stale=true;else render()}
$('main').addEventListener('focusout',()=>setTimeout(()=>{if(stale&&!dragging){stale=false;soft()}},50));
addEventListener('pagehide',flush);document.addEventListener('visibilitychange',()=>document.hidden&&dirty.size&&flush());
async function goLocal(){try{await Store.open();S=JSON.parse(await Store.loadItems()||'{}');Object.assign(PHO,await Store.loadPhotos())}
  catch(e){$('main').innerHTML='<p class="err">This browser is blocking storage, so trips can’t be saved. Turn off Private Browsing and reopen the app.</p>';return}
  mode='local';ready=true;status();render()}

function toast(m,u,act,label){const t=$('toast');t.innerHTML=`<span>${esc(m)}</span>${u?'<button data-a="undo">Undo</button>':act?`<button data-a="${act}">${label}</button>`:''}`;t.hidden=false;
  const d=[...document.querySelectorAll('dialog[open]')].pop();(d||document.body).append(t);clearTimeout(tt);tt=setTimeout(()=>{t.hidden=true},act?20000:u?7000:4500)}

// ---------- schedule logic ----------
const renum=l=>l.forEach((e,i)=>{if(e.n!==i)e.n=i});
const byTime=d=>renum(evs(d).sort((a,b)=>a.start-b.start||a.n-b.n));
function adjust(id,f,dir){
  const e=S[id];if(!e)return;const by=dir*U.step,l=evs(e.date),i=l.indexOf(e),later=[];
  const d=f==='dur'?Math.max(1,e.dur+by)-e.dur:Math.max(0,Math.min(1439,e.start+by))-e.start;if(!d)return;
  if(U.ripple)for(let j=i+1;j<l.length&&!l[j].fixed;j++)later.push(l[j]);
  if(later.some(x=>x.start+d>1439||x.start+d<0))return toast('That would push a later event past midnight.');
  mut(()=>{e[f]+=d;later.forEach(x=>x.start+=d);if(f==='start')byTime(e.date)});
}
function reorder(date,ids){
  const o=evs(date),gaps=o.map((e,i)=>o[i+1]?Math.max(0,o[i+1].start-e.start-e.dur):0),base=Math.min(...o.map(e=>e.start)),out=[];let c=base;
  ids.forEach((id,i)=>{const e=S[id],s=e.fixed?e.start:c;out.push(s);c=s+e.dur+gaps[i]});
  if(out.some(x=>x>1439)){render();return toast('That order runs past midnight. Shorten something first.')}
  mut(()=>ids.forEach((id,i)=>{S[id].n=i;S[id].start=out[i]}),'Order changed, times updated');
}
function moveKey(id,dir){const l=evs(S[id].date).map(e=>e.id),i=l.indexOf(id),j=i+dir;if(j<0||j>=l.length)return;[l[i],l[j]]=[l[j],l[i]];reorder(S[id].date,l)}

// ---------- money ----------
const home=()=>T()?.cur||'MYR', unit=()=>10**dec(home()), units=x=>Math.round((x.amt||0)*(x.cur===home()?1:x.rate||0)*unit());
function split(x){const w=Object.entries(x.shares||{}).filter(([i,n])=>n>0&&S[i]).sort(),tot=w.reduce((a,b)=>a+b[1],0),r={};if(!tot)return r;
  let u=units(x),left=u;w.forEach(([i,n])=>{r[i]=Math.floor(u*n/tot);left-=r[i]});for(let k=0;left>0;k++,left--)r[w[k%w.length][0]]++;return r}
function balances(){const b={};buds().forEach(x=>b[x.id]={paid:0,share:0});
  exps().forEach(x=>{const s=split(x);if(!Object.keys(s).length||!b[x.by])return;b[x.by].paid+=units(x);for(const i in s)if(b[i])b[i].share+=s[i]});for(const i in b)b[i].net=b[i].paid-b[i].share;return b}
function settle(){const b=balances(),p=Object.keys(b).map(i=>[i,b[i].net]),o=[];for(;;){p.sort((a,c)=>a[1]-c[1]);const x=p[0],y=p[p.length-1];if(!x||x[1]>=0||y[1]<=0)break;const v=Math.min(-x[1],y[1]);o.push([x[0],y[0],v]);x[1]+=v;y[1]-=v}return o}
const mu=v=>money(v/unit(),home()), total=()=>exps().filter(x=>x.cat!==SETTLE).reduce((a,x)=>a+units(x),0);

// ---------- views ----------
const NAV=[['plan','Plan','<path d="M4 6h3M4 12h3M4 18h3M11 6h9M11 12h9M11 18h9"/>'],['flights','Bookings',PLANE],['money','Expenses','<path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z"/><path d="M9 8h6M9 12h6"/>'],['buddies','Buddies','<circle cx="9" cy="8" r="4"/><path d="M2 21c0-5 3-7 7-7s7 2 7 7M16 4a4 4 0 010 8M18 14c3 1 4 3 4 7"/>'],['files','Files','<path d="M7 20V5M3 9l4-4 4 4M17 4v15M13 15l4 4 4-4"/>']];
$('nav').firstElementChild.innerHTML=NAV.map(n=>`<button id="n-${n[0]}" data-a="nav:${n[0]}">${I(n[2])}${n[1]}</button>`).join('');
const links=e=>{const w=url(e.web),m=mapOf(e);return w||m?`<div class="links">${m?`<a href="${esc(m)}" target="_blank" rel="noopener">Google Maps</a>`:''}${w?`<a href="${esc(w)}" target="_blank" rel="noopener">Website</a>`:''}</div>`:''};
const meta=(e,w)=>`<div class="row" style="gap:6px;margin-top:3px">${e.cat?`<span class="tag">${esc(e.cat)}</span>`:''}${e.fixed?'<span class="tag">Fixed time</span>':''}${buds().length>1?`<span class="tag">${esc(w??whoTxt(e.who))}</span>`:''}</div>${e.place?`<p class="m">${esc(e.place)}</p>`:''}`;
const tel=c=>String(c||'').replace(/[^\d+]/g,'');
const extra=o=>{const w=/^\+\d{7,}$/.test(tel(o.cp))?'https://wa.me/'+tel(o.cp).slice(1):'',t=url(o.tix),P=arr(o.timg);return (o.cn||o.cp||o.ce?`<p class="con"><b>${esc(o.cn||'Contact')}</b>${o.cp?` <a href="tel:${esc(tel(o.cp))}">${esc(o.cp)}</a>`:''}${w?` <a href="${esc(w)}" target="_blank" rel="noopener">WhatsApp</a>`:''}${o.ce?` <a href="mailto:${esc(o.ce)}">${esc(o.ce)}</a>`:''}</p>`:'')+(t||P.length?`<div class="row tk"><b>Ticket</b>${t?`<a href="${esc(t)}" target="_blank" rel="noopener">Open link</a>`:''}${P.map(x=>thumb(x,'ticket')).join('')}</div>`:'')};
const forMe=o=>!U.who||!arr(o.who).length||o.who.includes(U.who);

function vPlan(){
  const D=days();if(!D.includes(U.day))U.day=D.includes(today())?today():D[0];
  if(U.who&&!S[U.who])U.who='';
  const l=evs(U.day).filter(e=>forMe(e)||arr(e.alts).some(forMe)),B=buds();
  const fl=[];flights().forEach(f=>[f,...arr(f.alts)].forEach((o,i)=>{if(forMe(o)){if(o.dd===U.day)fl.push([f.id,o,'Departs',o.dt,i]);else if(o.ad===U.day)fl.push([f.id,o,'Arrives',o.at,i])}}));
  const sl=[];stays().filter(forMe).forEach(x=>{if(x.pd===U.day)sl.push([x,x.pt||x.oi,'Check in at']);if(x.qd===U.day)sl.push([x,x.qt||x.oo,'Check out of']);if(x.pd<U.day&&U.day<x.qd)sl.push([x,'','Staying at'])});
  const title=T().dayT?.[U.day]||'';
  return `<div class="days" id="days">${D.map((d,i)=>`<button data-a="day:${d}" id="d-${d}" aria-pressed="${d===U.day}">${fd(d,{weekday:'short'})}<b>${+d.slice(8)}</b>Day ${i+1}</button>`).join('')}</div>
  <div class="row sp"><h2 class="g">${esc(title||fd(U.day,{weekday:'long',day:'numeric',month:'long'}))}</h2><button class="t" data-a="dayname">${title?'Rename':'Name day'}</button></div>
  ${fl.sort((a,b)=>(a[3]||'').localeCompare(b[3]||'')).map(([id,o,w,t,i])=>`<button class="fl" data-a="flight:${id}"><b>${esc(t||'Time to add')}</b> ${w} ${esc(o.no||'flight')}: ${esc(o.from||'?')} to ${esc(o.to||'?')} <span class="m">${esc(whoTxt(o.who))}${i?', alternative':''}</span></button>`).join('')}
  ${sl.map(([x,t,w])=>`<button class="fl" data-a="stay:${x.id}">${t?`<b>${esc(t)}</b> `:''}${w} ${esc(x.name)} <span class="m">${esc(whoTxt(x.who))}</span></button>`).join('')}
  <div class="tools"><div class="row"><label class="row" for="step" style="gap:6px">+/− by <select id="step">${[1,5,10,15,30,60].map(n=>`<option value="${n}"${n===U.step?' selected':''}>${n} min</option>`).join('')}</select></label>
  ${B.length>1?`<label class="row" for="who" style="gap:6px">Show <select id="who"><option value="">everyone</option>${B.map(b=>`<option value="${b.id}"${U.who===b.id?' selected':''}>${esc(b.name)}</option>`).join('')}</select></label>`:''}</div>
  <label class="c"><input type="checkbox" id="ripple"${U.ripple?' checked':''}><span>Shift later events too, up to the next fixed one</span></label></div>
  <ol id="list">${l.map((e,i)=>{const nx=l[i+1],g=nx?nx.start-e.start-e.dur:0,A=arr(e.alts);return `<li data-id="${e.id}"><div class="ev"><div class="top"><div class="tm">${hm(e.start)}<small>${endHm(e.start+e.dur)}</small></div>
  <div><h3><button data-a="event:${e.id}">${esc(e.title)}</button></h3>${meta(e)}${e.desc?`<p class="desc">${esc(e.desc)}</p>`:''}${links(e)}${extra(e)}</div>
  <button class="h" id="h-${e.id}" aria-label="Drag to reorder ${esc(e.title)}, or use arrow keys"${U.who?' hidden':''}>${I('<path d="M5 8h14M5 12h14M5 16h14"/>').replace('<svg','<svg width="24"')}</button></div>
  <div class="steps">${[['start','Start',hm(e.start)],['dur','Length',durTxt(e.dur)]].map(s=>`<div class="st" role="group" aria-label="${s[1]}"><button id="${s[0]}m-${e.id}" data-a="adj:${e.id}:${s[0]}:-1" aria-label="${s[1]} minus ${U.step} minutes">−</button><span>${s[2]}</span><button id="${s[0]}p-${e.id}" data-a="adj:${e.id}:${s[0]}:1" aria-label="${s[1]} plus ${U.step} minutes">+</button></div>`).join('')}</div>
  ${A.length?`<div class="alts">${A.map((a,j)=>`<div class="alt"><div class="row sp" style="flex-wrap:nowrap"><span class="g"><span class="m">Or at ${hm(e.start)}, ${durTxt(a.dur||e.dur)}</span><br><b>${esc(a.title)}</b></span><button data-a="swap:${e.id}:${j}">Use this</button></div>${meta({...a,cat:''})}${a.desc?`<p class="desc">${esc(a.desc)}</p>`:''}${links(a)}${extra(a)}</div>`).join('')}</div>`:''}</div>
  ${nx&&g?`<div class="gap${g<0?' bad':''}">${g<0?`Overlaps the next event by ${durTxt(-g)}`:durTxt(g)+' free'}</div>`:''}</li>`}).join('')}</ol>
  ${l.length?'':`<p class="empty">Nothing planned for this day${U.who?' for '+esc(bn(U.who)):''} yet.</p>`}
  <p class="row" style="margin-top:14px"><button class="p" data-a="event:">Add event</button></p>`;
}
const legT=(o,i)=>`<div class="leg"><div><span class="m">${esc(fd(o.dd))}</span><b>${esc(o.dt||'--:--')}</b>${esc(o.from||'From?')}${o.ft?`<br><span class="m">${esc(o.ft)}</span>`:''}</div>${I(PLANE)}<div><span class="m">${esc(fd(o.ad))}</span><b>${esc(o.at||'--:--')}</b>${esc(o.to||'To?')}${o.tt?`<br><span class="m">${esc(o.tt)}</span>`:''}</div></div>
  <p class="m">${esc(whoTxt(o.who))}${o.ref?`. Booking ${esc(o.ref)}`:''}</p>${o.note?`<p class="desc">${esc(o.note)}</p>`:''}${extra(o)}`;
const stayWarn=x=>[x.pt&&x.oi&&x.pt<x.oi?`You plan to arrive before check-in opens at ${x.oi}. Ask about early check-in or leaving bags.`:'',x.qt&&x.oo&&x.qt>x.oo?`You plan to leave after check-out closes at ${x.oo}. Ask about a late check-out.`:''].filter(Boolean);
function vStays(){const l=stays();return `<section><h2>Accommodation</h2>${l.length?'':'<p class="empty">No accommodation yet. Add where you are staying, with the official and your planned check-in and check-out times.</p>'}
  ${l.map(x=>{const n=diffD(x.pd,x.qd);return `<article class="fc"><div><div class="row sp" style="flex-wrap:nowrap"><h3>${esc(x.name)}</h3><button data-a="stay:${x.id}">Edit</button></div>${x.place?`<p class="m">${esc(x.place)}</p>`:''}
  <div class="two" style="margin:12px 0">${[['Check in',x.pd,x.pt,x.oi,'from'],['Check out',x.qd,x.qt,x.oo,'by']].map(c=>`<div><span class="m">${c[0]}, ${esc(fd(c[1]))}</span><br><b style="font-size:26px;line-height:1.2">${esc(c[2]||'--:--')}</b> planned<br><span class="m">Official: ${c[3]?c[4]+' '+esc(c[3]):'not added'}</span></div>`).join('')}</div>
  ${stayWarn(x).map(w=>`<p class="err">${esc(w)}</p>`).join('')}<p class="m">${n} night${n===1?'':'s'}. ${esc(whoTxt(x.who))}${x.ref?`. Booking ${esc(x.ref)}`:''}</p>${x.note?`<p class="desc">${esc(x.note)}</p>`:''}${links(x)}${extra(x)}</div></article>`}).join('')}
  <p class="row" style="margin-top:14px"><button class="p" data-a="stay:">Add accommodation</button></p></section>`}
function vFlights(){const f=flights();return `<h2>Flights</h2>${f.length?'<p class="m">Times are local to each airport.</p>':'<p class="empty">No flights yet. Add the flight number, airports and times here. If a buddy flies separately, add their times as an alternative on the same flight.</p>'}
  ${f.map(x=>`<article class="fc"><div><div class="row sp"><h3>${esc([x.air,x.no].filter(Boolean).join(' ')||'Flight')}</h3><button data-a="flight:${x.id}">Edit</button></div>${legT(x)}</div>${arr(x.alts).map((a,j)=>`<div class="alt"><div class="row sp"><h3><span class="m">Alternative</span><br>${esc([a.air,a.no].filter(Boolean).join(' ')||'Flight')}</h3><button data-a="fswap:${x.id}:${j}">Make main</button></div>${legT(a)}</div>`).join('')}</article>`).join('')}
  <p class="row" style="margin-top:14px"><button class="p" data-a="flight:">Add flight</button></p>${vStays()}`}
const src=r=>/^data:image\//.test(r)?r:PHO[r]||(mode==='db'?'/_blob/'+encodeURIComponent(r):'missing');
const thumb=(r,w='receipt')=>`<button type="button" class="th" data-a="photo" data-r="${esc(r)}" aria-label="View ${w}"><img src="${esc(src(r))}" alt="${w}" loading="lazy"></button>`;
function vMoney(){const x=exps(),tot=total(),c={},s=settle(),nr=x.filter(e=>e.cur!==home()&&!e.rate);x.forEach(e=>{if(e.cat!==SETTLE)c[e.cat]=(c[e.cat]||0)+units(e)});const mx=Math.max(1,...Object.values(c));
  return `<h2>Expenses</h2><p class="big">${mu(tot)}</p>${buds().length>1&&tot?`<p class="m">Your group of ${buds().length} has spent this so far.</p>`:''}
  <p class="row" style="margin:12px 0"><button class="p" data-a="exp:">Add expense</button><button data-a="snap">Snap a receipt</button></p>
  ${nr.length?`<p class="err">${nr.length} expense${nr.length>1?'s need':' needs'} an exchange rate before ${nr.length>1?'they count':'it counts'}.</p>`:''}
  ${Object.entries(c).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`<div class="bar"><span>${esc(k)}</span><i style="width:${Math.max(1,v/mx*100)}%"></i><span>${mu(v)}</span></div>`).join('')}
  ${buds().length>1?`<section><h2>Who pays who</h2>${s.length?s.map(([a,b,v])=>`<div class="li"><span class="g"><b>${esc(bn(a))}</b> pays <b>${esc(bn(b))}</b> ${mu(v)}</span><button data-a="paid:${a}:${b}:${v}">Mark paid</button></div>`).join(''):'<p class="empty">All square. Nobody owes anything.</p>'}</section>`:''}
  <section><h2>All expenses</h2>${x.length?x.map(e=>`<div class="li"><button class="g" data-a="exp:${e.id}"><b>${esc(e.title)}</b><br><span class="m">${esc(fd(e.date))}. ${esc(bn(e.by))} paid, ${e.cat===SETTLE?'to':'split'} ${esc(Object.keys(e.shares||{}).filter(i=>e.shares[i]>0&&S[i]).map(i=>bn(i)+(e.shares[i]>1?' ×'+e.shares[i]:'')).join(', ')||'nobody yet')}</span></button><span style="text-align:right"><b>${money(e.amt||0,e.cur)}</b>${e.cur!==home()&&e.rate?`<br><span class="m">${mu(units(e))}</span>`:''}</span>${arr(e.rcpt).length?thumb(e.rcpt[0]):''}</div>`).join(''):'<p class="empty">No expenses yet.</p>'}</section>`}
function vBuddies(){const b=balances(),F1=flights();return `<h2>Travel buddies</h2>${buds().map(x=>{const n=b[x.id].net,f=F1.flatMap(f=>[f,...arr(f.alts)].filter(o=>!arr(o.who).length||o.who.includes(x.id)));return `<div class="li"><button class="g" data-a="buddy:${x.id}"><b style="font-size:18px">${esc(x.name)}</b><br><span class="m">Paid ${mu(b[x.id].paid)}, share ${mu(b[x.id].share)}<br>${f.length?'Flights: '+esc(f.map(o=>o.no||(o.from+' to '+o.to)).join(', ')):'No flight assigned'}</span></button><span style="text-align:right">${n>0?'Gets back':n<0?'Owes':'Settled'}<br><b${n<0?' class="err"':''}>${n?mu(Math.abs(n)):''}</b></span></div>`}).join('')}
  <p class="row" style="margin-top:14px"><button class="p" data-a="buddy:">Add buddy</button></p><p class="m" style="margin-top:14px">Once added, a buddy can be picked for flights, events and expense splits.</p>`}
function vFiles(){return `${T()?`<h2>Export this trip</h2><p class="row" style="margin-top:10px"><button class="p" data-a="pdf">Save PDF</button><button class="p" data-a="xls">Save Excel</button><button data-a="json">Save backup (JSON)</button><button data-a="copyjson">Copy JSON</button></p><label class="c"><input type="checkbox" id="inclx"${U.noexp?'':' checked'}><span>Include expenses in the PDF</span></label>${mode==='db'?'':'<p class="m">Your trips live only on this device. Save a backup after big changes. It includes your photos.</p>'}`:''}
  <section><h2>Fill it in with ChatGPT or another AI</h2><p>Say what you want, copy the prompt, and paste it into any AI. It explains the JSON format this app reads.</p>
  <label class="f" for="wish" style="margin-top:12px">What should the AI plan?<textarea id="wish" placeholder="4 days in Osaka from 12 March, 3 people, food and temples, relaxed mornings">${esc(U.wish)}</textarea></label>
  ${T()?`<label class="c"><input type="checkbox" id="incl"${U.noctx?'':' checked'}><span>Include my current plan so the AI can build on it. Tickets, contacts, booking references and expenses are left out.</span></label>`:''}
  <p class="row"><button data-a="prompt">Copy prompt</button></p></section>
  <section><h2>Load JSON</h2><label class="f" for="paste">Paste the AI’s answer<textarea id="paste" style="min-height:130px" spellcheck="false" placeholder='{ "trip": { … }, "days": [ … ] }'>${esc(U.paste)}</textarea></label>
  <p class="row" style="margin-top:10px"><button data-a="check">Check pasted JSON</button><button data-a="file">Choose a file</button></p><div id="chk" aria-live="polite">${CHECK?chk():''}</div></section>${website?'<section><h2>App updates</h2><p>New versions install by themselves when you open the app online.</p><p class="row" style="margin-top:10px"><button data-a="update">Check for updates</button></p></section>':''}`}
function chk(){if(CHECK.err)return `<p class="err" style="margin-top:12px">${esc(CHECK.err)}</p>`;const j=CHECK.j,n=j.days.reduce((a,d)=>a+d.events.length,0);
  return `<div class="tools"><h3>${esc(j.trip.name)}</h3><p>Days: ${j.days.length}. Events: ${n}. Flights: ${j.flights.length}. Accommodation: ${j.stays.length}. Expenses: ${j.expenses.length}. Buddies: ${j.buddies.length}.</p>${CHECK.warn.length?`<ul class="m" style="margin-top:6px">${CHECK.warn.slice(0,6).map(w=>`<li>${esc(w)}</li>`).join('')}${CHECK.warn.length>6?`<li>and ${CHECK.warn.length-6} more</li>`:''}</ul>`:''}
  <p class="row" style="margin-top:10px"><button class="p" data-a="load:new">Load as new trip</button>${T()?'<button data-a="load:replace">Replace this trip</button><button data-a="load:add">Add to this trip</button>':''}</p></div>`}
const startV=()=>`<div class="start"><svg viewBox="0 0 430 270" aria-hidden="true"><defs><pattern id="sp" width="60" height="30" patternUnits="userSpaceOnUse" patternTransform="skewX(-25)"><path fill="#fff" d="M0 0h60v30H0z"/><path fill="#cc1f2d" d="M0 0h18v30H0z"/><path fill="#2d63cf" d="M30 0h18v30H30z"/></pattern></defs><path d="M28 32h390v230H28z" fill="#0002"/><path d="M20 20h390v230H20z" fill="url(#sp)"/><path d="M34 34h362v202H34z" fill="#fbfcff"/><path d="M304 50h74v88h-74z" fill="#fff" stroke="#17459e" stroke-width="3" stroke-dasharray="4 4"/><path d="M311 57h60v74h-60z" fill="#8fc1ee"/><path d="M311 112l18-22 13 14 10-9 19 20v16h-60z" fill="#17459e"/><circle cx="356" cy="74" r="8" fill="#cc1f2d"/><g fill="none" stroke="#525c70" stroke-width="2"><circle cx="282" cy="92" r="30"/><circle cx="282" cy="92" r="20"/><path d="M250 122c14-6 24 6 38 0s24 6 38 0M250 130c14-6 24 6 38 0s24 6 38 0"/></g><path d="M56 160h150M56 184h190M56 208h110" stroke="#b9c3d6" stroke-width="3"/><path d="M58 104l96-46-30 78-20-26z" fill="#17459e"/><path d="M104 110l50-52-34 66z" fill="#0e2f70"/><path d="M58 104l96-46-50 52z" fill="#3f74d8"/></svg>
  <h2>Where are you going?</h2><p>Plan every minute, keep your flights together and split the costs with your travel buddies.</p><p class="row"><button class="p" data-a="trip:">Start a trip</button><button data-a="nav:files">Load JSON</button><button data-a="sample">Try a sample trip</button></p></div>`;
function render(){
  stale=false;if(!T()&&(ready||all('trip').length))U.trip=all('trip').sort((a,b)=>b.start.localeCompare(a.start))[0]?.id||'';
  const t=T(),fid=document.activeElement?.id,ds=$('days')?.scrollLeft;
  $('name').innerHTML=esc(t?.name||'Trip planner')+(t?I('<path d="M5 9l7 7 7-7"/>'):'');$('sub').textContent=t?[t.dest,fd(t.start,{day:'numeric',month:'short'})+' to '+fd(t.end,{day:'numeric',month:'short',year:'numeric'})].filter(Boolean).join(', '):'';
  $('undo').hidden=!UNDO.length;$('nav').hidden=!t;if(!t&&ready&&U.v!=='files')U.v='plan';
  NAV.forEach(n=>$('n-'+n[0]).toggleAttribute('aria-current',false));if(t)$('n-'+U.v).setAttribute('aria-current','page');
  sorter?.destroy();sorter=null;
  $('main').innerHTML=!ready&&!t?'<p class="empty">Opening your trips…</p>':!t&&U.v!=='files'?startV():(t?'':'<p><button data-a="nav:plan">Back</button></p><br>')+{plan:vPlan,flights:vFlights,money:vMoney,buddies:vBuddies,files:vFiles}[U.v]();
  const d=$('days');if(d){if(ds!=null)d.scrollLeft=ds;const s=$('d-'+U.day);if(s&&(s.offsetLeft<d.scrollLeft||s.offsetLeft+62>d.scrollLeft+d.clientWidth+d.offsetLeft))d.scrollLeft=s.offsetLeft-d.offsetLeft-20}
  if(fid&&fid!==document.activeElement?.id)$(fid)?.focus({preventScroll:true});
  if($('list')&&!U.who&&self.Sortable)sorter=Sortable.create($('list'),{handle:'.h',animation:150,forceFallback:true,fallbackOnBody:false,fallbackTolerance:3,onStart(){dragging=true},onEnd(e){dragging=false;const ids=[...$('list').children].map(l=>l.dataset.id);if(e.oldIndex!==e.newIndex)reorder(U.day,ids);else if(stale)render()}});
  keepUI();
}

// ---------- forms ----------
const get=p=>p.split('.').reduce((o,k)=>o?.[k],F.D), set=(p,v)=>{const k=p.split('.'),l=k.pop();k.reduce((o,x)=>o[x],F.D)[l]=v};
const fi=(l,p,ty='text',x='',h='')=>`<label class="f" for="f-${p}">${l}${ty==='area'?`<textarea id="f-${p}" data-p="${p}" ${x}>${esc(get(p))}</textarea>`:`<input id="f-${p}" data-p="${p}" type="${ty}" value="${esc(get(p))}" ${x} autocomplete="off">`}${h?`<small>${h}</small>`:''}</label>`;
const fs=(l,p,o)=>`<label class="f" for="f-${p}">${l}<select id="f-${p}" data-p="${p}">${o.map(x=>Array.isArray(x)?x:[x,x]).map(x=>`<option value="${esc(x[0])}"${x[0]===get(p)?' selected':''}>${esc(x[1])}</option>`).join('')}</select></label>`;
const fw=(p,l='Who’s going')=>buds().length<2?'':`<div class="f"><span>${l}</span><div class="chips" role="group" aria-label="${l}"><button type="button" id="w-${p}-all" data-a="fwho:${p}:" aria-pressed="${!get(p).length}">Everyone</button>${buds().map(b=>`<button type="button" id="w-${p}-${b.id}" data-a="fwho:${p}:${b.id}" aria-pressed="${get(p).includes(b.id)}">${esc(b.name)}</button>`).join('')}</div></div>`;
const phB=(p,w)=>`<div class="ph" id="ph-${p}">${phF(p,w)}</div>`;
const more=(q,ct)=>{const o=q?get(q.slice(0,-1)):F.D,D=(k,l,b)=>`<details id="x-${q}${k}"${F.o?.[q+k]?' open':''}><summary>${l}</summary><div>${b}</div></details>`;return (ct?D('ct','Contact'+(o.cn||o.cp||o.ce?': '+esc(o.cn||o.cp||o.ce):''),fi('Contact name',q+'cn')+fi('Phone or WhatsApp',q+'cp','tel','placeholder="+81 6 5550 0100"','Start with + and the country code to get a WhatsApp link.')+fi('Email',q+'ce','email')):'')+D('tk','Ticket or voucher'+(o.tix||arr(o.timg).length?' (added)':''),fi('Ticket link',q+'tix','url','inputmode="url"')+phB(q+'timg','ticket'))};
const evF=(q,alt)=>fi('Name',q+'title','text','placeholder="Lunch at the market"')+(alt?fi('Length (minutes)',q+'dur','number','min="1" inputmode="numeric"'):'')+fi('Place or address',q+'place')+fi('Google Maps link',q+'map','url','inputmode="url" placeholder="Paste the share link"','Leave empty and the app searches Maps for the place.')+fi('Website',q+'web','url','inputmode="url"')+fi('Description',q+'desc','area')+more(q,1)+fw(q+'who');
const flF=q=>`<div class="two">${fi('Airline',q+'air')+fi('Flight number',q+'no','text','autocapitalize="characters"')+fi('From airport',q+'from','text','placeholder="KUL"')+fi('To airport',q+'to','text','placeholder="KIX"')+fi('Departure date',q+'dd','date')+fi('Departure time',q+'dt','time')+fi('Arrival date',q+'ad','date')+fi('Arrival time',q+'at','time')+fi('Departure terminal',q+'ft')+fi('Arrival terminal',q+'tt')}</div>`+fi('Booking reference',q+'ref')+fi('Notes',q+'note','area')+more(q)+fw(q+'who','Who’s on it');
const blankF=()=>({air:'',no:'',from:'',ft:'',to:'',tt:'',dd:U.day||T().start,dt:'',ad:U.day||T().start,at:'',ref:'',note:'',tix:'',timg:[],who:[]});
const altsF=(b)=>`${F.D.alts.map((a,i)=>`<fieldset><legend>Alternative ${i+1}</legend>${b(`alts.${i}.`,true)}<button type="button" class="d" data-a="altdel:${i}">Remove alternative</button></fieldset>`).join('')}<div><button type="button" data-a="altadd">Add alternative</button></div>`;
// One calendar for a first and a last day. F.cal: a/b = the two fields, m = month shown, old = range before a half-made choice.
const ymd=(y,m,d)=>new Date(Date.UTC(y,m,d)).toISOString().slice(0,10), monthOf=(m,n)=>ymd(+m.slice(0,4),+m.slice(5,7)-1+n,1).slice(0,7);
function rng(a,b,la,lb,unit){const A=get(a),B=get(b),c=F.cal?.a===a?F.cal:null,n=isD(A)&&isD(B)?diffD(A,B)+(unit==='night'?0:1):null;let g='';
  if(c){const f=c.m+'-01',lead=(new Date(f).getUTCDay()+6)%7,len=diffD(f,monthOf(c.m,1)+'-01'),t=F.ty==='stay'?T():null;
    g=`<div class="cal"><div class="row sp"><button type="button" id="cal-p" data-a="calm:-1" aria-label="Previous month">‹</button><b aria-live="polite">${fd(f,{month:'long',year:'numeric'})}</b><button type="button" id="cal-n" data-a="calm:1" aria-label="Next month">›</button></div>
    <div class="cg">${['Mo','Tu','We','Th','Fr','Sa','Su'].map((d,i)=>`<span${i?'':` style="grid-column:1"`}>${d}</span>`).join('')}${Array.from({length:len},(_,i)=>{const d=addD(f,i),e=d===A||d===B,k=[e?'end':isD(A)&&isD(B)&&d>A&&d<B?'mid':'',d===A?'a':'',d===B||d===A&&!B?'b':'',d===today()?'now':'',t&&d>=t.start&&d<=t.end?'tr':''].filter(Boolean).join(' ');return `<button type="button" id="c-${d}" data-a="cald:${d}" class="${k}"${i?'':` style="grid-column:${lead+1}"`} aria-pressed="${e||k.startsWith('mid')}" aria-label="${fd(d,{weekday:'long',day:'numeric',month:'long',year:'numeric'})}">${i+1}</button>`}).join('')}</div>
    <p class="m" role="status" style="margin-top:6px">${c.old?`Now tap the ${lb.toLowerCase()} day.`:`Tap the ${la.toLowerCase()} day, then the ${lb.toLowerCase()} day.`}${t?' Trip days are underlined.':''}</p></div>`}
  return `<div class="rg" id="rg"><button type="button" class="rgo" id="f-${a}" data-a="cal:${a}:${b}" aria-expanded="${!!c}"><span><small>${la}</small>${fd(A)||'Pick a day'}</span><span id="f-${b}"><small>${lb}</small>${fd(B)||'Pick a day'}</span><span class="m">${n==null?'':n+' '+unit+(n===1?'':'s')}</span></button>${g}</div>`}
const RG={trip:['start','end','First','Last','day'],stay:['pd','qd','Check-in','Check-out','night']};
function drawCal(focus){const id=focus||document.activeElement?.id;$('rg').outerHTML=rng(...RG[F.ty]);if(id)$(id)?.focus({preventScroll:true})}
const calUndo=()=>{const c=F.cal;if(c?.old){set(c.a,c.old[0]);set(c.b,c.old[1]);c.old=null}};
const FORMS={
 trip:{t:i=>i?'Edit trip':'New trip',b:i=>fi('Trip name','name','text','placeholder="Osaka with friends"')+fi('Destination','dest')+rng(...RG.trip)+(i?`<label class="c"><input type="checkbox" id="f-shift" data-p="shift"${F.D.shift?' checked':''}><span>If the first day changes, move all events, flights and stays with it</span></label>`:'')+fi('Home currency','cur','text','maxlength="3" autocapitalize="characters"','Three-letter code. Balances are worked out in this currency.'),
  ok(D){if(!D.name.trim())return['name','Give the trip a name.'];if(!isD(D.start))return['start','Pick the first day.'];if(!isD(D.end)||D.end<D.start)return['end','Now tap the last day.'];if(diffD(D.start,D.end)>119)return['end','A trip can be up to 120 days.'];D.cur=D.cur.trim().toUpperCase();if(!curOk(D.cur))return['cur','Use a three-letter code such as MYR.']},
  save(D,i){const s=D.shift;delete D.shift;const o=S[i];if(o&&s){const n=diffD(o.start,D.start);if(n){all('event',i).forEach(e=>e.date=addD(e.date,n));all('flight',i).forEach(f=>[f,...arr(f.alts)].forEach(x=>{if(isD(x.dd))x.dd=addD(x.dd,n);if(isD(x.ad))x.ad=addD(x.ad,n)}));all('stay',i).forEach(x=>{x.pd=addD(x.pd,n);x.qd=addD(x.qd,n)});D.dayT=Object.fromEntries(Object.entries(D.dayT||{}).map(([k,v])=>[addD(k,n),v]))}}
   S[i||D.id]=D;U.trip=D.id;if(!i){const b=uid();S[b]={id:b,k:'buddy',t:D.id,name:'Me',n:0};U.v='plan';U.day=D.start}}},
 event:{t:i=>i?'Edit event':'New event',b:i=>evF('').replace(/(<label class="f" for="f-place")/,`<div class="two">${fi('Date','date','date')+fi('Start','time','time')+fi('Length (minutes)','dur','number','min="1" inputmode="numeric"')+fs('Type','cat',CATS)}</div><label class="c"><input type="checkbox" id="f-fixed" data-p="fixed"${F.D.fixed?' checked':''}><span>Fixed time, such as a booking. Reordering never moves it.</span></label>$1`)+`<h3>Something else at the same time?</h3>`+altsF(evF)+(i?`<div class="row"><button type="button" data-a="dup">Duplicate</button><button type="button" data-a="evexp">Add an expense for this</button></div>`:''),
  ok(D){if(!D.title.trim())return['title','Give the event a name.'];if(!isD(D.date))return['date','Pick a date.'];if(mins(D.time)==null)return['time','Set a start time.'];D.dur=Math.round(+D.dur);if(!(D.dur>0))return['dur','Length must be at least 1 minute.'];for(let j=0;j<D.alts.length;j++){const a=D.alts[j];if(!a.title.trim())return[`alts.${j}.title`,'Name this alternative or remove it.'];a.dur=Math.round(+a.dur)||D.dur}
   for(const [p,o] of [['',D],...D.alts.map((a,j)=>[`alts.${j}.`,a])])for(const k of['web','map','tix'])if(o[k]&&!url(o[k]))return[p+k,'That link does not look right.']},
  save(D,i){D.start=mins(D.time);delete D.time;const o=S[i]?.date;S[D.id]=D;if(!i||o!==D.date)D.n=1e6;byTime(D.date);if(o&&o!==D.date)byTime(o);U.day=D.date}},
 flight:{t:i=>i?'Edit flight':'New flight',b:()=>flF('')+`<h3>A buddy flying at a different time?</h3>`+altsF(flF),
  ok(D){for(const [p,o] of [['',D],...D.alts.map((a,j)=>[`alts.${j}.`,a])]){if(!o.no.trim()&&!o.from.trim())return[p+'no','Add a flight number or an airport.'];if(!isD(o.dd))return[p+'dd','Pick the departure date.'];if(o.tix&&!url(o.tix))return[p+'tix','That link does not look right.'];if(!isD(o.ad))o.ad=o.dd}},save(D){S[D.id]=D}},
 stay:{t:i=>i?'Edit accommodation':'New accommodation',b:()=>fi('Name','name','text','placeholder="Hotel or apartment"')+fi('Address','place')+rng(...RG.stay)+`<fieldset><legend>Check in</legend><div class="two">${fi('Official, from','oi','time')+fi('Planned','pt','time')}</div></fieldset><fieldset><legend>Check out</legend><div class="two">${fi('Official, by','oo','time')+fi('Planned','qt','time')}</div></fieldset>`+fi('Booking reference','ref')+fi('Google Maps link','map','url','inputmode="url" placeholder="Paste the share link"','Leave empty and the app searches Maps for the address.')+fi('Website','web','url','inputmode="url"')+fi('Notes','note','area','placeholder="Door code, breakfast hours"')+more('',1)+fw('who','Who’s staying'),
  ok(D){if(!D.name.trim())return['name','Give the accommodation a name.'];if(!isD(D.pd))return['pd','Pick the check-in date.'];if(!isD(D.qd)||D.qd<D.pd)return['qd','Now tap the check-out day.'];for(const k of['web','map','tix'])if(D[k]&&!url(D[k]))return[k,'That link does not look right.']},save(D){S[D.id]=D}},
 exp:{t:i=>i?'Edit expense':'New expense',b(){const D=F.D,h=home();return phB('rcpt','receipt')+fi('What for','title','text','placeholder="Dinner"')+`<div class="two">${fi('Amount','amt','number','min="0" step="any" inputmode="decimal"')+fi('Currency','cur','text','maxlength="3" autocapitalize="characters"')}</div><div id="ratebox"${D.cur.toUpperCase()===h?' hidden':''}>${fi('Exchange rate','rate','number','min="0" step="any" inputmode="decimal"',`How many ${h} for 1 unit of that currency`)}</div><div class="two">${fi('Date','date','date')+fs('Type','cat',D.cat===SETTLE?[...ECATS,SETTLE]:ECATS)}</div>`+fs('Paid by','by',buds().map(b=>[b.id,b.name]))+`<div class="f"><span>Split between</span><small>Set 0 to leave someone out, or 2 if they cover two shares.</small><div id="sh">${shF()}</div></div>`+fi('Notes','note','area')},
  ok(D){if(!D.title.trim())return['title','Say what it was for.'];D.amt=+D.amt;if(!(D.amt>0))return['amt','Enter an amount.'];D.cur=D.cur.trim().toUpperCase();if(!curOk(D.cur))return['cur','Use a three-letter code such as MYR.'];D.rate=+D.rate||0;if(D.cur!==home()&&!(D.rate>0))return['rate','Add the exchange rate.'];if(!isD(D.date))D.date=today();if(!Object.values(D.shares).some(n=>n>0))return['by','At least one person needs a share.']},
  save(D){if(D.cur===home())D.rate=1;else{const t=T();t.rates={...t.rates,[D.cur]:D.rate}}S[D.id]=D}},
 buddy:{t:i=>i?'Edit buddy':'Add buddy',b:()=>fi('Name','name'),ok(D){D.name=D.name.trim();if(!D.name)return['name','Enter a name.'];if(buds().some(b=>b.id!==D.id&&b.name.toLowerCase()===D.name.toLowerCase()))return['name','That name is already on this trip.']},save(D){S[D.id]=D}},
 dayname:{t:()=>'Name this day',b:()=>fi('Day name','title','text','placeholder="Old town and street food"'),ok(){},save(D){const t=T();t.dayT={...t.dayT};D.title.trim()?t.dayT[D.date]=D.title.trim():delete t.dayT[D.date]}}
};
const phF=(p,w)=>arr(get(p)).map((r,j)=>`<div>${thumb(r,w)}<button type="button" class="t d" data-a="rdel:${p}:${w}:${j}">Remove</button></div>`).join('')+`<div style="align-content:center;gap:8px"><button type="button" data-a="cam:${p}:${w}">Take ${w} photo</button><button type="button" data-a="pic:${p}:${w}">Choose an image</button></div>`;
function shF(){const D=F.D,x={...D,cur:D.cur.toUpperCase(),amt:+D.amt||0,rate:+D.rate||0},s=split(x);return buds().map(b=>{const n=D.shares[b.id]||0;return `<div class="row sp" style="margin-top:6px"><span class="g">${esc(b.name)} <span class="m">${n?mu(s[b.id]||0):'not included'}</span></span><div class="st" role="group" aria-label="Shares for ${esc(b.name)}"><button type="button" id="sm-${b.id}" data-a="sh:${b.id}:-1" aria-label="Fewer shares">−</button><span>${n}</span><button type="button" id="sp-${b.id}" data-a="sh:${b.id}:1" aria-label="More shares">+</button></div></div>`}).join('')}
function open(ty,id,D){F={ty,id,D};if(ty==='trip'&&!id)F.cal={a:'start',b:'end',m:D.start.slice(0,7)};draw();if(!$('dlg').open)$('dlg').showModal();$('body').scrollTop=0}
$('body').addEventListener('toggle',e=>{if(F&&e.target.id?.startsWith('x-'))(F.o??={})[e.target.id.slice(2)]=e.target.open},true);
function draw(){const a=document.activeElement?.id,y=$('body').scrollTop,f=FORMS[F.ty];$('dt').textContent=f.t(F.id);$('body').innerHTML=`<p class="err" id="ferr" role="alert" hidden></p>`+f.b(F.id);
  $('foot').innerHTML=(F.id&&F.ty!=='dayname'?`<button class="d" data-a="del">Delete</button>`:'<span></span>')+`<button class="p" data-a="save">Save</button>`;$('body').scrollTop=y;if(a)$(a)?.focus({preventScroll:true})}
function close(){F=null;$('dlg').close()}
$('dlg').addEventListener('close',()=>{F=null;document.body.append($('toast'))});
function save(){const f=FORMS[F.ty],{D,id}=F,e=f.ok(D);if(e){const m=$('ferr');m.hidden=false;m.textContent=e[1];const x=$('f-'+e[0]),xd=x?.closest('details');if(xd)xd.open=true;x?.scrollIntoView({block:'center'});x?.focus();x?.setAttribute('aria-invalid','true');return toast(e[1])}
  const old=S[id]?imgs(S[id]):[];const d=copy(D);close();mut(()=>f.save(d,id),'Saved');
  const gone=old.filter(r=>!/^data:/.test(r)&&!Object.values(S).some(x=>imgs(x).includes(r)));if(gone.length){UNDO=[];render();toast('Saved');gone.forEach(r=>{delete PHO[r];(mode==='db'?assets.delete(r):Store.deletePhoto(r)).catch(()=>{})})}}
function del(btn){const{ty,id}=F;
  if(ty==='buddy'){if(exps().some(x=>x.by===id||x.shares?.[id]>0))return toast(bn(id)+' is part of some expenses. Change those first.');if(buds().length<2)return toast('A trip needs at least one person.')}
  if(ty==='trip'&&!btn.dataset.s){btn.dataset.s=1;btn.textContent='Tap again to delete everything';return}
  close();mut(()=>{delete S[id];if(ty==='trip')Object.values(S).filter(x=>x.t===id).forEach(x=>delete S[x.id]);
   if(ty==='buddy')Object.values(S).forEach(x=>{[x,...arr(x.alts)].forEach(o=>{if(o.who)o.who=o.who.filter(i=>i!==id)})})},'Deleted')}
$('body').addEventListener('input',e=>{const p=e.target.dataset.p;if(!p||!F)return;set(p,e.target.type==='checkbox'?e.target.checked:e.target.value);
  if(F.ty==='exp'){if(p==='cur'){const c=F.D.cur.toUpperCase(),h=home();$('ratebox').hidden=c===h;const r=T().rates?.[c];if(r&&c!==h){F.D.rate=r;$('f-rate').value=r}}if(/^(amt|cur|rate)$/.test(p))$('sh').innerHTML=shF()}
  if(/(^|\.)dd$/.test(p)){const q=p.slice(0,-2)+'ad';if(!get(q)||get(q)<get(p)){set(q,get(p));$('f-'+q).value=get(p)}}});
$('body').addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.tagName==='INPUT'){e.preventDefault();save()}});
const newExp=()=>{const l=exps()[0],c=l?.cur||home();return{id:uid(),k:'exp',t:U.trip,title:'',amt:'',cur:c,rate:T().rates?.[c]||'',date:today(),cat:'Food',by:l&&S[l.by]?l.by:buds()[0]?.id,shares:Object.fromEntries(buds().map(b=>[b.id,1])),note:'',rcpt:[]}};

// ---------- receipts ----------
async function shrink(f,max,q){const u=URL.createObjectURL(f);try{const im=new Image;im.src=u;await im.decode();const k=Math.min(1,max/Math.max(im.naturalWidth,im.naturalHeight)),c=document.createElement('canvas');c.width=Math.round(im.naturalWidth*k);c.height=Math.round(im.naturalHeight*k);const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(im,0,0,c.width,c.height);return c}finally{URL.revokeObjectURL(u)}}
async function photos(files){if(!files.length||!T())return;if(!F||!FORMS[F.ty])return;const target=F.D,[p,w]=PH;if(!Array.isArray(get(p)))set(p,[]);const list=get(p);
  if(mode!=='local'&&!assets)return toast('Photos can’t be stored from this view. You need edit access.');
  toast('Adding photo…');
  for(const f of files){try{let r;if(mode==='local')r=await putPhoto((await shrink(f,1600)).toDataURL('image/jpeg',.75));else{const c=await shrink(f,1800);const b=await new Promise(z=>c.toBlob(z,'image/jpeg',.82));r=(await assets.upload(b)).id}list.push(r)}catch(e){toast(e?.message&&e.code?'Photo not stored: '+e.message:'That photo could not be read. Try a JPG or PNG.');continue}toast('Photo added. Tap Save to keep it.')}
  if(F?.D===target&&$('ph-'+p))$('ph-'+p).innerHTML=phF(p,w)}
for(const i of['cam','pic'])$(i).addEventListener('change',e=>{const f=[...e.target.files];e.target.value='';photos(f)});

// ---------- JSON in and out ----------
const nm=w=>arr(w).filter(i=>S[i]).map(bn);
function toJSON(){const t=T(),tk=o=>({ticketUrl:o.tix||'',ticketImages:arr(o.timg)}),ct=o=>({contact:{name:o.cn||'',phone:o.cp||'',email:o.ce||''}}),fo=o=>({airline:o.air,flightNo:o.no,fromAirport:o.from,fromTerminal:o.ft,departDate:o.dd,departTime:o.dt,toAirport:o.to,toTerminal:o.tt,arriveDate:o.ad,arriveTime:o.at,bookingRef:o.ref,note:o.note,...tk(o),who:nm(o.who)}),eo=o=>({title:o.title,durationMin:o.dur,place:o.place,description:o.desc,websiteUrl:o.web,googleMapUrl:o.map,...ct(o),...tk(o),who:nm(o.who)});
  return{schemaVersion:1,trip:{name:t.name,destination:t.dest,startDate:t.start,endDate:t.end,homeCurrency:t.cur},buddies:buds().map(b=>b.name),flights:flights().map(f=>({...fo(f),alternatives:arr(f.alts).map(fo)})),
  accommodation:stays().map(o=>({name:o.name,address:o.place,checkInDate:o.pd,officialCheckIn:o.oi,plannedCheckIn:o.pt,checkOutDate:o.qd,officialCheckOut:o.oo,plannedCheckOut:o.qt,bookingRef:o.ref,websiteUrl:o.web,googleMapUrl:o.map,note:o.note,...ct(o),...tk(o),who:nm(o.who)})),
  days:days().map(d=>({date:d,title:t.dayT?.[d]||'',events:evs(d).map(e=>({start:hm(e.start),...eo(e),category:e.cat,fixedTime:!!e.fixed,alternatives:arr(e.alts).map(eo)}))})),
  expenses:exps().reverse().map(x=>({title:x.title,amount:x.amt,currency:x.cur,rateToHome:x.rate,date:x.date,category:x.cat,paidBy:bn(x.by),split:Object.fromEntries(Object.entries(x.shares).filter(([i,n])=>S[i]&&n>0).map(([i,n])=>[bn(i),n])),note:x.note,receipts:arr(x.rcpt)}))}}
const str=(x,n=300)=>x==null||typeof x==='object'?'':String(x).trim().slice(0,n), names=x=>(Array.isArray(x)?x:x&&typeof x==='object'?Object.keys(x):x?[x]:[]).map(v=>str(v?.name??v,60)).filter(v=>v&&!/^(everyone|all)$/i.test(v));
function parse(txt){
  txt=txt.replace(/^\uFEFF/,'');const a=txt.indexOf('{'),b=txt.lastIndexOf('}');if(a<0||b<a)return{err:'No JSON found. Paste the whole answer, from the first { to the last }.'};txt=txt.slice(a,b+1);let r;
  try{r=JSON.parse(txt)}catch(e){const strip=s=>s.replace(/"(?:\\.|[^"\\])*"|\/\/[^\n]*|,(?=\s*[}\]])/g,m=>m[0]==='"'?m:'');try{r=JSON.parse(strip(txt))}catch{try{r=JSON.parse(strip(txt.replace(/[“”]/g,'"')))}catch{return{err:'The JSON is broken or cut off. Ask the AI to “send the complete, valid JSON again”. ('+e.message.slice(0,120)+')'}}}}
  const warn=[],R=r.trip&&typeof r.trip==='object'?r.trip:r,time=s=>{const m=mins(str(s));return m==null?'':hm(m)};
  const pics=q=>arr(q).filter(q=>typeof q==='string'&&(mode==='local'&&/^data:image\/(jpeg|png|webp);base64,[\w+\/=]+$/.test(q)||/^[\w.-]{4,200}$/.test(q))),tk=o=>({tix:url(str(o.ticketUrl,1500)),timg:pics(o.ticketImages)}),ct=o=>{const c=o.contact;return typeof c==='string'?{cn:str(c),cp:'',ce:''}:{cn:str(c?.name),cp:str(c?.phone,60),ce:str(c?.email,120)}};
  const eo=(e,d)=>{let dur=Math.round(+(e.durationMin??e.duration??e.minutes));const s=mins(str(e.start??e.time)),z=mins(str(e.end));if(!(dur>0)&&s!=null&&z!=null)dur=(z-s+1440)%1440;return{title:str(e.title??e.name)||'Untitled',dur:dur>0?Math.min(dur,2880):d||60,place:str(e.place??e.location??e.address),desc:str(e.description??e.notes,4000),web:url(str(e.websiteUrl??e.website??e.url,1500)),map:url(str(e.googleMapUrl??e.googleMapsUrl??e.mapUrl,1500)),...ct(e),...tk(e),who:names(e.who)}};
  const fo=f=>{const dd=str(f.departDate??f.date),ad=str(f.arriveDate);return{air:str(f.airline),no:str(f.flightNo??f.flightNumber,30),from:str(f.fromAirport??f.from),ft:str(f.fromTerminal),to:str(f.toAirport??f.to),tt:str(f.toTerminal),dd:isD(dd)?dd:'',dt:time(f.departTime),ad:isD(ad)?ad:isD(dd)?dd:'',at:time(f.arriveTime),ref:str(f.bookingRef),note:str(f.note,4000),...tk(f),who:names(f.who??f.travellers)}};
  const days=[];arr(r.days??r.itinerary).forEach((d,i)=>{if(!d||typeof d!=='object')return;const date=isD(str(d.date))?str(d.date):isD(R.startDate)?addD(R.startDate,i):'';if(!date){warn.push(`Day ${i+1} has no valid date, so it was skipped.`);return}
   let c=540;const events=arr(d.events??d.activities).filter(e=>e&&typeof e==='object').map(e=>{const o=eo(e);let s=mins(str(e.start??e.time??e.startTime));if(s==null){warn.push(`“${o.title}” had no start time, so it follows the event before it.`);s=Math.min(c,1439)}c=s+o.dur;const ct=str(e.category);return{...o,start:s,cat:CATS.find(x=>x.toLowerCase()===ct.toLowerCase())||'Other',fixed:e.fixedTime===true,alts:arr(e.alternatives).filter(x=>x&&typeof x==='object').map(x=>eo(x,o.dur))}});days.push({date,title:str(d.title),events})});
  const fl=arr(r.flights).filter(f=>f&&typeof f==='object').map(f=>({...fo(f),alts:arr(f.alternatives).filter(x=>x&&typeof x==='object').map(fo)}));fl.forEach(f=>{if(!f.dd)warn.push(`Flight ${f.no||f.from} has no valid date.`)});
  const sy=arr(r.accommodation??r.accommodations??r.hotels).filter(x=>x&&typeof x==='object').flatMap(x=>{const a=str(x.checkInDate),b=str(x.checkOutDate),name=str(x.name)||'Accommodation';if(!isD(a)||!isD(b)||b<a){warn.push(`“${name}” has no valid check-in and check-out dates, so it was skipped.`);return[]}return[{name,place:str(x.address??x.place),pd:a,oi:time(x.officialCheckIn),pt:time(x.plannedCheckIn),qd:b,oo:time(x.officialCheckOut),qt:time(x.plannedCheckOut),ref:str(x.bookingRef),web:url(str(x.websiteUrl,1500)),map:url(str(x.googleMapUrl,1500)),note:str(x.note,4000),...ct(x),...tk(x),who:names(x.who)}]});
  const ds=[...sy.flatMap(x=>[x.pd,x.qd]),...days.map(d=>d.date),...fl.map(f=>f.dd).filter(Boolean)].sort(),st=isD(R.startDate)?R.startDate:ds[0],en=isD(R.endDate)&&R.endDate>=st?R.endDate:ds[ds.length-1]||st;if(!st)return{err:'The JSON has no dates I can use. It needs trip.startDate or dated days, written like 2027-03-12.'};
  const cur=str(R.homeCurrency??R.currency,3).toUpperCase(),hc=curOk(cur)?cur:T()?.cur||'MYR';
  const ex=arr(r.expenses).filter(x=>x&&typeof x==='object').flatMap(x=>{const amt=+x.amount;if(!(amt>0)){warn.push(`Expense “${str(x.title)}” has no amount, so it was skipped.`);return[]}const c=str(x.currency,3).toUpperCase(),sp=x.split??x.splitBetween;return[{title:str(x.title)||'Expense',amt,cur:curOk(c)?c:hc,rate:+x.rateToHome>0?+x.rateToHome:0,date:isD(str(x.date))?str(x.date):st,cat:[...ECATS,SETTLE].find(q=>q.toLowerCase()===str(x.category).toLowerCase())||'Other',by:str(x.paidBy,60),split:sp&&!Array.isArray(sp)&&typeof sp==='object'?Object.fromEntries(Object.entries(sp).map(([k,v])=>[k.trim(),Math.max(0,+v||0)])):names(sp),note:str(x.note,4000),rcpt:pics(x.receipts)}]});
  const bs=[];const add=n=>{if(n&&!bs.some(b=>b.toLowerCase()===n.toLowerCase()))bs.push(n)};names(r.buddies).forEach(add);fl.forEach(f=>[f,...f.alts].forEach(o=>o.who.forEach(add)));sy.forEach(o=>o.who.forEach(add));days.forEach(d=>d.events.forEach(e=>[e,...e.alts].forEach(o=>o.who.forEach(add))));ex.forEach(x=>{add(x.by);(Array.isArray(x.split)?x.split:Object.keys(x.split)).forEach(add)});
  if(!days.length&&!fl.length&&!ex.length&&!sy.length)return{err:'I found JSON, but no days, flights or expenses in it. Use “Copy prompt” so the AI knows the format.'};
  const ph={};if(r.photos&&typeof r.photos==='object')for(const k in r.photos)if(/^[\w.-]{4,200}$/.test(k)&&/^data:image\/(jpeg|png|webp);base64,[\w+\/=]+$/.test(r.photos[k]))ph[k]=r.photos[k];
  return{warn,ph,j:{trip:{name:str(R.name??R.title,80)||'My trip',dest:str(R.destination),start:st,end:en,cur:hc},buddies:bs,flights:fl,stays:sy,days,expenses:ex}}}
async function load(how){const j=CHECK?.j;if(!j)return;try{for(const k in CHECK.ph)if(!PHO[k])await putPhoto(CHECK.ph[k],k)}catch{toast('Some photos did not fit on this device.')}
  const old=how==='new'?null:T();
  mut(()=>{const t=old?.id||uid();
    if(how==='replace')Object.values(S).filter(x=>x.t===t).forEach(x=>delete S[x.id]);
    if(how==='add'){if(j.trip.start<old.start)old.start=j.trip.start;if(j.trip.end>old.end)old.end=j.trip.end}else S[t]={id:t,k:'trip',name:j.trip.name,dest:j.trip.dest,start:j.trip.start,end:j.trip.end,cur:j.trip.cur,rates:how==='replace'?old.rates||{}:{},dayT:{}};
    U.trip=t;const Tn=S[t];const m={};buds().forEach(b=>m[b.name.toLowerCase()]=b.id);let n=buds().length;
    (j.buddies.length||n?j.buddies:['Me']).forEach(b=>{if(!m[b.toLowerCase()]){const i=uid();m[b.toLowerCase()]=i;S[i]={id:i,k:'buddy',t,name:b,n:n++}}});
    const ids=w=>w.map(x=>m[x.toLowerCase()]).filter(Boolean),wh=o=>({...o,who:ids(o.who)});
    j.flights.forEach(f=>{const i=uid();S[i]={id:i,k:'flight',t,...wh(f),alts:f.alts.map(wh)}});
    j.stays.forEach(x=>{const i=uid();S[i]={id:i,k:'stay',t,...wh(x)}});
    j.days.forEach(d=>{if(d.title)Tn.dayT={...Tn.dayT,[d.date]:d.title};d.events.forEach(e=>{const i=uid();S[i]={id:i,k:'event',t,date:d.date,n:1e6,...wh(e),alts:e.alts.map(wh)}});byTime(d.date)});
    j.expenses.forEach(x=>{const i=uid(),sh={};if(Array.isArray(x.split))(x.split.length?ids(x.split):Object.values(m)).forEach(k=>sh[k]=1);else for(const k in x.split)sh[m[k.toLowerCase()]]=x.split[k];const{split:_,by,...o}=x;const rate=o.cur===Tn.cur?1:o.rate||Tn.rates?.[o.cur]||0;if(rate&&o.cur!==Tn.cur)Tn.rates={...Tn.rates,[o.cur]:rate};S[i]={id:i,k:'exp',t,...o,rate,by:m[by.toLowerCase()]||buds()[0].id,shares:sh}});
  },how==='add'?'Added to this trip':'Trip loaded');
  CHECK=null;U.paste='';U.v='plan';U.who='';U.day=j.days[0]?.date||j.trip.start;render();scrollTo(0,0)}
const SHAPE=`{
  "trip": {"name": "", "destination": "", "startDate": "YYYY-MM-DD", "endDate": "YYYY-MM-DD", "homeCurrency": "MYR"},
  "buddies": ["Me", "Mei"],
  "flights": [{"airline": "", "flightNo": "", "fromAirport": "KUL", "fromTerminal": "", "departDate": "YYYY-MM-DD", "departTime": "HH:MM", "toAirport": "KIX", "toTerminal": "", "arriveDate": "YYYY-MM-DD", "arriveTime": "HH:MM", "bookingRef": "", "note": "", "ticketUrl": "", "who": ["Me"],
    "alternatives": [{"same fields as a flight": "for a buddy who flies at another time", "who": ["Mei"]}]}],
  "accommodation": [{"name": "", "address": "", "checkInDate": "YYYY-MM-DD", "officialCheckIn": "15:00", "plannedCheckIn": "HH:MM", "checkOutDate": "YYYY-MM-DD", "officialCheckOut": "11:00", "plannedCheckOut": "HH:MM", "bookingRef": "", "websiteUrl": "", "googleMapUrl": "", "note": "", "contact": {"name": "", "phone": "", "email": ""}, "ticketUrl": "", "who": []}],
  "days": [{"date": "YYYY-MM-DD", "title": "short name for the day", "events": [
    {"start": "HH:MM", "durationMin": 45, "title": "", "category": "${CATS.join(' | ')}", "place": "name and full address", "description": "", "websiteUrl": "", "googleMapUrl": "", "contact": {"name": "", "phone": "+country code", "email": ""}, "ticketUrl": "", "fixedTime": false, "who": [],
     "alternatives": [{"title": "", "durationMin": 45, "place": "", "description": "", "websiteUrl": "", "googleMapUrl": "", "who": []}]}]}],
  "expenses": [{"title": "", "amount": 0, "currency": "JPY", "rateToHome": 0.03, "date": "YYYY-MM-DD", "category": "${ECATS.join(' | ')}", "paidBy": "Me", "split": {"Me": 1, "Mei": 1}, "note": ""}]
}`;
const prompt=()=>`Plan a trip and reply with ONE complete JSON object only, with no text before or after it.

What I want: ${U.wish.trim()||'(describe the trip here)'}

Use exactly this shape:
${SHAPE}

Rules:
- Times are 24-hour local time. Plan each day to the minute, and make travel between places its own event with category "Transport".
- Events in a day must not overlap. Use "alternatives" for a different option at the same time, such as a rainy-day choice.
- officialCheckIn is the earliest the property allows, officialCheckOut the latest. The planned times are ours. Leave official times empty if unsure.
- "who": [] means everyone. Otherwise use names from "buddies".
- fixedTime is true only for things with a booked or set time.
- googleMapUrl: https://www.google.com/maps/search/?api=1&query= followed by the URL-encoded place name and city.
- Leave websiteUrl empty unless you are sure of the official address.
- Never invent flight numbers, booking references, ticket links, contacts or expenses. Leave out any I have not given you, using [] for an empty list.
${T()&&!U.noctx?`\nMy current plan. Keep what is here unless I asked to change it:\n${JSON.stringify(ctx())}`:''}`;
const ctx=()=>{const j=toJSON();j.expenses=[];j.flights.forEach(f=>[f,...f.alternatives].forEach(o=>{o.bookingRef=o.ticketUrl='';delete o.ticketImages}));j.accommodation.forEach(o=>{o.bookingRef=o.ticketUrl='';delete o.ticketImages;delete o.contact});j.days.forEach(d=>d.events.forEach(e=>[e,...e.alternatives].forEach(o=>{o.ticketUrl='';delete o.ticketImages;delete o.contact})));return j};
async function copyT(t,m){try{await(Store.copy?Store.copy(t):navigator.clipboard.writeText(t));toast(m)}catch{F={ty:'copy'};$('dt').textContent='Copy this text';$('body').innerHTML=`<textarea id="cp" readonly style="min-height:50vh">${esc(t)}</textarea>`;$('foot').innerHTML='';$('dlg').showModal();$('cp').select()}}

// ---------- files ----------
const lib=u=>lib[u]??=new Promise((ok,no)=>{const s=document.createElement('script'),inl=document.querySelector(`script[data-lib="${u}"]`);if(inl){s.textContent=inl.textContent;document.head.append(s);return ok()}s.src=u;s.onload=ok;s.onerror=()=>{delete lib[u];s.remove();no(new Error('load'))};document.head.append(s)});
const fname=x=>(T().name.replace(/[^\p{L}\p{N} _-]+/gu,'').trim()||'Trip')+'.'+x;
let OUT=null;
const TYPE={pdf:'application/pdf',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',json:'application/json'};
async function give(n,data){
  if(dl){try{await dl.save({filename:n,data});toast('File saved')}catch(e){toast(e?.code==='declined'?'Not saved.':'Could not save the file. Please try again.')}return}
  if(Store.share){try{await Store.share(n,new Blob([data]))}catch{toast('Could not share the file. Please try again.')}return}
  OUT=new File([data],n,{type:TYPE[n.split('.').pop()]});F={ty:'file'};$('dt').textContent='Your file is ready';$('body').innerHTML=`<p><b>${esc(n)}</b></p><p class="m">Tap Save or share, then pick Save to Files, WhatsApp or anything else.</p>`;$('foot').innerHTML='<span></span><button class="p" data-a="out">Save or share</button>';$('dlg').showModal()}
async function out(){const f=OUT;if(navigator.canShare?.({files:[f]})){try{await navigator.share({files:[f]});close();return}catch(e){if(e.name==='AbortError')return}}
  const a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=f.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6e4);close()}
const con=o=>[o.cn,o.cp,o.ce].filter(Boolean).join(', ');
async function xls(){
  await lib('vendor/exceljs.min.js');const w=new ExcelJS.Workbook,cn=n=>{let s='';while(n>0){s=String.fromCharCode(65+(n-1)%26)+s;n=Math.floor((n-1)/26)}return s},B=buds(),h=home(),nf=c=>dec(c)?'#,##0.'+'0'.repeat(dec(c)):'#,##0',dt=s=>isD(s)?new Date(s):'';
  const sh=(n,cols)=>{const s=w.addWorksheet(n,{views:[{state:'frozen',ySplit:1}],pageSetup:{orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0,paperSize:9}});s.columns=cols.map(([header,width])=>({header,width}));s.getRow(1).eachCell(c=>{c.font={bold:true,color:{argb:'FFFFFFFF'}};c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF17459E'}}});return s};
  const fin=s=>s.eachRow((r,i)=>r.eachCell(c=>{c.alignment={vertical:'top',wrapText:true};if(c.value instanceof Date)c.numFmt='ddd d mmm yyyy'})),ln=u=>u?{text:u,hyperlink:u}:'';
  const a=sh('Itinerary',[['Date',17],['Start',8],['End',8],['Minutes',9],['Event',32],['Option',12],['Type',13],['Place',30],['Who',18],['Description',46],['Website',30],['Google Maps',30],['Contact',28],['Ticket link',28],['Ticket images',10]]);
  days().forEach(d=>evs(d).forEach(e=>[e,...arr(e.alts)].forEach((o,i)=>{const r=a.addRow([dt(d),hm(e.start),endHm(e.start+(o.dur||e.dur)),o.dur||e.dur,o.title,i?'Alternative':'',e.cat,o.place,whoTxt(o.who),o.desc,ln(url(o.web)),ln(mapOf(o)),con(o),ln(url(o.tix)),arr(o.timg).length]);if(i)r.eachCell(c=>c.font={italic:true,color:{argb:'FF525C70'}})})));fin(a);
  const f=sh('Flights',[['Option',12],['Airline',18],['Flight no',12],['From',12],['Terminal',11],['Depart date',17],['Depart',9],['To',12],['Terminal',11],['Arrive date',17],['Arrive',9],['Who',20],['Booking ref',14],['Notes',36],['Ticket link',28]]);
  flights().forEach(x=>[x,...arr(x.alts)].forEach((o,i)=>f.addRow([i?'Alternative':'Main',o.air,o.no,o.from,o.ft,dt(o.dd),o.dt,o.to,o.tt,dt(o.ad),o.at,whoTxt(o.who),o.ref,o.note,ln(url(o.tix))])));fin(f);
  const v=sh('Accommodation',[['Name',28],['Address',34],['Check-in date',17],['Official from',12],['Planned in',11],['Check-out date',17],['Official by',12],['Planned out',11],['Nights',8],['Who',18],['Booking ref',14],['Contact',28],['Website',28],['Google Maps',28],['Ticket link',28],['Notes',34]]);
  stays().forEach(o=>v.addRow([o.name,o.place,dt(o.pd),o.oi,o.pt,dt(o.qd),o.oo,o.qt,diffD(o.pd,o.qd),whoTxt(o.who),o.ref,con(o),ln(url(o.web)),ln(mapOf(o)),ln(url(o.tix)),o.note]));fin(v);
  const X=exps().reverse(),c=sh('Expenses',[['Date',17],['Expense',30],['Type',13],['Amount',12],['Currency',10],['Rate to '+h,12],['Amount in '+h,15],['Paid by',14],...B.map(b=>['Share: '+b.name,14]),['Receipt photos',11],['Notes',30]]);
  X.forEach((x,i)=>{const s=split(x),r=i+2,rw=c.addRow([dt(x.date),x.title,x.cat,x.amt,x.cur,x.cur===h?1:x.rate||0,{formula:`ROUND(D${r}*F${r},${dec(h)})`,result:units(x)/unit()},bn(x.by),...B.map(b=>(s[b.id]||0)/unit()),arr(x.rcpt).length,x.note]);rw.getCell(4).numFmt=nf(x.cur);for(let k=7;k<=8+B.length;k++)if(k!==8)rw.getCell(k).numFmt=nf(h)});fin(c);
  const e=X.length+1,g=sh('Balances',[['Buddy',20],['Paid ('+h+')',16],['Share ('+h+')',16],['Balance',16],['',30]]),b=balances();
  B.forEach((p,i)=>{const r=i+2,q=cn(9+i),v=b[p.id];g.addRow([p.name,X.length?{formula:`SUMIF(Expenses!$H$2:$H$${e},A${r},Expenses!$G$2:$G$${e})`,result:v.paid/unit()}:0,X.length?{formula:`SUM(Expenses!${q}$2:${q}$${e})`,result:v.share/unit()}:0,{formula:`B${r}-C${r}`,result:v.net/unit()},v.net>0?'gets back':v.net<0?'owes':'settled']);for(let k=2;k<5;k++)g.getRow(r).getCell(k).numFmt=nf(h)});
  g.addRow([]);settle().forEach(([p,q,v])=>g.addRow([`${bn(p)} pays ${bn(q)}`,v/unit()]).getCell(2).numFmt=nf(h));fin(g);
  await give(fname('xlsx'),new Blob([await w.xlsx.writeBuffer()]))}
async function pdf(){
  await lib('vendor/jspdf.umd.min.js');const d=new jspdf.jsPDF({unit:'pt',format:'a4',compress:true}),W=595,H=842,M=44,cx=document.createElement('canvas').getContext('2d');let y=0;
  const clean=s=>String(s??'').replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/[–—−]/g,'-').replace(/…/g,'...').replace(/[\u2002-\u200b\u202f\t]/g,' '),lat=s=>/^[\x20-\x7e\xa0-\xff]*$/.test(s),cf=(z,b)=>`${b?700:400} ${z}px Overpass,"Noto Sans","Noto Sans CJK SC",sans-serif`;
  const wd=(s,z,b)=>{if(lat(s)){d.setFont('helvetica',b?'bold':'normal');d.setFontSize(z);return d.getTextWidth(s)}cx.font=cf(z,b);return cx.measureText(s).width};
  const put=(s,x,yy,z,b,col)=>{if(!s)return;if(lat(s)){d.setFont('helvetica',b?'bold':'normal');d.setFontSize(z);d.setTextColor(col);d.text(s,x,yy);return}const w=wd(s,z,b),c=document.createElement('canvas');c.width=Math.ceil(w*4)+8;c.height=Math.ceil(z*6);const g=c.getContext('2d');g.scale(4,4);g.font=cf(z,b);g.fillStyle=col;g.fillText(s,0,z*1.1);d.addImage(c.toDataURL('image/png'),'PNG',x,yy-z*1.1,c.width/4,c.height/4,undefined,'FAST')};
  const wrap=(s,w,z,b)=>clean(s).split('\n').flatMap(p=>{const o=[];let l='';for(const k of p.match(/[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef\u0e00-\u0e7f]|[^\s\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef\u0e00-\u0e7f]+|\s+/g)||['']){if(l&&wd(l+k,z,b)>w){o.push(l.trimEnd());l=k.trimStart()}else l+=k;while(wd(l,z,b)>w&&[...l].length>1){let c=[...l],n=c.length;while(n>1&&wd(c.slice(0,n).join(''),z,b)>w)n--;o.push(c.slice(0,n).join(''));l=c.slice(n).join('')}}o.push(l.trimEnd());return o});
  const need=h=>{if(y+h>H-46){d.addPage();y=52}},para=(s,x,w,z=10,b=0,col='#121a2b')=>{if(!s)return;for(const l of wrap(s,w,z,b)){need(z*1.4);put(l,x,y+z,z,b,col);y+=z*1.4}},link=(t,u,x)=>{put(t,x,y+9,9,1,'#17459e');d.link(x,y,wd(t,9,1),13,{url:u});return x+wd(t,9,1)+16};
  const head=s=>{need(80);y+=14;put(clean(s),M,y+15,15,1,'#17459e');y+=22;d.setDrawColor('#cc1f2d');d.setLineWidth(1.2);d.line(M,y,W-M,y);y+=8};
  const lk=(o,x)=>{const L=[['Google Maps',mapOf(o)],['Website',url(o.web)],['Ticket',url(o.tix)]].filter(l=>l[1]);if(L.length){need(14);let q=x;for(const l of L)q=link(l[0],l[1],q);y+=14}};
  const t=T();d.setFillColor('#17459e');d.rect(0,0,W,92,'F');put(wrap(t.name,W-2*M,26,1)[0],M,48,26,1,'#ffffff');put(clean([t.dest,fd(t.start,{day:'numeric',month:'long',year:'numeric'})+' to '+fd(t.end,{day:'numeric',month:'long',year:'numeric'}),buds().map(b=>b.name).join(', ')].filter(Boolean).join('  |  ')).slice(0,110),M,70,10.5,0,'#ffffff');
  for(let x=-10,i=0;x<W+10;x+=22,i++){d.setFillColor(['#cc1f2d','#ffffff','#2d63cf','#ffffff'][i%4]);d.lines([[22,0],[-5,8],[-22,0]],x+5,92,[1,1],'F',true)}y=108;
  if(flights().length){head('Flights');flights().forEach(f=>[f,...arr(f.alts)].forEach((o,i)=>{const x=M+(i?16:0),w=W-M-x;need(44);para((i?'Alternative: ':'')+([o.air,o.no].filter(Boolean).join(' ')||'Flight'),x,w,11,1);para(`${fd(o.dd)} ${o.dt||'time to add'}  ${[o.from,o.ft].filter(Boolean).join(' ')}   to   ${fd(o.ad)} ${o.at||''}  ${[o.to,o.tt].filter(Boolean).join(' ')}`,x,w);para([whoTxt(o.who),o.ref&&'Booking '+o.ref,o.note].filter(Boolean)  .join('. '),x,w,9,0,'#525c70');lk(o,x);y+=6}))}
  if(stays().length){head('Accommodation');stays().forEach(o=>{need(60);const w=W-2*M;para(o.name,M,w,11,1);para(o.place,M,w,9,0,'#525c70');para(`Check in ${fd(o.pd)}: planned ${o.pt||'not set'}, official from ${o.oi||'not set'}`,M,w);para(`Check out ${fd(o.qd)}: planned ${o.qt||'not set'}, official by ${o.oo||'not set'}`,M,w);para([whoTxt(o.who),o.ref&&'Booking '+o.ref,o.note].filter(Boolean).join('. '),M,w,9,0,'#525c70');if(con(o))para('Contact: '+con(o),M,w,9.5);lk(o,M);y+=6})}
  days().forEach((k,n)=>{const l=evs(k);if(!l.length)return;head(`Day ${n+1}, ${fd(k,{weekday:'long',day:'numeric',month:'long'})}${t.dayT?.[k]?': '+t.dayT[k]:''}`);l.forEach(e=>{[e,...arr(e.alts)].forEach((o,i)=>{const x=M+88+(i?14:0),w=W-M-x;need(46);if(!i)put(`${hm(e.start)} - ${endHm(e.start+e.dur)}`,M,y+11,10.5,1,'#121a2b');para((i?'Or: ':'')+o.title,x,w,11,!i);para([durTxt(o.dur||e.dur),i?'':e.cat,o.place,buds().length>1?whoTxt(o.who):''].filter(Boolean).join('  |  '),x,w,9,0,'#525c70');para(o.desc,x,w,9.5);if(con(o))para('Contact: '+con(o),x,w,9.5);lk(o,x);y+=5});d.setDrawColor('#d5dae4');d.setLineWidth(.5);d.line(M,y,W-M,y);y+=7})});
  if(!U.noexp&&exps().length){head('Expenses');exps().reverse().forEach(x=>{need(32);const a=money(x.amt,x.cur)+(x.cur!==home()&&x.rate?`  (${mu(units(x))})`:'');put(a,W-M-wd(a,10,1),y+10,10,1,'#121a2b');para(x.title,M,W-2*M-wd(a,10,1)-20,10.5,1);para(`${fd(x.date)}. ${bn(x.by)} paid, shared by ${Object.keys(split(x)).map(bn).join(', ')}`,M,340,9,0,'#525c70');y+=4});y+=4;para('Total '+mu(total()),M,400,13,1);settle().forEach(([a,b,v])=>para(`${bn(a)} pays ${bn(b)} ${mu(v)}`,M,400,10.5))}
  const N=d.getNumberOfPages();for(let i=1;i<=N;i++){d.setPage(i);put(`Page ${i} of ${N}`,W-M-60,H-22,9,0,'#525c70')}
  await give(fname('pdf'),d.output('blob'))}

// ---------- sample ----------
function sample(){const s=addD(today(),21),d=n=>addD(s,n),g=(start,durationMin,title,category,place,description='',x={})=>({start,durationMin,title,category,place,description,...x});
  CHECK=parse(JSON.stringify({trip:{name:'Osaka (sample)',destination:'Osaka, Japan',startDate:s,endDate:d(2),homeCurrency:'MYR'},buddies:['Me','Mei','Raj'],
  flights:[{airline:'Example Air',flightNo:'XX 101',fromAirport:'KUL',fromTerminal:'Terminal 1',departDate:s,departTime:'01:10',toAirport:'KIX',toTerminal:'Terminal 1',arriveDate:s,arriveTime:'08:35',note:'Made-up flight for this sample.',who:['Me','Mei'],alternatives:[{airline:'Example Air',flightNo:'XX 205',fromAirport:'SIN',departDate:s,departTime:'08:20',toAirport:'KIX',arriveDate:s,arriveTime:'15:40',who:['Raj']}]}],
  accommodation:[{name:'Sample Hotel Namba',address:'Namba, Osaka',checkInDate:s,officialCheckIn:'15:00',plannedCheckIn:'10:45',checkOutDate:d(2),officialCheckOut:'11:00',plannedCheckOut:'10:30',bookingRef:'SAMPLE1',contact:{name:'Front desk',phone:'+81 6 5550 0100'}}],
  days:[{date:s,title:'Landing and Dotonbori',events:[g('08:35',70,'Immigration and bags','Transport','Kansai International Airport'),g('09:45',50,'Train to Namba','Transport','Namba Station, Osaka','Buy an IC card at the station first.'),g('10:45',20,'Drop bags at the hotel','Stay','Namba, Osaka'),g('11:15',75,'Lunch at Kuromon Market','Food','Kuromon Ichiba Market, Osaka','Share plates so there is room for more.',{alternatives:[{title:'Ramen near Namba',durationMin:60,place:'Namba, Osaka',description:'Good if it rains.'}]}),g('18:30',90,'Dinner together','Food','Dotonbori, Osaka','Raj joins from the airport.',{fixedTime:true,contact:{name:'Restaurant bookings',phone:'+81 6 5550 0123'},ticketUrl:'https://example.com/booking'})]},
  {date:d(1),title:'Castle and skyline',events:[g('09:00',120,'Osaka Castle','Sightseeing','Osaka Castle, Osaka','Walk the moat, then the main tower.',{websiteUrl:'https://www.osakacastle.net/'}),g('11:25',25,'Train to Umeda','Transport','Osaka Station'),g('12:00',60,'Lunch','Food','Umeda, Osaka'),g('16:45',75,'Sunset from Umeda Sky Building','Sightseeing','Umeda Sky Building, Osaka','',{alternatives:[{title:'Shopping in Shinsaibashi',durationMin:90,place:'Shinsaibashi-suji, Osaka',who:['Mei']}]})]},
  {date:d(2),title:'Last bites',events:[g('09:30',60,'Breakfast','Food','Shinsekai, Osaka'),g('10:45',90,'Souvenirs','Shopping','Namba, Osaka')]}],
  expenses:[{title:'Hotel, 2 nights',amount:42000,currency:'JPY',rateToHome:.03,date:s,category:'Stay',paidBy:'Me',split:{Me:1,Mei:1,Raj:1}},{title:'Kuromon lunch',amount:5400,currency:'JPY',rateToHome:.03,date:s,category:'Food',paidBy:'Mei',split:{Me:1,Mei:1}}]}));load('new')}

// ---------- actions ----------
const A={
  nav(v){U.v=v;if(v!=='files')CHECK=null;render();scrollTo(0,0)},day(d){U.day=d;render()},undo,retry(){if(failed||dirty.size){failed=false;flush()}},
  trips(){if(!T())return;F={ty:'trips'};$('dt').textContent='Your trips';$('body').innerHTML=all('trip').sort((a,b)=>b.start.localeCompare(a.start)).map(t=>`<div class="li"><button class="g" data-a="pick:${t.id}"><b>${esc(t.name)}</b><br><span class="m">${fd(t.start)} to ${fd(t.end)}${t.id===U.trip?'. Open now':''}</span></button><button data-a="trip:${t.id}">Edit</button></div>`).join('');$('foot').innerHTML='<span></span><button class="p" data-a="trip:">New trip</button>';$('dlg').showModal()},
  pick(i){close();U.trip=i;U.day='';U.who='';render()},
  trip(i){const s=today();open('trip',i,i?{...copy(S[i]),shift:true}:{id:uid(),k:'trip',name:'',dest:'',start:s,end:addD(s,2),cur:T()?.cur||'MYR',rates:{},dayT:{}})},
  event(i){const l=evs(U.day),z=l[l.length-1];open('event',i,i?{...copy(S[i]),alts:arr(copy(S[i]).alts),time:hm(S[i].start)}:{id:uid(),k:'event',t:U.trip,date:U.day,n:0,time:hm(z?Math.min(1439,z.start+z.dur):540),dur:60,title:'',cat:'Sightseeing',place:'',map:'',web:'',desc:'',tix:'',timg:[],cn:'',cp:'',ce:'',fixed:false,who:[],alts:[]})},
  flight(i){open('flight',i,i?copy(S[i]):{id:uid(),k:'flight',t:U.trip,...blankF(),alts:[]})},
  stay(i){const l=stays(),z=l[l.length-1],a=z?z.qd:T().start,b=z?.qd<T().end||!z?T().end:addD(a,1);open('stay',i,i?copy(S[i]):{id:uid(),k:'stay',t:U.trip,name:'',place:'',map:'',web:'',pd:a,pt:'',oi:'',qd:b,qt:'',oo:'',ref:'',note:'',tix:'',timg:[],cn:'',cp:'',ce:'',who:[]})},
  exp(i){open('exp',i,i?copy(S[i]):newExp())},buddy(i){open('buddy',i,i?copy(S[i]):{id:uid(),k:'buddy',t:U.trip,name:'',n:Math.max(-1,...buds().map(b=>b.n))+1})},
  dayname(){open('dayname','',{date:U.day,title:T().dayT?.[U.day]||''})},
  close,vclose(){$('view').close()},save,del(b){del(b)},
  adj(i,f,d){adjust(i,f,+d)},
  swap(i,j){mut(()=>{const e=S[i],a=e.alts[j],K=['title','dur','place','map','web','desc','who','tix','timg','cn','cp','ce'],o={};K.forEach(k=>{o[k]=e[k];e[k]=a[k]??(/who|timg/.test(k)?[]:'')});e.dur=+a.dur||o.dur;e.alts[j]=o},'Swapped')},
  fswap(i,j){mut(()=>{const e=S[i],a=e.alts[j],o={};Object.keys(blankF()).forEach(k=>{o[k]=e[k]??(k==='timg'?[]:'');e[k]=a[k]??(k==='timg'?[]:'')});e.alts[j]=o},'Swapped')},
  altadd(){const D=F.D;D.alts.push(F.ty==='event'?{title:'',dur:D.dur,place:'',map:'',web:'',desc:'',tix:'',timg:[],cn:'',cp:'',ce:'',who:[]}:{...blankF(),from:D.from,to:D.to,dd:D.dd,ad:D.ad});draw();$(`f-alts.${D.alts.length-1}.${F.ty==='event'?'title':'air'}`).focus()},
  cal(a,b){if(F.cal){calUndo();F.cal=null}else F.cal={a,b,m:(isD(get(a))?get(a):today()).slice(0,7)};drawCal('f-'+a)},
  calm(n){F.cal.m=monthOf(F.cal.m,+n);drawCal()},
  cald(d){const c=F.cal,A=get(c.a);if(c.old&&d>=A){set(c.b,d);c.old=null;F.cal=null;return drawCal('f-'+c.a)}c.old??=[A,get(c.b)];set(c.a,d);set(c.b,'');drawCal('c-'+d)},
  async reload(){if(F)return toast('Save or close this form first.',false,'reload','Update now');await flush();location.reload()},
  async update(){if(fresh)return location.reload();toast('Checking…');if(!await checkUpdate())return toast('Could not check. Make sure you are online.');if(!reg.installing&&!reg.waiting&&!fresh)toast('You have the latest version.')},
  altdel(j){F.D.alts.splice(j,1);draw()},
  fwho(p,i){const w=get(p);set(p,!i?[]:w.includes(i)?w.filter(x=>x!==i):[...w,i]);draw()},
  sh(i,d){F.D.shares[i]=Math.max(0,(F.D.shares[i]||0)+ +d);const a=document.activeElement?.id;$('sh').innerHTML=shF();if(a)$(a)?.focus()},
  dup(){const D={...F.D,id:uid(),title:F.D.title+' (copy)'};open('event','',D);toast('This is a copy. Save to add it.')},
  evexp(){const e=F.D;open('exp','',{...newExp(),title:e.title,date:e.date,cat:ECATS.includes(e.cat)?e.cat:/Sight|Activity/.test(e.cat)?'Tickets':'Other'})},
  cam(p,w){PH=[p,w];$('cam').click()},pic(p,w){PH=[p,w];$('pic').click()},snap(){PH=['rcpt','receipt'];open('exp','',newExp());$('cam').click()},rdel(p,w,j){get(p).splice(j,1);$('ph-'+p).innerHTML=phF(p,w)},
  photo(b){$('vimg').src=src(b.dataset.r);$('view').showModal()},
  paid(a,b,v){mut(()=>{const i=uid();S[i]={id:i,k:'exp',t:U.trip,title:`${bn(a)} paid ${bn(b)}`,amt:v/unit(),cur:home(),rate:1,date:today(),cat:SETTLE,by:a,shares:{[b]:1},note:'',rcpt:[]}},'Marked as paid')},
  sample,check(){CHECK=parse(U.paste);$('chk').innerHTML=chk()},file(){$('jf').click()},load,
  prompt(){if(!U.wish.trim()){toast('Say what you want planned first.');return $('wish').focus()}copyT(prompt(),'Prompt copied. Paste it into ChatGPT or any AI.')},
  json(){const j=toJSON(),p={};Object.values(S).filter(x=>x.t===U.trip).flatMap(imgs).forEach(i=>{if(PHO[i])p[i]=PHO[i]});give(fname('json'),JSON.stringify({...j,photos:p},null,2))},copyjson(){copyT(JSON.stringify(toJSON(),null,2),'JSON copied')},
  out,pdf(b){run(b,pdf)},xls(b){run(b,xls)}
};
async function run(b,f){const t=b.textContent;b.disabled=true;b.textContent='Preparing…';try{await f()}catch(e){console.error(e);toast('Could not make the file. Check your connection and try again.')}b.disabled=false;b.textContent=t}
document.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(!b)return;const[a,...r]=b.dataset.a.split(':');A[a](...(['del','photo','pdf','xls'].includes(a)?[b]:r))});
document.addEventListener('keydown',e=>{if(e.target.classList?.contains('h')&&/^Arrow(Up|Down)$/.test(e.key)){e.preventDefault();moveKey(e.target.id.slice(2),e.key==='ArrowUp'?-1:1)}});
document.addEventListener('keydown',e=>{const n={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[e.key],i=e.target.id;if(!n||!F?.cal||!/^c-\d/.test(i))return;e.preventDefault();const d=addD(i.slice(2),n);F.cal.m=d.slice(0,7);drawCal('c-'+d)});
document.addEventListener('error',e=>{const b=e.target.closest?.('.th');if(b)b.textContent='No photo'},true);
$('main').addEventListener('input',e=>{const i=e.target.id;if(i==='wish'||i==='paste'){U[i]=e.target.value;keepUI()}});
$('main').addEventListener('change',e=>{const t=e.target;if(t.id==='step'){U.step=+t.value;render()}if(t.id==='ripple')U.ripple=t.checked;if(t.id==='who'){U.who=t.value;render()}if(t.id==='incl')U.noctx=!t.checked;if(t.id==='inclx')U.noexp=!t.checked;keepUI()});
$('jf').addEventListener('change',async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;const t=await f.text();CHECK=parse(t);$('chk').innerHTML=chk();$('chk').scrollIntoView({block:'nearest'})});

// ---------- start ----------
const hot=window.claude?.hot;hot?.snapshot?.(()=>({U,F:F&&FORMS[F.ty]?F:null}));
async function start(d){
  if(d?.U)Object.assign(U,d.U);render();
  const back=()=>{if(d?.F&&T()&&!F){open(d.F.ty,d.F.id,d.F.D);d.F=null}};
  if(!window.claude?.use){await goLocal();return back()}
  claude.use('downloads').then(x=>dl=x);claude.use('assets').then(x=>assets=x);
  const w=setTimeout(()=>{if(!ready)toast('Still reaching your saved trips. Check your connection.')},10000);
  db=await claude.use('db');if(!db){clearTimeout(w);goLocal();return back()}
  mode='db';status();
  db.collection('items').onSnapshot(s=>{remote(s);if(ready)clearTimeout(w);back()},e=>{clearTimeout(w);failed=e.code;ready=ready||!!all('trip').length;status();$('main').insertAdjacentHTML('afterbegin','<p class="err">The connection to your saved trips was lost. Reload the page before making changes.</p>')});
}
// Installed website: fetch new versions whenever the app opens or comes back, then switch to them.
let reg=null,fresh=false;
const website='serviceWorker'in navigator&&!!document.querySelector('link[rel=manifest]');
const editing=()=>!!F||dirty.size>0||busy.size>0||/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName||'');
function switchOver(){if(!fresh)return;if(editing())toast('A new version is ready.',false,'reload','Update now');else location.reload()}
async function checkUpdate(){if(!reg||!navigator.onLine)return false;try{await reg.update();return true}catch{return false}}
if(website){
  const had=!!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(had&&!fresh){fresh=true;switchOver()}});
  addEventListener('load',()=>navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).then(x=>{reg=x}).catch(()=>{}));
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)fresh?switchOver():checkUpdate()});
}
hot?.ready?hot.ready(start):start(hot?.data??{});
}
