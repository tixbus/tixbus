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
 const setPermission=async()=>{
  if(!supported())return false;
  try{
   const status=Notification.permission==='granted'?'granted':await Notification.requestPermission();
   if(status==='granted'){save(PREF,'1');return true}
  }catch{}
  return false;
 };
 function welcome(){
  if(!supported())return;
  if(Notification.permission==='granted'){if(stored(PREF)===null)save(PREF,'1');return}
  if(Notification.permission!=='default'||stored(ASKED))return;
  const d=document.createElement('dialog');d.id='tixWelcomeAlerts';d.setAttribute('aria-labelledby','tixWelcomeTitle');
  d.innerHTML='<h2 id="tixWelcomeTitle">Avisos de chegada</h2><p>Permita notificações para ser avisado quando o ônibus estiver perto do ponto que você consultou. O GPS é usado durante a consulta.</p><button type="button" class="act" id="tixWelcomeEnable">Permitir avisos</button><button type="button" class="chip" id="tixWelcomeLater">Agora não</button>';
  document.body.append(d);
  const close=()=>{save(ASKED,'1');d.close();d.remove()};
  get('tixWelcomeEnable').onclick=()=>{const pending=setPermission();close();pending.then(ok=>{if(!ok&&typeof toast==='function')toast('Avisos do aparelho não autorizados.')})};
  get('tixWelcomeLater').onclick=close;
  d.addEventListener('cancel',e=>{e.preventDefault();close()});
  d.showModal();
 }
 const css=`
 #tixWelcomeAlerts{width:min(360px,calc(100% - 32px));box-sizing:border-box;border:1px solid var(--bd);border-radius:18px;background:var(--card);color:var(--fg);padding:20px;box-shadow:0 18px 80px #0007}
 #tixWelcomeAlerts::backdrop{background:#0009}
 #tixWelcomeAlerts h2{font-size:19px;margin:0 0 8px}
 #tixWelcomeAlerts p{font-size:14px;line-height:1.5;margin:0 0 16px}
 #tixWelcomeAlerts button{width:100%;margin-top:8px}
 #sb>button[data-a="share"],#sb button[data-a="nearest"],#sb button[data-a="sstop"][data-v=""],#sb #liveInfo,#sb .tix-terminal-duplicate,#vRoute .ndpref{display:none!important}
 #sb>.fb-photo-btn,#sb>button[data-a="pin"],#sb>.chips>button[data-a="pin"],#sb>.chips>button[data-a="amepLocate"]{display:none!important}
 #sb #urbsArrivalMeta>.m{font-size:12px;margin:4px 0!important}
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
   for(const el of qsa(':scope > .m',meta)){
    const v=el.textContent.trim();
    if(v.startsWith('Consultando GPS'))text(el,'Consultando GPS URBS…');
    else if(v.startsWith('Sem previsão GPS'))text(el,'Sem GPS · previsão pela tabela.');
    else if(v.startsWith('Dados de operação:'))el.hidden=true;
    else if(v.startsWith('Avisos de 5 a 2 min'))text(el,'Avisos GPS de 5 a 2 min · app aberto');
   }
  }
  text(get('urbsScheduleSummary'),'Tabela de horários e feedback');
  for(const el of qsa('#amepSchedule p.m',sb)){
   if(el.textContent.startsWith('Previsão baseada no horário'))text(el,'Previsão pela tabela AMEP · sem GPS dos veículos.');
   else if(el.textContent.startsWith('Horários programados de saída.'))text(el,'Horários da tabela AMEP · sem GPS dos veículos.');
  }
  if(cur?.tab==='h'){
   for(const el of qsa('.m',sb)){
    if(el.textContent.includes('passagens estimadas')&&qs('button[data-a="sstop"][data-v=""]',el)){
     const match=el.textContent.match(/\d+ passagens estimadas/);
     if(match)text(el,match[0]);
    }else if(el.textContent.startsWith('Estimativa calculada pelo TIXBUS'))text(el,'Estimativa pela tabela URBS; sujeita ao trânsito.');
   }
  }
 }
 // The route editor already routes exact coordinates to nearby boarding stops.
 // Extend only its search catalogue to AMEP; never mix datasets in the URBS router.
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
 function init(){
  const sheet=get('sheet'),route=get('vRoute');if(!sheet||!route)return;
  // Watch only the relevant views, with coalesced, idempotent updates.
  let frame=0;
  const refresh=()=>{if(frame)return;frame=requestAnimationFrame(()=>{frame=0;cleanSheet();cleanRoutes();syncWatch()})};
  const observer=new MutationObserver(refresh);
  observer.observe(sheet,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});
  observer.observe(route,{childList:true,subtree:true});
  observer.observe(get('vMap'),{attributes:true,attributeFilter:['class']});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopWatch();else refresh()});
  window.addEventListener('pagehide',stopWatch);
  setInterval(syncWatch,8000);
  refresh();welcome();
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
