
// Save a whole stop/station independently of a line or platform schedule.
const TIX_PLACE_KEY='tixbus-favorite-places-v1';
function placeFavorites(){try{const v=JSON.parse(localStorage.getItem(TIX_PLACE_KEY)||'[]');return Array.isArray(v)?v.filter(x=>x&&typeof x.key==='string'&&typeof x.name==='string'&&['searchStation','see','amepNearMap'].includes(x.action)&&typeof x.value==='string'):[]}catch{return []}}
function urbanFavoritePlace(s,g=null){
 const identity=g?.key?g:stationSearchIdentity([s.id,s.name,s.lat,s.lng,'','',s.type]);
 if(identity?.key&&!identity.key.startsWith('stop|')){
  const station=stationSearchIndex().byKey.get(identity.key);if(station)return {key:'urbs:'+station.key,name:station.label,kind:station.type==='terminal'?'Terminal · URBS':'Estação-tubo · URBS',action:'searchStation',value:station.key};
 }
 return {key:'urbs:stop|'+String(s.id),name:displayStopName(s.name),kind:'Ponto · URBS',action:'see',value:String(s.id)};
}
function stationFavoritePlace(g){return {key:'urbs:'+g.key,name:g.label,kind:g.type==='terminal'?'Terminal · URBS':'Estação-tubo · URBS',action:'searchStation',value:g.key}}
function metroFavoritePlace(s,ref){
 if(!ref||!ref.every(Boolean))return null;
 const station=/^(terminal|esta[çc][ãa]o|tubo)\b/i.test(s.n),id=station?lineSearchNorm(s.n):[lineSearchNorm(s.n),Number(s.lat).toFixed(5),Number(s.lng).toFixed(5)].join('|');
 return {key:'amep:'+id,name:displayStopName(s.n),kind:station?'Estação ou terminal · AMEP':'Ponto · AMEP',action:'amepNearMap',value:ref.join('|')};
}
function placeFavoriteButton(p){if(!p)return '';const on=placeFavorites().some(x=>x.key===p.key),label=on?'Remover parada dos favoritos':'Favoritar parada';return '<button type="button" class="star tix-place-star'+(on?' on':'')+'" data-a="tixPlaceFavorite" data-v="'+esc(JSON.stringify(p))+'" aria-label="'+label+'" title="'+label+'" aria-pressed="'+on+'">'+uiIcon(on?'filledStar':'star')+'</button>'}
function syncPlaceFavorites(){
 const keys=new Set(placeFavorites().map(x=>x.key));for(const b of document.querySelectorAll('button[data-a="tixPlaceFavorite"]')){try{const on=keys.has(JSON.parse(b.dataset.v).key),label=on?'Remover parada dos favoritos':'Favoritar parada';b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on));b.setAttribute('aria-label',label);b.title=label;b.innerHTML=uiIcon(on?'filledStar':'star')}catch{}}
}
(()=>{
 const valid=p=>p&&typeof p.key==='string'&&p.key.length<=350&&typeof p.name==='string'&&p.name.length<=350&&typeof p.value==='string'&&p.value.length<=350&&['searchStation','see','amepNearMap'].includes(p.action);
 act.tixPlaceFavorite=(raw)=>{try{const p=JSON.parse(raw);if(!valid(p))return;const old=placeFavorites(),on=old.some(x=>x.key===p.key),next=on?old.filter(x=>x.key!==p.key):[...old,p];localStorage.setItem(TIX_PLACE_KEY,JSON.stringify(next));syncPlaceFavorites();renderFav();toast(on?'Parada removida dos favoritos':'Parada adicionada aos favoritos')}catch{toast('Não foi possível salvar a parada')}};
 act.tixOpenFavoritePlace=(key)=>{const p=placeFavorites().find(x=>x.key===key);if(!p)return;act[p.action]?.(p.value)};
 const base=renderFav;renderFav=function(...args){const r=base.apply(this,args),box=$('favBox'),saved=placeFavorites();if(!box||!saved.length)return r;
  const title=[...box.children].find(x=>x.matches('h2')&&x.textContent.trim()==='Pontos fixados');
  if(!title)return r;if(title.nextElementSibling?.matches('p.m'))title.nextElementSibling.remove();
  const holder=document.createElement('div');holder.className='tix-saved-places';
  holder.innerHTML=saved.sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')).map(p=>'<div class="fb-pin-card"><button type="button" class="fb-pin-open" data-a="tixOpenFavoritePlace" data-v="'+esc(p.key)+'"><span class="code tix-stop-favorite-icon">'+uiIcon('pin')+'</span><span><b>'+esc(p.name)+'</b><small>'+esc(p.kind||'Parada')+'</small></span></button>'+placeFavoriteButton(p)+'</div>').join('');
  title.after(holder);return r};
 const style=document.createElement('style');style.textContent='.tix-place-result-wrap{display:flex;align-items:center;gap:3px}.tix-place-result-wrap .fb-station-result{flex:1;min-width:0}.tix-place-star{flex:0 0 40px;width:40px;height:40px;margin-left:auto}.tix-place-star.on{color:#f5ad3b}.tix-stop-favorite-icon{background:var(--card,#202020);color:var(--accent,#65cfa1)}.tix-saved-places .fb-pin-card{margin-bottom:8px}';document.head.append(style);
})();

// Daily system-wide popularity: completed seven days in Curitiba time.
(()=>{
 'use strict';
 const rankKey='tixbus-popularity-v1',tokenKey='tixbus-daily-consult-v1',url=cloudURL+'/functions/v1/tixbus-popularity';
 const localDay=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
 const read=k=>{try{return JSON.parse(localStorage.getItem(k)||'null')}catch{return null}};
 const save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
 let ranking=read(rankKey),scores=new Map(),pending=new Set(),loading=false;
 function apply(rows){scores=new Map((Array.isArray(rows)?rows:[]).filter(r=>typeof r.line_code==='string'&&Number(r.consultations)>0).map(r=>[r.line_code,Number(r.consultations)]))}
 if(ranking?.day===localDay())apply(ranking.rows);
 window.TixBusLinePopularityCompare=(a,b)=>(scores.get(b.COD)||0)-(scores.get(a.COD)||0)||lineAlpha(a,b);
 async function refreshRank(){
  if(loading||ranking?.day===localDay()&&Date.now()-ranking.at<900000)return;
  loading=true;try{
   const r=await fetch(url,{headers:{apikey:cloudKey},signal:AbortSignal.timeout(6000)});if(!r.ok)return;
   const d=await r.json();if(!Array.isArray(d.rows))return;
   const before=JSON.stringify([...scores]);apply(d.rows);ranking={day:localDay(),at:Date.now(),rows:d.rows};save(rankKey,ranking);
   if(before!==JSON.stringify([...scores])&&Array.isArray(lines)&&$('vLines')?.classList.contains('on')&&!$('q').value.trim()&&!$('stationQ').value.trim())renderList();
  }catch{}finally{loading=false}
 }
 function record(code){
  const c=String(code||'').toUpperCase();if(!/^(AMEP-)?[A-Z0-9]{3}$/.test(c)||!byCod[c])return;
  if(navigator.doNotTrack==='1'||navigator.globalPrivacyControl===true)return;
  let t=read(tokenKey);const day=localDay();
  if(!t||t.day!==day||!t.token||!Array.isArray(t.sent)){if(!crypto.randomUUID)return;t={day,token:crypto.randomUUID(),sent:[]};save(tokenKey,t)}
  if(t.sent.includes(c)||pending.has(c)||t.sent.length>=40)return;
  pending.add(c);fetch(url,{method:'POST',headers:{apikey:cloudKey,'Content-Type':'application/json'},body:JSON.stringify({code:c,token:t.token}),keepalive:true,signal:AbortSignal.timeout(8000)}).then(r=>{
   if(!r.ok)return;const current=read(tokenKey);if(current?.day===day&&current.token===t.token&&!current.sent.includes(c)){current.sent.push(c);save(tokenKey,current)}
  }).catch(()=>{}).finally(()=>pending.delete(c));
 }
 const originalOpen=openLine;
 openLine=function(c,...args){const valid=byCod[c];const result=originalOpen.call(this,c,...args);if(valid)record(valid.COD);return result};
 refreshRank();setInterval(refreshRank,900000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshRank()});
})();

// GPS calculations stay on the device. The passenger can always confirm manually.
const TixTripEngine=(()=>{
 const clamp=(x,min,max)=>Math.min(max,Math.max(min,x));
 function make(g,shape){
  const stops=g.p.v.slice(g.b,g.a+1).map(s=>[Number(s[2]),Number(s[3])]);
  const build=pts=>{
   const cum=[0];for(let i=1;i<pts.length;i++)cum.push(cum[i-1]+dist(pts[i-1],pts[i]));
   const total=cum.at(-1),marks=[0];let last=0;
   for(let j=1;j<stops.length-1;j++){
    const approx=dist(stops[j-1],stops[j]),limit=last+Math.max(600,approx*5+250);let best=null;
    for(let i=1;i<pts.length;i++){if(cum[i]<last-5||cum[i-1]>limit)continue;const x=routeProject(stops[j],pts[i-1],pts[i]),m=cum[i-1]+x.t*(cum[i]-cum[i-1]);if(m<last-5||m>limit)continue;const score=x.e+Math.max(0,m-last-approx*1.5)*.08;if(!best||score<best.score)best={m,e:x.e,score}}
    if(!best||best.e>100)return null;last=Math.max(last,best.m);marks.push(last);
   }
   marks.push(total);return {pts,cum,marks,total,stops};
  };
  return (shape?.length>1?build(shape):null)||build(stops)||{pts:stops,cum:[],marks:[],total:0,stops};
 }
 function projection(trace,a,lo,hi){
  let best=null;for(let i=1;i<trace.pts.length;i++){const x=routeProject(a,trace.pts[i-1],trace.pts[i]),m=trace.cum[i-1]+x.t*(trace.cum[i]-trace.cum[i-1]);if(m<lo||m>hi)continue;if(!best||x.e<best.e)best={m,e:x.e}}return best;
 }
 function state(trace){return {trace,progress:0,passed:0,seenBoard:false,moveCount:0,moveStart:null,slowStart:null,slowCount:0,confirm:0,candidate:0,last:null,lastAccepted:null,arrived:false}}
 function step(s,p,phase){
  const a=p.a,acc=p.acc,t=p.t;
  if(!Number.isFinite(acc)||acc>80||!Number.isFinite(t))return {message:'GPS impreciso · contagem pausada'};
  if(s.last&&t<=s.last.t)return {};
  const prev=s.last,delta=prev?(t-prev.t)/1000:0,rawSpeed=Number.isFinite(p.speed)&&p.speed>=0?p.speed:null;
  const speed=rawSpeed??(prev&&delta>=2&&delta<=25?Math.max(0,dist(prev.a,a)-Math.max(5,(prev.acc+acc)*.25))/delta:null);
  s.last={a,acc,t};const trace=s.trace,n=trace.marks.length-1,nearStart=dist(a,trace.stops[0]),nearEnd=dist(a,trace.stops.at(-1));
  if(n<1||trace.total<10)return {message:'Percurso sem geometria suficiente · confirme manualmente'};
  const corridor=clamp(acc+20,40,80),last=s.lastAccepted,dt=last?(t-last.t)/1000:0;
  if(phase==='board'){
   if(nearStart<=Math.max(105,acc+40))s.seenBoard=true;
   const x=projection(trace,a,0,Math.min(trace.total,Math.max(450,trace.marks[1]+170)));
   if(!s.seenBoard||!x||x.e>corridor||speed===null||speed<3.8||speed>38||delta>35){s.moveCount=0;s.moveStart=null;return {message:nearStart<=130?'Aguardando embarque · GPS ativo':'Siga até o ponto de embarque'}}
   if(s.moveStart===null){s.moveStart=x.m;s.moveCount=1;s.boardLast=x.m;return {message:'Verificando embarque…'}}
   if(x.m>=s.boardLast+8){s.moveCount++;s.boardLast=x.m}else if(x.m<s.boardLast-25){s.moveCount=0;s.moveStart=null;return {message:'Aguardando embarque · GPS ativo'}}
   if(s.moveCount>=2&&x.m-s.moveStart>=65&&x.m>=75){s.progress=x.m;s.lastAccepted={t,m:x.m};return {board:true,message:'Embarque identificado · acompanhando a linha'}}
   return {message:'Verificando embarque…'};
  }
  const hi=Math.min(trace.total,s.progress+Math.max(200,Math.min(90,Math.max(0,dt))*40+acc*2)),lo=Math.max(0,s.progress-Math.max(65,acc));
  const x=projection(trace,a,lo,hi);
  if(!x||x.e>corridor){s.confirm=0;s.slowCount=0;s.slowStart=null;return {message:s.arrived?'Desça na parada planejada · confirme o desembarque':'Fora do trajeto previsto · contagem pausada'}}
  if(last&&dt>0&&x.m-last.m>Math.max(120,dt*42+acc*2)){s.confirm=0;return {message:'Verificando posição · contagem pausada'}}
  s.progress=Math.max(s.progress,x.m);s.lastAccepted={t,m:x.m};
  let next=s.passed;
  for(let j=s.passed+1;j<=n;j++){const hit=j===n?nearEnd<=Math.max(48,acc)&&x.m>=trace.total-Math.max(45,acc):x.m>=trace.marks[j]+Math.max(10,acc*.35);if(hit)next=j;else break}
  if(next>s.passed){if(s.candidate===next)s.confirm++;else{s.candidate=next;s.confirm=1}if(s.confirm>=2){s.passed=next;s.confirm=0}}else{s.confirm=0;s.candidate=s.passed}
  if(s.passed===n)s.arrived=true;
  if(s.arrived){
   if(nearEnd<=Math.max(75,acc+25)&&speed!==null&&speed<=2.4){if(s.slowStart===null)s.slowStart=t;s.slowCount++;if(s.slowCount>=2&&t-s.slowStart>=6000)return {arrived:true,transfer:true,message:'Desembarque próximo identificado'}}
   else{s.slowStart=null;s.slowCount=0}
   return {arrived:true,message:'Desça nesta parada · confirme o desembarque'};
  }
  return {message:''};
 }
 return {make,state,step};
})();
let tixTripNoticeReg=null,tixTripNoticeText='',tixTripNoticeEpoch=0,tixTripNoticeQueue=Promise.resolve();
function tixTripLeg(){if(!nav||nav.phase==='walk')return null;const g=nav.r.legs[nav.i];if(!nav.tracker||nav.trackerIndex!==nav.i){nav.tracker=TixTripEngine.state(TixTripEngine.make(g,shapeLeg(g)));nav.trackerIndex=nav.i}return nav.tracker}
function tixTripRemaining(){const s=tixTripLeg();return s?Math.max(0,s.trace.marks.length-1-s.passed):null}
function tixTripCountdown(){const n=tixTripRemaining();return n==null?'Aguardando GPS':n===0?'Desça nesta parada':n===1?'Desça na próxima parada':'Desça daqui a '+n+' paradas'}
function tixTripUpdate(p,a){
 if(!nav)return;const s=tixTripLeg();
 if(!s){nav.message=p.coords.accuracy>80?'GPS impreciso · confira a direção':'Siga a pé até seu destino';return}
 const r=TixTripEngine.step(s,{a,acc:p.coords.accuracy,t:p.timestamp||Date.now(),speed:p.coords.speed},nav.phase);
 if(nav.phase==='ride'&&s.arrived&&nav.i+1===nav.r.legs.length&&s.exitReady&&p.coords.accuracy<=45){
  const speed=p.coords.speed,dd=dist(a,s.trace.stops.at(-1)),toward=dist(a,nav.dest)<dist(s.trace.stops.at(-1),nav.dest)-12;
  if(Number.isFinite(speed)&&speed>=.5&&speed<=2.3&&dd>=28&&dd<=180&&toward){s.walkEvidence=(s.walkEvidence||0)+1;if(s.walkEvidence>=2){nav.phase='walk';nav.warn=false;nav.message='Desembarque identificado · siga a pé até seu destino';return}}else s.walkEvidence=0;
 }
 if(r.board){nav.phase='ride';nav.warn=false;nav.message='Embarque identificado · '+tixTripCountdown();return}
 if(nav.phase==='ride'&&r.transfer&&nav.i+1<nav.r.legs.length){
  nav.i++;nav.phase='board';nav.tracker=null;nav.warn=false;const next=tixTripLeg(),g=nav.r.legs[nav.i];
  if(next&&dist(a,[g.board[2],g.board[3]])<=140)next.seenBoard=true;
  nav.message='Integração · caminhe até o próximo embarque';return;
 }
 if(nav.phase==='ride'&&r.transfer&&nav.i+1===nav.r.legs.length){
  // A slow vehicle alone does not establish that the passenger has alighted.
  s.exitReady=true;nav.message='Desça nesta parada · acompanhamento da caminhada disponível após desembarcar';nav.warn=true;return;
 }
 nav.warn=nav.phase==='ride'&&tixTripRemaining()<=1;
 nav.message=r.message|| (nav.phase==='ride'?tixTripCountdown():'Aguardando GPS');
}
function tixTripNoticeLabel(){if(!nav)return '';const g=nav.r.legs[nav.i];return nav.phase==='walk'?'Siga a pé até seu destino':nav.phase==='board'?'Embarque na linha '+routeCode(g.p)+' · '+displayStopName(g.board[1]):'Linha '+routeCode(g.p)+' · '+tixTripCountdown()+' · '+displayStopName(g.alight[1])}
function tixTripNotify(){
 if(!nav||!('Notification' in window)||Notification.permission!=='granted')return;
 const body=tixTripNoticeLabel();if(body===tixTripNoticeText)return;
 tixTripNoticeText=body;const epoch=tixTripNoticeEpoch;
 tixTripNoticeQueue=tixTripNoticeQueue.catch(()=>{}).then(async()=>{
  if(!nav||epoch!==tixTripNoticeEpoch)return;
  const reg=tixTripNoticeReg||await registerNoticeWorker();if(!reg||!nav||epoch!==tixTripNoticeEpoch){tixTripNoticeText='';return}
  tixTripNoticeReg=reg;try{await reg.showNotification('TixBus · Acompanhamento da viagem',{body,tag:'tixbus-trip-progress',renotify:false,silent:true,requireInteraction:true,icon:'./icon-192.png',badge:'./favicon-32.png',data:{type:'TIXBUS_TRIP_PROGRESS'}})}catch{tixTripNoticeText=''}
 });
}
function tixTripClose(){tixTripNoticeEpoch++;tixTripNoticeText='';const reg=tixTripNoticeReg;if(reg)tixTripNoticeQueue=tixTripNoticeQueue.catch(()=>{}).then(async()=>{for(const n of await reg.getNotifications({tag:'tixbus-trip-progress'}))n.close()}).catch(()=>{})}
function tixTripNotificationButton(){return 'Notification' in window&&window.isSecureContext&&Notification.permission==='default'?'<button type="button" class="chip" data-a="tixTripEnableNotice">Ativar notificação de acompanhamento</button>':''}
act.tixTripEnableNotice=async()=>{try{if(await Notification.requestPermission()==='granted'){tixTripNotify();navPanel()}else toast('Acompanhamento disponível no app')}catch{toast('Notificações indisponíveis neste navegador')}};
