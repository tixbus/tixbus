
// Save a whole stop/station independently of a line or platform schedule.
const TIX_PLACE_KEY='tixbus-favorite-places-v1';
function placeFavorites(){try{const v=JSON.parse(localStorage.getItem(TIX_PLACE_KEY)||'[]');return Array.isArray(v)?v.filter(x=>x&&typeof x.key==='string'&&typeof x.name==='string'&&['searchStation','see','amepNearMap'].includes(x.action)&&typeof x.value==='string'):[]}catch{return []}}
function urbanFavoritePlace(s,g=null){
 const identity=g?.key?g:stationSearchIdentity([s.id,s.name,s.lat,s.lng,'','',s.type]);
 if(identity?.key&&!identity.key.startsWith('stop|')){
  const station=stationSearchIndex().byKey.get(identity.key);if(station)return {key:'urbs:'+station.key,name:station.label,kind:station.type==='terminal'?'Terminal · URBS':'Estação-tubo · URBS',art:station.kind,action:'searchStation',value:station.key};
 }
 return {key:'urbs:stop|'+String(s.id),name:displayStopName(s.name),kind:'Ponto · URBS',art:stopKind(s),action:'see',value:String(s.id)};
}
function stationFavoritePlace(g){return {key:'urbs:'+g.key,name:g.label,kind:g.type==='terminal'?'Terminal · URBS':'Estação-tubo · URBS',art:g.kind,action:'searchStation',value:g.key}}
function metroFavoritePlace(s,ref){
 if(!ref||!ref.every(Boolean))return null;
 const station=/^(terminal|esta[çc][ãa]o|tubo)\b/i.test(s.n),id=station?lineSearchNorm(s.n):[lineSearchNorm(s.n),Number(s.lat).toFixed(5),Number(s.lng).toFixed(5)].join('|');
 return {key:'amep:'+id,name:displayStopName(s.n),kind:station?'Estação ou terminal · AMEP':'Ponto · AMEP',art:stopKind({name:s.n}),action:'amepNearMap',value:ref.join('|')};
}
function favoritePlaceArt(p){const group=p.action==='searchStation'?stationSearchIndex().byKey.get(p.value):null;const source=p.action==='see'?allStops.find(s=>String(s.id)===p.value):null;const art=group?.kind||p.art||stopKind(source||{name:p.name});return '<img class="near-stop-art tix-stop-favorite-art" src="'+(STOP_ICON_ASSETS[art]||STOP_ICON_ASSETS.chap)+'" alt="" width="64" height="64" decoding="async">'}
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
  holder.innerHTML=saved.sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')).map(p=>'<div class="fb-pin-card"><button type="button" class="fb-pin-open" data-a="tixOpenFavoritePlace" data-v="'+esc(p.key)+'">'+favoritePlaceArt(p)+'<span><b>'+esc(p.name)+'</b><small>'+esc(p.kind||'Parada')+'</small></span></button>'+placeFavoriteButton(p)+'</div>').join('');
  title.after(holder);return r};
 const style=document.createElement('style');style.textContent='.tix-place-result-wrap{display:flex;align-items:center;gap:3px}.tix-place-result-wrap .fb-station-result{flex:1;min-width:0}.tix-place-star{flex:0 0 40px;width:40px;height:40px;margin-left:auto}.tix-place-star.on{color:#f5ad3b}.tix-stop-favorite-art,#favBox .fb-pin-open>.near-stop-art{display:block;flex:0 0 64px;width:64px;height:64px;object-fit:contain;border-radius:12px;background:var(--ch);padding:5px}.tix-saved-places .fb-pin-card{margin-bottom:8px}';document.head.append(style);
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


(()=>{
 const view=$('vNear'),top=$('nearTop'),box=$('nearBox');if(!view||!top||!box)return;
 let watchId=null,epoch=0,lastPaint=0,lastPoint=null,err='';
 const active=()=>view.classList.contains('on')&&!document.hidden;
 function stop(){epoch++;if(watchId!==null){try{navigator.geolocation.clearWatch(watchId)}catch{}watchId=null}lastPaint=0}
 function render(force=false){if(!active()||!Array.isArray(lines))return;if(!me||!Number.isFinite(meAt)||Date.now()-meAt>120000)return;
  const now=Date.now(),moved=!lastPoint||dist(lastPoint,me)>20;if(force||moved||now-lastPaint>30000){showNear();lastPaint=now;lastPoint=[...me]}}
 function status(text,permit=false){nearTop();top.insertAdjacentHTML('beforeend','<p class="m" role="status">'+esc(text)+'</p>'+(permit?'<button type="button" class="chip" data-a="tixNearPermission">Permitir localização</button>':''));}
 function start(){if(!active()){stop();return}if(!navigator.geolocation){status('Localização indisponível neste aparelho.');return}if(watchId!==null){render();return}
  if(me&&Date.now()-meAt<120000)render(true);else status('Buscando paradas próximas…');
  const token=++epoch;
  try{watchId=navigator.geolocation.watchPosition(p=>{if(token!==epoch||!active())return;const c=p.coords;if(!Number.isFinite(c.latitude)||!Number.isFinite(c.longitude)||!Number.isFinite(c.accuracy)||c.accuracy>150){if(!me||Date.now()-meAt>120000)status('Aguardando sinal de GPS…');return}me=[c.latitude,c.longitude];meAt=p.timestamp||Date.now();meAcc=c.accuracy;err='';render()},e=>{if(token!==epoch||!active())return;err=e?.code===1?'denied':'signal';if(err==='denied'){box.replaceChildren();status('Permita a localização para ver as paradas próximas.',true);stop()}else if(!me||Date.now()-meAt>120000)status('Aguardando sinal de GPS…')},{enableHighAccuracy:true,maximumAge:10000,timeout:15000})}catch{status('Não foi possível obter a localização.')}
 }
 act.tixNearPermission=()=>{stop();start()};
 new MutationObserver(()=>active()?start():stop()).observe(view,{attributes:true,attributeFilter:['class']});
 document.addEventListener('visibilitychange',()=>active()?start():stop());
 setInterval(()=>{if(active()){if(watchId===null&&err!=='denied')start();else render()}},30000);
 start();
})();
