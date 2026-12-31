/* Passenger-facing simplification. This module keeps the existing timetable,
   itinerary engine and GPS alert validation as the sources of truth. */
(()=>{
 'use strict';
 const qs=(s,el=document)=>el.querySelector(s);
 const qsa=(s,el=document)=>Array.from(el.querySelectorAll(s));
 const get=id=>document.getElementById(id);
 const text=(el,value)=>{if(el&&el.textContent!==value)el.textContent=value};
 const PREF='tixbus-device-alerts', ASKED='tixbus-alert-welcome-v1';
 const stored=k=>{try{return localStorage.getItem(k)}catch{return null}};
 const save=(k,v)=>{try{localStorage.setItem(k,v)}catch{}};
 const supported=()=>window.isSecureContext&&'Notification' in window;
 const PUSH_ON='tixbus-push-enabled-v1',PUSH_TOKEN='tixbus-push-token-v1',PUSH_ASKED='tixbus-push-welcome-v1';
 const pushSupported=()=>supported()&&'serviceWorker' in navigator&&'PushManager' in window;
 let pushReg=null,pushKey=null,pushSub=null,pushWarm=null,lastRemote=stored('tixbus-remote-watch')||'',lastRemoteAt=0,remoteBusy=false,remoteDirty=false;
 const pushUrl=()=>cloudURL+'/functions/v1/tixbus-push';
 function pushToken(){let t=stored(PUSH_TOKEN);if(!t){t=Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');save(PUSH_TOKEN,t)}return t}
 function b64(s){return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0))}
 async function pushRequest(x){const r=await fetch(pushUrl(),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...x,token:pushToken()}),signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('push');return r.json()}
 function warmPush(){
  if(!pushSupported())return Promise.resolve(false);
  if(pushWarm)return pushWarm;
  pushWarm=(async()=>{
   try{
    const [r,reg]=await Promise.all([fetch(pushUrl(),{cache:'no-store',signal:AbortSignal.timeout(10000)}),navigator.serviceWorker.register('./bus-alert-sw.js',{scope:'./'})]);
    if(!r.ok)throw Error('config');
    const data=await r.json();pushKey=b64(data.publicKey);
    pushReg=reg.active?reg:await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('worker')),10000))]);
    pushSub=await pushReg.pushManager.getSubscription();
    if(pushSub&&stored(PUSH_ON)==='1'&&Notification.permission==='granted'){save(PREF,'0');document.documentElement.dataset.tixPush='on'}
    return true;
   }catch{pushWarm=null;return false}
  })();return pushWarm;
 }
 async function enablePush(){
  if(!pushSupported())return false;
  try{
   if(!pushReg||!pushKey){if(!await warmPush())return false}
   // Subscription is requested from a direct user gesture. Existing permissions
   // are reused without another prompt.
   pushSub=pushSub||await pushReg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:pushKey});
   save(PUSH_ON,'1');save(PREF,'0');document.documentElement.dataset.tixPush='on';syncRemote();return true;
  }catch{return false}
 }
 const setPermission=async()=>{
  if(!supported())return false;
  if(pushSupported()&&await enablePush())return true;
  try{
   const status=Notification.permission==='granted'?'granted':await Notification.requestPermission();
   if(status==='granted'){save(PREF,'1');return true}
  }catch{}
  return false;
 };
 function welcome(){
  if(!supported())return;
  const upgrade=pushSupported()&&stored(PUSH_ON)!=='1'&&!stored(PUSH_ASKED);
  if(Notification.permission==='granted'&&!upgrade){if(stored(PREF)===null&&stored(PUSH_ON)!=='1')save(PREF,'1');return}
  if(Notification.permission==='denied'||(!upgrade&&stored(ASKED)))return;
  const d=document.createElement('dialog');d.id='tixWelcomeAlerts';d.setAttribute('aria-labelledby','tixWelcomeTitle');
  d.innerHTML='<h2 id="tixWelcomeTitle">Avisos de chegada</h2><p>Receba avisos da linha consultada quando estiver perto da parada, inclusive em segundo plano nos dispositivos compatíveis. O acompanhamento da última parada dura até 30 minutos.</p><button type="button" class="act" id="tixWelcomeEnable">Permitir avisos</button><button type="button" class="chip" id="tixWelcomeLater">Agora não</button>';
  document.body.append(d);
  const close=()=>{save(ASKED,'1');if(upgrade)save(PUSH_ASKED,'1');d.close();d.remove()};
  const allow=get('tixWelcomeEnable');
  if(upgrade){allow.disabled=true;warmPush().finally(()=>{allow.disabled=false})}
  allow.onclick=()=>{const pending=setPermission();close();pending.then(ok=>{if(!ok&&typeof toast==='function')toast('Avisos do aparelho não autorizados.')})};
  get('tixWelcomeLater').onclick=close;
  d.addEventListener('cancel',e=>{e.preventDefault();close()});d.showModal();
 }
 function routeProjection(p,shape){
  let best=null,along=0;const k=111320*Math.cos(p[0]*Math.PI/180);
  for(let i=1;i<shape.length;i++){const a=shape[i-1],b=shape[i],x=(b[1]-a[1])*k,y=(b[0]-a[0])*110540,px=(p[1]-a[1])*k,py=(p[0]-a[0])*110540,len=Math.hypot(x,y);if(!len)continue;const t=Math.max(0,Math.min(1,(x*px+y*py)/(len*len))),off=Math.hypot(px-t*x,py-t*y);if(!best||off<best.off)best={off,pos:along+t*len};along+=len}
  return best;
 }
 // One automatic boarding consultation is anchored to its original platform.
 let journey=null;
 function currentJourney(){
  if(!cur?.l)return null;
  if(journey?.context!==cur)journey={context:cur,session:Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join(''),anchor:null,ended:false,vehicle:null,eta:0,ts:0};
  return journey;
 }
 function endJourney(j){
  if(!j||j.ended)return;
  j.ended=true;remoteDirty=true;
  window.TixBusHideLocalAlert?.();syncRemote();
 }
 function anchorJourney(code,stopId,xy,dir){
  const j=currentJourney();if(!j||j.ended)return null;
  if(!j.anchor)j.anchor={code,stopId:String(stopId),xy,dir};
  return j.anchor.code===code&&j.anchor.stopId===String(stopId)&&j.anchor.dir===dir?j:null;
 }
 function passengerMoved(j,xy,accuracy,ts,speed){
  if(!j?.anchor||j.ended||!Number.isFinite(accuracy)||accuracy>80||!Number.isFinite(ts)||Date.now()-ts>30000)return false;
  const d=dist(xy,j.anchor.xy),old=j.fix;
  if(old&&ts<=old.ts)return false;
  j.fix={xy,ts,d,accuracy};
  const moving=old&&ts-old.ts>=3000&&ts-old.ts<=120000&&d-old.d>Math.max(30,accuracy,old.accuracy)&&dist(old.xy,xy)/(ts-old.ts)*1000>=4;
  return d>350+accuracy||d>150+accuracy&&moving&&(!Number.isFinite(speed)||speed>=3);
 }
 function observeJourneyPosition(xy,accuracy,ts,speed){
  const j=currentJourney();if(passengerMoved(j,xy,accuracy,ts,speed))endJourney(j);
 }
 window.TixBusAlertAllowed=(code,stopId,xy,dir)=>!!anchorJourney(code,stopId,xy,dir);
 window.TixBusAlertPosition=observeJourneyPosition;
 window.TixBusAlertRows=(rows,now)=>{
  const j=currentJourney();if(!j||j.ended)return [];
  if(!j.vehicle)return rows;
  if(now>=j.eta-45000){endJourney(j);return []}
  return rows.filter(r=>r.id===j.vehicle);
 };
 window.TixBusAlertLock=r=>{
  const j=currentJourney();if(!j||j.ended)return;
  if(!j.vehicle||j.vehicle===r.id&&r.ts>j.ts){j.vehicle=r.id;j.eta=r.eta;j.ts=r.ts}
 };
 let remoteGeometry=null;
 function remoteTarget(){
  if(!active()||cur.l.METRO||!cur.stop||cur.day!==todayDay(cur.l.COD)||!me||meAcc>80||Date.now()-meAt>180000)return null;
  const code=cur.l.COD,all=stops[code]||[],candidates=all.filter(s=>s[0]===cur.stop&&(!cur.dir||s[5]===cur.dir)&&Number.isFinite(s[2])&&Number.isFinite(s[3]));
  let choice='';try{choice=JSON.parse(cur.scheduleChoice||'null')?.[0]||''}catch{}
  const selected=choice?candidates.filter(s=>s[5]+'|'+s[7]===choice):candidates;
  if(!selected.length||new Set(selected.map(s=>s[5])).size!==1)return null;
  const byDistance=selected.map(s=>({s,d:dist(me,[s[2],s[3]])})).sort((a,b)=>a.d-b.d),near=byDistance[0];
  if(near.d>350||!near.s[5])return null;
  if(cur.auto&&!cur.dir&&!choice&&all.some(s=>s[0]!==near.s[0]&&s[5]!==near.s[5]&&dist(me,[s[2],s[3]])<=near.d+Math.max(10,Math.min(40,meAcc))&&dist([near.s[2],near.s[3]],[s[2],s[3]])>12))return null;
  const j=anchorJourney(code,near.s[0],[near.s[2],near.s[3]],near.s[5]);if(!j)return null;
  // Eligibility still depends on each fresh GPS fix. Only the static geometry
  // for the chosen platform/pattern is cached; expiration and alerts are unchanged.
  const geometryKey=JSON.stringify([code,cur.stop,near.s[5],choice,j.session]);
  const geometry=shapes[code];
  if(remoteGeometry?.key===geometryKey&&remoteGeometry.all===all&&remoteGeometry.geometry===geometry){
   return remoteGeometry.target;
  }
  const routes=[];
  for(const target of selected){
   const group=all.filter(s=>s[7]===target[7]&&s[5]===target[5]).sort((a,b)=>Number(a[4])-Number(b[4])),i=group.indexOf(target),other=group[i+1]||group[i-1];if(!other)continue;
   const stop=[target[2],target[3]],otherPoint=[other[2],other[3]];
   for(const shape of Object.values(shapes[code]||{})){
    if(shape.length<2||shape.length>3000)continue;
    const a=routeProjection(stop,shape),b=routeProjection(otherPoint,shape);
    if(a&&b&&a.off<=75&&b.off<=75&&Math.abs(a.pos-b.pos)>=25&&Math.abs(a.pos-b.pos)<=3500)routes.push({stop,other:otherPoint,order:group[i+1]?1:-1,shape});
   }
  }
  if(!routes.length||routes.length>8)return null;
  const target={key:[code,cur.stop,near.s[5],choice,j.session].join('|'),session:j.session,code,stopId:String(cur.stop),direction:near.s[5],lineName:cur.l.NOME,routes};
  remoteGeometry={key:geometryKey,all,geometry,target};
  return target;
 }
 async function syncRemote(){
  if(document.hidden||remoteBusy||!pushSupported()||stored(PUSH_ON)!=='1'||Notification.permission!=='granted')return;
  if(!pushSub){await warmPush();if(!pushSub)return}
  const t=remoteTarget(),now=Date.now();if(!t&&!lastRemote)return;
  // A transient GPS failure must not reset the backend's one-vehicle lock.
  if(!t&&active()&&journey?.anchor&&!journey.ended&&lastRemote.endsWith('|'+journey.session))return;
  if(t&&t.key===lastRemote&&now-lastRemoteAt<60000)return;
  remoteBusy=true;remoteDirty=false;
  try{
   if(!t){await pushRequest({action:'cancel'});lastRemote='';lastRemoteAt=0;save('tixbus-remote-watch','')}
   else {const r=await pushRequest({action:'watch',code:t.code,stopId:t.stopId,direction:t.direction,session:t.session,lineName:t.lineName,routes:t.routes,subscription:pushSub.toJSON()});if(r.ok){lastRemote=t.key;lastRemoteAt=now;save('tixbus-remote-watch',t.key)}}
  }catch{}finally{remoteBusy=false;if(remoteDirty)queueMicrotask(syncRemote)}
 }
 const css=`
 #tixWelcomeAlerts{width:min(360px,calc(100% - 32px));box-sizing:border-box;border:1px solid var(--bd);border-radius:18px;background:var(--card);color:var(--fg);padding:20px;box-shadow:0 18px 80px #0007}
 #tixWelcomeAlerts::backdrop{background:#0009}
 #tixWelcomeAlerts h2{font-size:19px;margin:0 0 8px}
 #tixWelcomeAlerts p{font-size:14px;line-height:1.5;margin:0 0 16px}
 #tixWelcomeAlerts button{width:100%;margin-top:8px}
 #sb>button[data-a="share"],#sb button[data-a="nearest"],#sb button[data-a="sstop"][data-v=""],#sb #liveInfo,#sb .tix-terminal-duplicate,#vRoute .ndpref{display:none!important}
 #sb>.fb-photo-btn,#sb>button[data-a="pin"],#sb>.chips>button[data-a="pin"],#sb>.chips>button[data-a="amepLocate"]{display:none!important}
 #sb #urbsArrivalMeta>.m{display:none!important}
 #sb #urbsArrivalMeta:not(:has(button:not([aria-pressed="true"]))){display:none!important}
 [data-tix-push="on"] #sb #fbDeviceBusAlert{display:none!important}
 [data-tix-push="on"] #sb #urbsArrivalMeta:not(:has(#fbAlertLocate)){display:none!important}
 #sb .tix-arrival-source{font-size:12px;color:var(--mut);margin-top:4px}
 .card>.i>.n,#sheet .sh>.i>.n,.arrival .i>.n{white-space:normal;overflow-wrap:anywhere;text-overflow:clip;line-height:1.2}
 #sb #fbDeviceBusAlert[aria-pressed="true"]{display:none!important}
 #rtStops{margin-top:12px}
 #rtStops>summary{cursor:default;list-style:none}
 #rtStops>summary::-webkit-details-marker{display:none}
 #rtStops #rtList .stp{cursor:pointer}
 #rtStops #rtList a[data-v^="amep-search:"]{display:none}
 `;
 const style=document.createElement('style');style.id='tix-passenger-ui';style.textContent=css;document.head.append(style);
 function cleanSheet(){
  const sb=get('sb');if(!sb)return;
  const share=qs('.sh button[data-a="share"]',get('sheet'));
  if(share&&!share.hasAttribute('aria-label'))share.setAttribute('aria-label','Compartilhar horários');
  if(share)share.title='Compartilhar horários';
  // Remove the extra photo and pin controls only from the timetable.
  // Photos in the itinerary and existing saved stops remain available.
  if(cur?.tab==='h'){
   for(const el of qsa(':scope > .chips',sb)){
    if(qsa('button',el).every(b=>['nearest','amepLocate','pin'].includes(b.dataset.a)))el.hidden=true;
   }
  }
  if(cur?.tab==='r'){
   for(const el of qsa(':scope > .tch',sb)){
    if(!el.classList.contains('tix-terminal-duplicate'))el.classList.add('tix-terminal-duplicate');
    const label=el.previousElementSibling;
    if(label?.textContent.trim().startsWith('Terminais deste percurso')&&!label.classList.contains('tix-terminal-duplicate'))label.classList.add('tix-terminal-duplicate');
   }
  }
  const meta=get('urbsArrivalMeta');
  if(meta){
   for(const el of qsa(':scope > .m',meta))el.hidden=true;
   const enabled=qsa('button',meta).some(button=>button.id!=='fbDeviceBusAlert'||button.getAttribute('aria-pressed')!=='true');
   meta.hidden=!enabled;
  }
  // Mark the prediction source in the arrival card itself, not above it.
  for(const card of qsa('.arrival',sb)){
   const header=qs('.up',card),time=qs('strong',card);
   if(!header||!time)continue;
   const gps=card.id==='urbsGpsPanel';
   const status=cur?.l?.METRO?'metro':cur?.day!==todayDay(cur?.l.COD)?'other-day':window.TixBusGpsArrivalStatus?.(cur?.l?.COD);
   const labels={departure:'Tabela URBS · saída programada',active:'Tabela URBS · GPS ativo, chegada não confirmada',waiting:'Tabela URBS · GPS ativo, aguardando movimento',loading:'Tabela URBS · consultando GPS','no-vehicle':'Tabela URBS · nenhum veículo localizado',unavailable:'Tabela URBS · GPS indisponível','other-day':'Tabela URBS · dia selecionado',metro:'Tabela AMEP · sem GPS de veículos'};
   const label=gps?'Com GPS · URBS':(labels[status]||'Tabela URBS');
   let source=qs('.tix-arrival-source',card);
   if(!source){source=document.createElement('div');source.className='tix-arrival-source';time.insertAdjacentElement('afterend',source)}
   text(source,label);
  }
  text(get('urbsScheduleSummary'),'Tabela de horários e feedback');
  for(const el of qsa('#amepSchedule p.m',sb)){
   if(el.textContent.startsWith('Previsão baseada no horário'))text(el,'Previsão pela tabela AMEP · sem GPS dos veículos.');
   else if(el.textContent.startsWith('Horários programados de saída.'))text(el,'Horários da tabela AMEP · sem GPS dos veículos.');
  }
  if(cur?.tab==='h'){
   for(const el of qsa('.m',sb)){
    if(/\d+ passagens estimadas/.test(el.textContent)&&(qs('button[data-a="sstop"][data-v=""]',el)||/^\d+ passagens estimadas$/.test(el.textContent.trim()))){
     el.hidden=true;
    }else if(el.textContent.startsWith('Estimativa calculada pelo TIXBUS'))text(el,'Estimativa pela tabela URBS; sujeita ao trânsito.');
   }
  }
 }
 // The route editor already routes exact coordinates to nearby boarding stops.
 // Extend the search catalogue to AMEP as well as the unified route planner.
 let metroCache=null,metroLines=null;
 function metroStops(){
  if(!Array.isArray(lines))return [];
  if(metroLines===lines)return metroCache;
  metroLines=lines;
  const byId=new Map();
  for(const l of lines){
   if(!l.METRO)continue;
   for(const p of amepRecord(l)?.p||[])for(const st of p.t||[]){
    const [id,name,lat,lng]=st;
    if(!name||!Number.isFinite(lat)||!Number.isFinite(lng))continue;
    const key='amep-search:'+id+':'+lat.toFixed(5)+':'+lng.toFixed(5);
    let s=byId.get(key);
    if(!s){s={id:key,name,lat,lng,type:/^Terminal\b/i.test(name)?'Plataforma':/^Esta[çc][ãa]o\b/i.test(name)?'Estação tubo':'Parada',lines:new Set()};byId.set(key,s)}
    s.lines.add(String(l.AMEP_CODE||l.COD));
   }
  }
  return metroCache=[...byId.values()];
 }
 function cleanRoutes(){
  const input=get('rtq'),list=get('rtList'),details=get('rtStops');
  if(!input||!list||!details)return;
  if(!input.dataset.tixUnified){
   input.dataset.tixUnified='1';
   const original=input.oninput;
   if(typeof original==='function')input.oninput=function(e){
    const old=allStops;
    try{allStops=old.concat(metroStops());original.call(this,e)}
    finally{allStops=old}
    details.open=!!input.value.trim();
   };
   input.placeholder='Endereço, local, parada ou terminal';
  }
  const summary=qs('summary',details);text(summary,'Paradas e terminais');
  if(input.value.trim()&&list.childElementCount)details.open=true;
  const intro=qsa(':scope > .m',input.parentElement).find(x=>x.textContent.startsWith('Digite o nome de uma rua'));
  if(intro)text(intro,'Busque endereço, comércio, parada ou terminal. O trajeto usa o local escolhido e calcula o embarque próximo. A busca envia o texto ao serviço de mapas.');
 }
 // Reuse the official line state. A geolocation watch runs only while consulting
 // a line, never after closing it or hiding the application.
 let watch=null,watchTarget=null,requestToken=0,pending=false;
 function active(){return !!(cur?.l&&get('sheet')?.classList.contains('on')&&get('vMap')?.classList.contains('on')&&!document.hidden&&['h','r'].includes(cur.tab)&&!get('app')?.classList.contains('navDrive'))}
 function stopWatch(){
  requestToken++;pending=false;
  if(watch!==null)navigator.geolocation?.clearWatch(watch);
  watch=null;watchTarget=null;
 }
 function updatePosition(p,target){
  if(cur!==target||!active())return;
  const latitude=p.coords.latitude,longitude=p.coords.longitude,accuracy=p.coords.accuracy;
  if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||!Number.isFinite(accuracy)||accuracy>80)return;
  me=[latitude,longitude];meAt=p.timestamp||Date.now();meAcc=accuracy;
  observeJourneyPosition(me,accuracy,meAt,p.coords.speed);
  if(target.l.METRO){
   if(!target.amepAuto||target.amepLoc==='loading')return;
   const r=amepRecord(target.l),n=amepBestStop(r,me,target.day),old=amepStopAt(amepSelectTrip(r),target.amepStop);
   if(n&&(!old||dist(me,[old[2],old[3]])-n.d>Math.max(12,accuracy/2))){
    if(amepSetStop(n.p.i,n.st[0],true)){target.amepLoc='ready';draw(false);body()}
   }
   return;
  }
  if(!target.auto||target.gpsState==='loading')return;
  const candidates=(stops[target.l.COD]||[]).filter(s=>Number.isFinite(s[2])&&Number.isFinite(s[3])&&(!target.dir||s[5]===target.dir));
  let best=null;
  for(const s of candidates){const d=dist(me,[s[2],s[3]]);if(!best||d<best.d)best={s,d}}
  const old=candidates.find(s=>s[0]===target.stop);
  if(best&&(!old||dist(me,[old[2],old[3]])-best.d>Math.max(12,accuracy/2))){
   target.stop=best.s[0];target.scheduleChoice='';target.gpsState='ready';draw(false);body();
  }else if(best&&target.gpsState!=='ready'){target.gpsState='ready';body()}
 }
 async function syncWatch(){
  if(!active()||!navigator.geolocation){if(watch!==null||pending)stopWatch();return}
  const target=cur;if(watchTarget===target&&(watch!==null||pending))return;
  stopWatch();watchTarget=target;pending=true;const token=requestToken;
  let granted=false;
  try{if(navigator.permissions)granted=(await navigator.permissions.query({name:'geolocation'})).state==='granted';else granted=!!me&&Date.now()-meAt<180000}catch{}
  if(token!==requestToken)return;
  pending=false;if(!granted||cur!==target||!active()){watchTarget=null;return}
  try{watch=navigator.geolocation.watchPosition(p=>updatePosition(p,target),()=>{}, {enableHighAccuracy:true,maximumAge:10000,timeout:20000})}catch{watchTarget=null}
 }
 // Reuse the same font measurement canvas and batch reads before writes.
 // Measurements are bounded and remain keyed by the actual font and text.
 const fontWidths=new Map();let fontContext=null;
 function fitLineNames(){
  fontContext=fontContext||document.createElement('canvas').getContext('2d');
  if(!fontContext)return;
  const ctx=fontContext,updates=[];
  for(const el of qsa('.card>.i>.n,#sheet .sh>.i>.n,.arrival .i>.n')){
   const width=el.clientWidth;if(!width)continue;
   const css=getComputedStyle(el),base=Number(el.dataset.tixBaseFont)||parseFloat(css.fontSize)||16;
   const font=css.fontWeight+' '+base+'px '+css.fontFamily,key=font+'|'+el.textContent;
   let measured=fontWidths.get(key);
   if(measured===undefined){
    ctx.font=font;measured=ctx.measureText(el.textContent).width;
    if(fontWidths.size>=1024)fontWidths.delete(fontWidths.keys().next().value);
    fontWidths.set(key,measured);
   }
   const size=Math.max(Math.min(12,base),Math.min(base,Math.floor(base*width/Math.max(1,measured))));
   updates.push({el,base,size});
  }
  for(const {el,base,size} of updates){
   if(!el.dataset.tixBaseFont)el.dataset.tixBaseFont=String(base);
   if(el.style.fontSize!==size+'px')el.style.fontSize=size+'px';
  }
 }
 // The original headway calculation stays authoritative, but identical
 // timetable arrays/day types must not be sorted on every filter keystroke.
 function installHeadwayCache(){
  const original=hw,cache=new WeakMap();
  hw=function(code){
   const rows=times?.[code];if(!Array.isArray(rows))return original(code);
   const day=todayDay(code);
   let days=cache.get(rows);if(!days){days=new Map();cache.set(rows,days)}
   if(!days.has(day))days.set(day,original(code));
   return days.get(day);
  };
 }
 // Keep all stops in the itinerary and use the original URBS and AMEP arrival
 // functions. Only the visible/adjacent cells are evaluated and refreshed.
 // Older browsers without IntersectionObserver retain the original behavior.
 function installDiagramOptimization(){
  if(typeof IntersectionObserver!=='function')return ()=>{};
  const originalBody=body,originalRefresh=refreshDiagramArrivals,
    originalUrban=lineDiagramTab,originalMetro=amepRouteTab,
    urbanArrival=diagramArrivalHtml,metroArrival=amepDiagramTimes;
  const blank='<span class="fb-diagram-time empty" aria-label="Carregando horários">—</span>';
  let state=null;
  function reset(){
   if(state){state.observer?.disconnect();state.scroll.removeEventListener('focusin',state.focus);state=null}
  }
  function valid(x){return state===x&&x.context===cur&&cur?.tab==='r'&&x.scroll.isConnected&&get('sheet')?.classList.contains('on')}
  function update(x,boxes){
   if(!valid(x)||document.hidden)return;
   let p,r,clock;
   if(cur.l.METRO){r=amepRecord(cur.l);p=amepSelectTrip(r)||amepFallback(r,cur.day);clock=amepClock();if(!p)return}
   for(const box of boxes){
    const i=x.index.get(box);if(i===undefined)continue;
    const html=cur.l.METRO?(i===p.t.length-1?'<span>Fim</span>':p.t[i]?metroArrival(r,p,p.t[i],clock):''):urbanArrival(cur.l.COD,box.dataset.stop,box.dataset.dir,box.dataset.group);
    if(x.html.get(box)!==html){box.innerHTML=html;x.html.set(box,html)}
   }
  }
  function observe(){
   const scroll=get('sb')?.querySelector('.fb-diagram-scroll');
   if(!cur||cur.tab!=='r'||!scroll||!get('sheet')?.classList.contains('on')){reset();return}
   if(state?.scroll===scroll&&state.context===cur)return;
   reset();
   const boxes=Array.from(scroll.querySelectorAll('.fb-diagram-arrivals'));
   const x={context:cur,scroll,index:new Map(boxes.map((b,i)=>[b,i])),html:new WeakMap(),visible:new Set(),observer:null,focus:null};
   state=x;
   x.focus=e=>{
    const box=e.target.closest('.fb-diagram-station')?.querySelector('.fb-diagram-arrivals');
    if(box)update(x,[box]);
   };
   try{
    x.observer=new IntersectionObserver(entries=>{
     if(!valid(x))return;
     const entered=[];
     for(const entry of entries){
      if(entry.isIntersecting){x.visible.add(entry.target);entered.push(entry.target)}
      else x.visible.delete(entry.target);
     }
     update(x,entered);
    },{root:scroll,rootMargin:'0px 116px',threshold:0});
    for(const box of boxes)x.observer.observe(box);
    scroll.addEventListener('focusin',x.focus);
   }catch{
    // If observation is unavailable at runtime, preserve every prediction.
    x.observer?.disconnect();x.observer=null;for(const box of boxes)x.visible.add(box);
    update(x,boxes);
   }
  }
  lineDiagramTab=function(...args){
   diagramArrivalHtml=()=>blank.repeat(3);
   try{return originalUrban.apply(this,args)}finally{diagramArrivalHtml=urbanArrival}
  };
  amepRouteTab=function(...args){
   amepDiagramTimes=()=>blank;
   try{return originalMetro.apply(this,args)}finally{amepDiagramTimes=metroArrival}
  };
  body=function(...args){
   reset();const result=originalBody.apply(this,args);observe();return result;
  };
  refreshDiagramArrivals=function(...args){
   if(!cur||cur.tab!=='r'||document.hidden)return;
   observe();
   if(state)update(state,state.visible);else return originalRefresh.apply(this,args);
  };
  return observe;
 }
 function init(){
  const sheet=get('sheet'),route=get('vRoute');if(!sheet||!route)return;
  // Watch only the relevant views, with coalesced, idempotent updates.
  installHeadwayCache();
  const syncDiagram=installDiagramOptimization();
  let frame=0;
  const refresh=()=>{if(frame)return;frame=requestAnimationFrame(()=>{frame=0;syncDiagram();cleanSheet();cleanRoutes();fitLineNames();syncWatch();syncRemote()})};
  const observer=new MutationObserver(refresh);
  observer.observe(sheet,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});
  observer.observe(route,{childList:true,subtree:true});
  for(const id of ['vLines','vFav']){const el=get(id);if(el)observer.observe(el,{childList:true,subtree:true})}
  window.addEventListener('resize',refresh);
  observer.observe(get('vMap'),{attributes:true,attributeFilter:['class']});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopWatch();else {refresh();if(cur?.tab==='r')refreshDiagramArrivals()}});
  window.addEventListener('pagehide',stopWatch);
  setInterval(()=>{syncWatch();syncRemote()},8000);
  if(pushSupported()){
   warmPush();
   document.addEventListener('click',e=>{
    if(!e.target.closest('#fbDeviceBusAlert')||(pushSub&&stored(PUSH_ON)==='1'))return;
    e.stopImmediatePropagation();setPermission().then(ok=>{if(ok&&typeof toast==='function')toast('Avisos autorizados');else if(typeof toast==='function')toast('Não foi possível ativar os avisos.')});
   },true);
   // Turning permission off at the OS prevents notifications; revocation is
   // also available in the appearance dialog without adding clutter to the line.
   document.addEventListener('click',e=>{
    if(!e.target.closest('#thb')||stored(PUSH_ON)!=='1')return;
    setTimeout(()=>{const d=get('fbThemeDialog');if(!d||get('tixPushOff'))return;
     const b=document.createElement('button');b.type='button';b.className='chip';b.id='tixPushOff';b.textContent='Desativar avisos em segundo plano';b.onclick=async()=>{try{await pushRequest({action:'cancel'});await pushSub?.unsubscribe()}catch{}pushSub=null;lastRemote='';save('tixbus-remote-watch','');save(PUSH_ON,'0');save(PREF,'0');delete document.documentElement.dataset.tixPush;b.remove()};d.append(b);
    },0)
   });
  }
  refresh();welcome();
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();


/* Monochrome payment marks in dark and full-black themes. */
(() => {
  if (typeof document === "undefined" || document.getElementById("tix-dark-payment-logos")) return;
  const style = document.createElement("style");
  style.id = "tix-dark-payment-logos";
  style.textContent = `
    html[data-theme="dark"] .fare-brands img {
      content: url("data:image/png;base64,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");
      filter: none;
      background: transparent;
    }
    html[data-theme="dark"] img.fare-metrocard {
      content: url("data:image/png;base64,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");
      filter: none;
      background: transparent;
    }
  `;
  document.head?.appendChild?.(style);
})();
