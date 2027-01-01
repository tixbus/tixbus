/* URBS fares effective 01/01/2027 (Municipal Decree 2.158/2026).
   Debit/credit and Sunday/holiday amounts confirmed on the URBS fare notice.
   Install after the inline app functions; metropolitan fares stay independent. */
(()=>{
 'use strict';
 if(typeof fareMini!=='function'||typeof routeFareQuote!=='function')return;
 const cents=Object.freeze({regular:590,discount:295,bankRegular:603,bankDiscount:302});
 const money=v=>'R$ '+(v/100).toFixed(2).replace('.',',');
 const tourist=l=>!!l&&!l.METRO&&(l.NOME_COR==='TURISMO'||['JARDINEIRA','TURISMO'].includes(l.CATEGORIA_SERVICO));
 const originalMini=fareMini;
 fareMini=function(l,cash,detail=false){
  if(l?.METRO)return originalMini.call(this,l,cash,detail);
  if(tourist(l))return '<div class="fare-mini"><div class="fare-row"><span>Tarifa Linha Turismo</span><span>'+money(5000)+' · 24h</span></div><div class="fare-row"><span>Dinheiro, crédito ou débito</span>'+fareCashIcon('Dinheiro aceito')+fareBrands()+'</div></div>';
  // Retain the original presentation and boarding restrictions.
  const values={'R$ 6,00':money(cents.regular),'R$ 3,00':money(cents.discount),'R$ 6,13':money(cents.bankRegular),'R$ 3,07':money(cents.bankDiscount)};
  return originalMini.call(this,l,cash,detail).replace(/R\$ (?:6,00|3,00|6,13|3,07)/g,v=>values[v]);
 };
 const originalQuote=routeFareQuote;
 routeFareQuote=function(legs){
  const quote=originalQuote.call(this,legs);
  for(const [method,q] of Object.entries(quote)){
   q.charges.forEach((charge,i)=>{
    const g=legs[i];if(!g||g.p.metro||charge.kind!=='paid')return;
    const l=byCod[g.p.c];
    if(tourist(l)){charge.value=5000;return;}
    if(charge.value===null)return; // Keep unavailable payment methods unknown.
    const d=serviceDay('',Math.floor(g.depart/1440)),discount=d.regular==='3'||d.holiday;
    charge.value=method==='bank'?(discount?cents.bankDiscount:cents.bankRegular):(discount?cents.discount:cents.regular);
   });
   // Physical/temporal integrations remain zero, AMEP and free lines untouched.
   q.cents=q.charges.some(c=>c.value===null)?null:q.charges.reduce((sum,c)=>sum+c.value,0);
  }
  return quote;
 };
 // The document may have rendered its initial catalogue before this external JS.
 // Refresh once if populated; subsequent renders already use the new amounts.
 if(typeof renderList==='function'&&typeof lines!=='undefined'&&Array.isArray(lines)&&document.getElementById('list')?.querySelector('.card'))renderList();
})();

/* Home: nearby boarding lines, using only the on-device stop catalogue and GPS. */
(()=>{
 'use strict';
 const box=document.getElementById('homeNearby'),home=document.getElementById('vLines');
 if(!box||!home)return;
 const style=document.createElement('style');
 style.textContent=`
 #homeNearby[hidden]{display:none!important}#homeNearby{margin:16px 0 20px}
 .home-near-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 0 10px}
 .home-near-head h2{margin:0;font-size:17px}.home-near-head button{font:inherit;font-size:12px;border:0;background:none;color:var(--ac);padding:7px;white-space:nowrap}
 .home-near-list{display:grid;gap:7px}.home-near-line{width:100%;min-width:0;text-align:left;border:1px solid var(--bd);background:var(--card);color:var(--fg);display:flex;align-items:center;gap:11px;border-radius:14px;padding:11px 12px;font:inherit}
 .home-near-line .code{flex:0 0 auto;min-width:47px;font-size:15px;padding:7px 6px;text-align:center;border-radius:8px}
 .home-near-line .near-name{min-width:0;flex:1}.home-near-line .near-name b{display:block;font-size:14px;overflow-wrap:anywhere;line-height:1.25}.home-near-line small{display:block;color:var(--mut);margin-top:3px;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
 .home-near-line .near-distance{color:var(--ac);font-size:12px;font-weight:700;white-space:nowrap}.home-near-empty{margin:0;color:var(--mut);font-size:13px}
 `;
 document.head.append(style);
 const LIMIT=6,RADIUS=800;
 function findHomeLines(urban,metro,where,catalog,distance,limit=LIMIT,radius=RADIUS){
  const best=new Map();
  function add(code,id,name,d,trip=''){
   const line=catalog[code];if(!line||!Number.isFinite(d)||d>radius)return;
   const old=best.get(code);if(!old||d<old.d)best.set(code,{code,id,name,d,trip,line});
  }
  for(const s of urban){
   if(!Number.isFinite(s.lat)||!Number.isFinite(s.lng))continue;
   const d=distance(where,[s.lat,s.lng]);if(d>radius)continue;
   for(const code of s.lines||[])add(code,s.id,s.name,d);
  }
  for(const s of metro){
   if(!Number.isFinite(s.lat)||!Number.isFinite(s.lng))continue;
   const d=distance(where,[s.lat,s.lng]);if(d>radius)continue;
   for(const [code,,trip,id] of s.links.values())add(code,id,s.n,d,trip);
  }
  return [...best.values()].sort((a,b)=>a.d-b.d||String(a.code).localeCompare(String(b.code),'pt-BR',{numeric:true})).slice(0,limit);
 }
 function active(){return !document.hidden&&home.classList.contains('on')&&Array.isArray(lines)&&!$('q').value.trim()&&!$('stationQ').value.trim()&&!cat}
 function fresh(){return !permissionDenied&&Array.isArray(me)&&me.every(Number.isFinite)&&Number.isFinite(meAcc)&&meAcc<=100&&Date.now()-meAt<=120000&&meAt<=Date.now()+10000}
 let lastRender='',lastRequest=0,pending=false,denied=false,asked=false,positionAllowed=false,permissionDenied=false;
 function paint(){
  if(!active()){box.hidden=true;return}
  box.hidden=false;
  let content='';
  if(fresh()){
   let metro=[];try{metro=amepIndex()}catch{}
   const result=findHomeLines(allStops,metro,me,byCod,dist);
   content=result.length?'<div class="home-near-list">'+result.map(x=>{
    const l=x.line,code=esc(l.AMEP_CODE||l.COD),action=x.trip?'amepNearOpen':'line',value=x.trip?[x.code,x.trip,x.id].join('|'):x.code;
    return '<button type="button" class="home-near-line" data-a="'+action+'" data-v="'+esc(value)+'" data-s="'+esc(x.id)+'"><span class="code" style="background:'+lc(l)+';color:'+fg(l)+'">'+code+'</span><span class="near-name"><b>'+esc(l.NOME)+'</b><small>'+esc(displayStopName(x.name))+'</small></span><span class="near-distance">'+esc(fD(x.d))+'</span></button>';
   }).join('')+'</div>':'<p class="home-near-empty">Nenhuma linha em paradas a até 800 m.</p>';
  }else content='<p class="home-near-empty">'+(pending?'Buscando sua localização…':denied?'Localização indisponível. Permita o GPS para ver linhas próximas.':'Use sua localização para ver as linhas mais próximas.')+'</p>';
  const html='<div class="home-near-head"><h2>Linhas perto de você</h2>'+(fresh()?'<button type="button" data-a="go" data-v="Near">Ver todas</button>':pending?'':'<button type="button" data-a="homeNearbyLocate">Localizar</button>')+'</div>'+content;
  if(lastRender!==html){lastRender=html;box.innerHTML=html}
 }
 function locate(manual=false){
  if(!active()||pending||!navigator.geolocation)return;
  if(!manual&&(!positionAllowed||Date.now()-lastRequest<45000))return;
  lastRequest=Date.now();pending=true;denied=false;paint();
  navigator.geolocation.getCurrentPosition(p=>{
   pending=false;positionAllowed=true;permissionDenied=false;
   if(!active())return;
   const {latitude,longitude,accuracy}=p.coords;
   if(Number.isFinite(latitude)&&Number.isFinite(longitude)&&Number.isFinite(accuracy)&&accuracy<=100){me=[latitude,longitude];meAcc=accuracy;meAt=p.timestamp||Date.now()}else denied=true;
   paint();
  },error=>{pending=false;denied=true;if(error?.code===1){positionAllowed=false;permissionDenied=true}paint()},{enableHighAccuracy:true,maximumAge:30000,timeout:12000});
 }
 function sync(){
  if(!active()){box.hidden=true;return}
  paint();
  if(fresh())positionAllowed=true;
  if(positionAllowed){if(!fresh()||Date.now()-lastRequest>=45000)locate();return}
  if(asked)return;asked=true;
  try{navigator.permissions?.query({name:'geolocation'}).then(p=>{positionAllowed=p.state==='granted';denied=p.state==='denied';permissionDenied=denied;if(positionAllowed)locate();else paint();p.onchange=()=>{positionAllowed=p.state==='granted';denied=p.state==='denied';permissionDenied=denied;if(positionAllowed)locate();paint()}}).catch(()=>{})}catch{}
 }
 act.homeNearbyLocate=()=>locate(true);
 window.TixBusHomeNearby=sync;
 const observer=new MutationObserver(sync);observer.observe(home,{attributes:true,attributeFilter:['class']});
 document.addEventListener('visibilitychange',sync);
 window.addEventListener('pageshow',sync);
 setInterval(()=>{if(active())sync()},45000);
 sync();
})();
