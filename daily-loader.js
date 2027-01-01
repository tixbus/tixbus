/* Theme branding is independent of daily transit data. The existing header
   selects the light/dark logo via data-theme; follow the same state for favicons. */
(()=>{
 'use strict';
 const root=document.documentElement;
 const darkLogo=document.querySelector('.logo.logo-dark');
 const logoImage=darkLogo?.querySelector('img');
 if(logoImage){
  logoImage.src='./header-logo-dark.png';
  logoImage.style.transform='none';
  darkLogo.style.background='transparent';
 }
 const darkIcons={
  './favicon-32.png':'./favicon-dark-32.png',
  './icon-192.png':'./icon-dark-192.png',
  './icon.png':'./icon-dark.png'
 };
 const icons=Array.from(document.querySelectorAll('link[rel="icon"]'))
  .map(link=>({link,light:link.getAttribute('href')}))
  .filter(({light})=>Object.hasOwn(darkIcons,light));
 const sync=()=>{
  const dark=root.dataset.theme==='dark';
  for(const {link,light} of icons){
   const href=dark?darkIcons[light]:light;
   if(link.getAttribute('href')!==href)link.setAttribute('href',href);
  }
 };
 sync();
 new MutationObserver(sync).observe(root,{attributes:true,attributeFilter:['data-theme']});
})();

/* TIXBUS daily static data. The server downloads from URBS once per day; the
   browser only reads the server's snapshot and keeps a last validated patch. */
(()=>{
 'use strict';
 const PATCH_SCHEMA=2,BASELINE='2026-12-16',DB='tixbus-static-v1',STORE='snapshot';
 const day=()=>{const x=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(p=>[p.type,p.value]));return x.year+'-'+x.month+'-'+x.day};
 function openDB(){return new Promise((resolve,reject)=>{if(!window.indexedDB)return reject(Error('no_idb'));const req=indexedDB.open(DB,1);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(STORE))req.result.createObjectStore(STORE)};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('blocked'))})}
 async function read(){let db;try{db=await openDB();return await new Promise((resolve,reject)=>{const r=db.transaction(STORE).objectStore(STORE).get('current');r.onsuccess=()=>resolve(r.result||{});r.onerror=()=>reject(r.error)})}catch{return{}}finally{db?.close()}}
 async function write(v){let db;try{db=await openDB();await new Promise((resolve,reject)=>{const tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).put(v,'current');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)});return true}catch{return false}finally{db?.close()}}
 const timeout=(ms,value)=>new Promise(r=>setTimeout(()=>r(value),ms));
 const dateLabel=d=>{const m=String(d||'').match(/^(\d{4})-(\d{2})-(\d{2})/);return m?m[3]+'/'+m[2]+'/'+m[1]:''};
 const dateOK=d=>typeof d==='string'&&/^20\d{2}-\d{2}-\d{2}$/.test(d);
 const acceptable=m=>m&&/^[a-f0-9]{64}$/.test(m.version||'')&&m.path==='gtfs-'+m.version+'.zip'&&dateOK(m.feed_date)&&m.feed_date>=BASELINE&&m.feed_date<=day()&&Number(m.bytes)>0&&Number(m.bytes)<=31457280;
 const status=(txt)=>{const el=document.getElementById('fbDailyStatus');if(el)el.textContent=txt};
 const safeCatalog=meta=>meta?.catalog&&Array.isArray(meta.catalog.lines)&&meta.catalog.lines.length>=100&&meta.catalog.lines.length<=1000?meta.catalog:null;
 function applyCatalog(data,catalog){
  const entries=new Map((catalog?.lines||[]).map(x=>[String(x.COD),x]));
  const allowed=new Set(['EXPRESSO','LIGEIRÃO','LINHA DIRETA','TRONCAL','INTERBAIRROS','CONVENCIONAL','ALIMENTADOR','MADRUGUEIRO','JARDINEIRA']);
  const validColors=new Set(['VERMELHA','AZUL','PRATA','LARANJA','VERDE','AMARELA','MADRUGUEIRO','TURISMO','VINHO']);
  let count=0;
  for(const l of data[0]){
   if(l.METRO)continue;const n=entries.get(l.COD);if(!n||typeof n.NOME!=='string'||!n.NOME.trim())continue;
   l.NOME=n.NOME.replace(/[<>\u0000-\u001F]/g,'').slice(0,160);if(['S','N','F'].includes(n.SOMENTE_CARTAO))l.SOMENTE_CARTAO=n.SOMENTE_CARTAO;
   if(allowed.has(n.CATEGORIA_SERVICO))l.CATEGORIA_SERVICO=n.CATEGORIA_SERVICO;
   if(l.CATEGORIA_SERVICO==='MADRUGUEIRO')l.NOME_COR='MADRUGUEIRO';else if(validColors.has(n.NOME_COR))l.NOME_COR=n.NOME_COR;
   count++;
  }return count;
 }
 function applyPatch(data,p){
  if(!p||typeof p!=='object')return 0;
  const [lines,shapes,stops,times]=data,allowedCodes=new Set(lines.filter(l=>!l.METRO).map(l=>l.COD)),touched=new Set();
  const validPt=x=>Array.isArray(x)&&x.length===2&&Number.isFinite(x[0])&&Number.isFinite(x[1])&&x[0]>-25.95&&x[0]<-25.05&&x[1]>-49.85&&x[1]<-48.85;
  for(const [code,byDay] of Object.entries(p.updates||{})){
    if(!allowedCodes.has(code)||!stops[code]||!byDay||typeof byDay!=='object')continue;
    const ids=new Set(stops[code].map(s=>s[0]));let v=times[code]||[];
    for(const [d,rows] of Object.entries(byDay)){if(!['1','2','3'].includes(d)||!Array.isArray(rows)||!rows.length||rows.length>100000||!rows.every(r=>Array.isArray(r)&&r.length===5&&r[2]===d&&ids.has(r[3])&&/^\d\d:[0-5]\d$/.test(r[0])))continue;v=v.filter(r=>r[2]!==d).concat(rows);touched.add(code)}
    times[code]=v;
  }
  for(const [code,rows] of Object.entries(stops)){if(!allowedCodes.has(code))continue;for(const s of rows){const pt=p.pointUpdates?.[s[0]];if(validPt(pt)){s[2]=pt[0];s[3]=pt[1]}}}
  for(const [code,dict] of Object.entries(p.shapeUpdates||{})){if(!allowedCodes.has(code)||!shapes[code])continue;for(const [id,route] of Object.entries(dict)){if(shapes[code][id]&&Array.isArray(route)&&route.length>1&&route.length<=20000&&route.every(validPt))shapes[code][id]=route}}
  window.FootixDailyTouched=touched;return touched.size;
 }
 function show(meta,cache,n,catalogCount){
  const label=dateLabel(meta?.checked_at),date=dateLabel(meta?.manifest?.feed_date),cat=dateLabel(cache?.catalog?.checked_at);
  const base=catalogCount?'Cadastro URBS '+(cat||label||'sincronizado'):'Cadastro local';
  if(n)return status(base+' · GTFS '+dateLabel(cache?.feedDate)+' · '+n+' linhas atualizadas; demais preservadas.');
  if(date&&meta.manifest.feed_date<BASELINE)return status(base+' · GTFS oficial de '+date+'; horários mais recentes preservados.');
  if(meta?.status==='blocked')return status(base+' · Sincronização pausada pelo servidor; base preservada.');
  if(!meta)return status(base+' · Base local disponível.');
  status(base+' · Horários da última base validada. '+(label?'Consulta '+label+'.':''));
 }
 async function fetchMeta(config){
  try{const r=await fetch(config.url+'/functions/v1/urbs-static',{headers:{apikey:config.key},credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(10000)});if(!r.ok)return null;const m=await r.json();return m&&typeof m==='object'?m:null}catch{return null}
 }
 function workerPatch(args){
  return new Promise((resolve,reject)=>{let worker,t;try{worker=new Worker('./gtfs-worker.js',{type:'module'});t=setTimeout(()=>{worker.terminate();reject(Error('worker_timeout'))},90000);worker.onmessage=e=>{clearTimeout(t);worker.terminate();e.data?.ok?resolve(e.data.patch):reject(Error(e.data?.status||'invalid_gtfs'))};worker.onerror=()=>{clearTimeout(t);worker.terminate();reject(Error('worker_error'))};worker.postMessage(args)}catch(e){clearTimeout(t);worker?.terminate();reject(e)}})
 }
 async function refresh(config,cache,metaPromise,applied){
  try{
   const meta=await metaPromise;if(!meta)return;
   const catalog=safeCatalog(meta);if(catalog){cache.catalog=catalog;await write(cache)}
   const m=meta.manifest;
   if(!acceptable(m)||(cache.feedDate&&m.feed_date<cache.feedDate))return;
   if(cache.patchSchema===PATCH_SCHEMA&&cache.version===m.version&&cache.date===day()&&cache.patch)return;
   // Do not process a large archive until after the app has opened.
   const base=JSON.parse(document.getElementById('data').textContent);
   const url=config.url+'/storage/v1/object/public/tixbus-gtfs/'+m.path;
   const patch=await workerPatch({url,version:m.version,date:day(),base,official:window.TixBusCalendar?.dates()||{}});
   if(!patch?.stats||!Number.isFinite(patch.stats.matchedLines)||!patch.stats.matchedLines)return;
   // Persist a complete validated patch before advertising the update.
   const next={...cache,patchSchema:PATCH_SCHEMA,version:m.version,feedDate:m.feed_date,date:day(),patch};
   if(await write(next))status('Base URBS atualizada · '+patch.stats.matchedLines+' linhas conciliadas. Será usada na próxima abertura.');
  }catch{/* The previously validated data is retained. */}
 }
 // Paint a lightweight, real catalogue while the verified schedules are restored.
 // The existing list remains untouched until its normal rendering, including errors.
 function showEarlyCatalogue(data){
  try{
   const list=document.getElementById('list'),counter=document.getElementById('lineCount');
   if(!list||!counter||!Array.isArray(data?.[0])||!data[0].length||typeof lineAlpha!=='function')return false;
   if(new URLSearchParams(location.search).has('linha'))return false;
   const catalog=unifySharedLines(data[0].map(l=>({...l}))).sort(lineAlpha);
   const preview=document.createElement('section');preview.id='tixEarlyCatalogue';
   const count=document.createElement('div');count.className='m';count.setAttribute('aria-live','polite');
   const cards=document.createElement('div');
   preview.append(count,cards);
   let selected='',limit=80;
   const q=document.getElementById('q'),station=document.getElementById('stationQ');
   function paint(){
    const query=lineSearchNorm(q?.value||''),tokens=query.split(' ').filter(Boolean);
    if(station?.value.trim()){count.textContent='Preparando estações e terminais…';cards.replaceChildren();return}
    const filtered=catalog.filter(l=>tokens.every(t=>lineSearchNorm([l.COD,l.AMEP_CODE,l.NOME,l.CIDADE,categoryName(l)].join(' ')).includes(t)));
    count.textContent=(query?'':'Todas as categorias · ')+filtered.length+' linha'+(filtered.length===1?'':'s');
    cards.innerHTML=filtered.slice(0,query?filtered.length:limit).map(l=>'<div class="card" role="button" tabindex="0" data-early-code="'+esc(l.COD)+'"><span class="code" style="background:'+lc(l)+';color:'+fg(l)+'">'+esc(l.AMEP_CODE||l.COD)+'</span><div class="i"><div class="n">'+esc(l.NOME)+'</div><div class="m">'+esc(categoryName(l))+(l.SHARED_AMEP?' · URBS/AMEP':l.METRO?' · AMEP':'')+'</div></div></div>').join('')+(!query&&filtered.length>limit?'<button class="act fb-load-more" type="button" data-early-more>Mostrar mais linhas · '+limit+' de '+filtered.length+'</button>':'');
   }
   function search(){selected='';limit=80;paint()}
   function choose(e){
    if(e.type==='keydown'&&!['Enter',' '].includes(e.key))return;
    const target=e.target.closest('[data-early-code]');
    if(target){e.preventDefault();selected=target.dataset.earlyCode;count.textContent='Abrindo linha '+target.querySelector('.code').textContent+'…'}
    else if(e.type==='click'&&e.target.closest('[data-early-more]')){limit+=80;paint()}
   }
   paint();preview.style.marginBottom='12px';
   list.before(preview);
   const oldDisplay=list.style.display,oldCounter=counter.style.display;
   list.style.display='none';counter.style.display='none';
   q?.addEventListener('input',search);station?.addEventListener('input',search);
   preview.addEventListener('click',choose);preview.addEventListener('keydown',choose);
   const stop=()=>{
    observer.disconnect();preview.remove();list.style.display=oldDisplay;counter.style.display=oldCounter;
    q?.removeEventListener('input',search);station?.removeEventListener('input',search);
    if(selected&&list.querySelector('.card'))setTimeout(()=>{
     if(document.getElementById('vLines')?.classList.contains('on')&&typeof byCod==='object'&&byCod[selected])openLine(selected);
    },0);
   };
   const observer=new MutationObserver(stop);observer.observe(list,{childList:true});
   // The intro remains optional but never hides the available line catalogue.
   window.TixBusStartupReady?.();
   return true;
  }catch{return false}
 }
 function allowEarlyPaint(){
  return new Promise(resolve=>{
   const timer=setTimeout(resolve,90);
   if(typeof requestAnimationFrame==='function')requestAnimationFrame(()=>requestAnimationFrame(()=>{clearTimeout(timer);resolve()}));
  });
 }
 window.FootixDailyBase={
  async prepare(data,config){
   const metaPromise=fetchMeta(config);
   const early=showEarlyCatalogue(data);
   const [cache]=await Promise.all([Promise.race([read(),timeout(500,{})]),early?allowEarlyPaint():Promise.resolve()]);
   // Never wait for the network to display the last verified local catalogue.
   const catalogCount=applyCatalog(data,cache.catalog);
   let n=0;if(cache.patchSchema===PATCH_SCHEMA&&cache.patch&&dateOK(cache.feedDate)&&cache.feedDate>=BASELINE&&cache.feedDate<=day())n=applyPatch(data,cache.patch);
   show(null,cache,n,catalogCount);
   // Refresh is asynchronous and only applies new schedules on the next opening,
   // so a route already in use never changes under a passenger.
   setTimeout(()=>refresh(config,cache,metaPromise,n),0);
   return data;
  }
 };
})();

// Passenger layout and location monitoring are kept separate from the daily data loader.
(()=>{const script=document.createElement('script');script.src='./passenger-ui.js?v=6';script.async=false;document.head.append(script)})();

// Load the experimental visual layer only when the existing GPS camera has
// actually selected an approaching bus. No new requests on the home screen.
(()=>{
 const view=document.getElementById('vMap'),sheet=document.getElementById('sheet'),status=document.getElementById('fbArrivalMapStatus'),follow=document.getElementById('fbFollowBus');
 if(!view||!sheet||!status||!follow)return;
 let loading=false,lastAttempt=0;
 const ready=()=>!document.hidden&&view.classList.contains('on')&&sheet.classList.contains('on')&&!sheet.classList.contains('big')&&follow.getAttribute('aria-pressed')==='true'&&!status.hidden&&/^Acompanhando próximo ônibus/i.test(status.textContent||'');
 const load=()=>{
  if(loading||Date.now()-lastAttempt<30000||!ready())return;
  loading=true;lastAttempt=Date.now();
  const script=document.createElement('script');
  script.src='./tixbus-live-map3d.js?v=20270101-1';script.async=true;
  script.onload=()=>{observer.disconnect();document.removeEventListener('visibilitychange',load)};
  script.onerror=()=>{loading=false;script.remove()};
  document.head.append(script);
 };
 const observer=new MutationObserver(load);
 for(const e of [view,sheet,status,follow])observer.observe(e,{attributes:true,attributeFilter:['class','hidden','aria-pressed'],childList:e===status,characterData:e===status,subtree:e===status});
 document.addEventListener('visibilitychange',load);
 load();
})();
