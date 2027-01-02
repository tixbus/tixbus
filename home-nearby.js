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

/* TixBus flexible header — presentation only; preserves the existing inputs,
   navigation, account actions, route rendering and theme preferences. */
(()=>{
 'use strict';
 const app=document.getElementById('app'),home=document.getElementById('vLines');
 const header=app?.querySelector(':scope > header'),logo=header?.querySelector('.home-logo');
 const line=document.getElementById('q'),station=document.getElementById('stationQ');
 const search=home?.querySelector('.fb-home-search'),account=document.getElementById('fbAccountButton');
 const donate=header?.querySelector('[data-a="fbDonate"]'),theme=document.getElementById('thb');
 if(!header||!logo||!line||!station||!search||!account||!donate||!theme||header.classList.contains('tix-compact-head'))return;
 const paths={menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',saved:'<path d="M6 4h12a1 1 0 0 1 1 1v16l-7-4-7 4V5a1 1 0 0 1 1-1Z"/>',search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>',bus:'<rect x="5" y="3" width="14" height="16" rx="3"/><path d="M5 12h14M8 3v9m8-9v9M7 19v2m10-2v2M8 16h.01m8 0h.01"/>',route:'<circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h7a4 4 0 0 0 0-8H9a3 3 0 0 1 0-6h4"/>',pin:'<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',theme:'<path d="M20.9 13.4A9 9 0 1 1 10.6 3.1 7 7 0 0 0 20.9 13.4Z"/>',heart:'<path d="M20.8 4.8a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.4a5.5 5.5 0 0 0 0-7.8Z"/>'};
 const icon=name=>`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;
 const button=(className,label,graphic)=>{const b=document.createElement('button');b.type='button';b.className=className;b.setAttribute('aria-label',label);b.title=label;b.innerHTML=icon(graphic);return b};
 const style=document.createElement('style');style.id='tix-flexible-header-style';style.textContent=`
 #app>header.tix-compact-head{--tix-head-bg:var(--card);display:grid;grid-template-columns:minmax(76px,1fr) auto minmax(92px,1fr);grid-template-areas:'menu brand actions' 'search search search';gap:0 7px;align-items:center;padding:5px max(14px,env(safe-area-inset-right)) 8px max(14px,env(safe-area-inset-left));min-width:0;flex:none;background:var(--tix-head-bg);border-bottom:1px solid var(--bd)}
 [data-palette="black"] #app>header.tix-compact-head{--tix-head-bg:#080808}
 #app.navDrive>header.tix-compact-head{display:none}
 #app>header.tix-compact-head:not(.tix-head-home){grid-template-areas:'menu brand actions';padding-bottom:5px}
 #app>header.tix-compact-head>h1{grid-area:brand;justify-self:center;display:grid;place-items:center;margin:0;flex:none;min-width:0}
 #app>header.tix-compact-head .home-logo{display:grid;place-items:center;width:68px;height:62px;max-width:none;padding:0;border-radius:0}
 #app>header.tix-compact-head .tix-brand-tile{display:block;width:64px;height:58px;border-radius:0;background:transparent url('./tixbus-logo-2027.jpg') center/contain no-repeat;box-shadow:none}
 [data-theme="dark"] #app>header.tix-compact-head .tix-brand-tile{mix-blend-mode:screen}
 [data-theme="light"] #app>header.tix-compact-head .tix-brand-tile{filter:invert(1);mix-blend-mode:multiply}
 #app>header.tix-compact-head .tix-head-menu{grid-area:menu;justify-self:start}
 #app>header.tix-compact-head .tix-head-actions{grid-area:actions;justify-self:end;display:flex;align-items:center;justify-content:flex-end;gap:5px;min-width:0}
 #app>header.tix-compact-head .tix-head-btn{appearance:none;display:grid;place-items:center;width:42px;height:44px;flex:none;border:0;border-radius:12px;background:transparent;color:var(--fg);padding:0;cursor:pointer}
 #app>header.tix-compact-head .tix-head-btn svg{width:24px;height:24px;display:block}
 #app>header.tix-compact-head .tix-head-btn:active,#app>header.tix-compact-head #fbAccountButton:active{background:var(--ch)}
 #app>header.tix-compact-head #fbAccountButton{position:relative;display:grid;place-items:center;width:40px;height:40px;min-height:40px;max-width:none;flex:none;font-size:0;padding:0;margin:0;border:1px solid var(--bd);border-radius:50%;background:var(--ch);color:var(--fg);cursor:pointer}
 #app>header.tix-compact-head #fbAccountButton::before{content:'';display:block;width:24px;height:24px;background:currentColor;mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='12' cy='8' r='3.3'/%3E%3Cpath d='M5 20v-2a7 7 0 0 1 14 0v2'/%3E%3C/svg%3E") center/contain no-repeat;-webkit-mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='12' cy='8' r='3.3'/%3E%3Cpath d='M5 20v-2a7 7 0 0 1 14 0v2'/%3E%3C/svg%3E") center/contain no-repeat}
 #app>header.tix-compact-head [data-tix-legacy]{display:none!important}
 #app>header.tix-compact-head .tix-head-search{grid-area:search;display:flex;align-items:center;gap:7px;min-width:0;height:44px;margin:1px 0 0;padding:0 9px 0 12px;background:var(--ch);border:1px solid var(--bd);border-radius:24px;overflow:hidden}
 #app>header.tix-compact-head:not(.tix-head-home) .tix-head-search{display:none}
 #app>header.tix-compact-head .tix-head-search>svg{width:20px;height:20px;flex:none;color:var(--mut)}
 #app>header.tix-compact-head .tix-head-search input.s{display:block;flex:1;width:0;min-width:0;height:42px;color:var(--fg);padding:0 2px;margin:0;background:none;border:0;border-radius:0;outline:0;font-size:16px;box-shadow:none}
 #app>header.tix-compact-head .tix-head-search input.s[hidden]{display:none!important}
 #app>header.tix-compact-head .tix-head-search input.s::placeholder{color:var(--mut);opacity:1}
 #app>header.tix-compact-head .tix-head-search:focus-within{border-color:var(--ac);box-shadow:0 0 0 2px color-mix(in srgb,var(--ac) 15%,transparent)}
 #app>header.tix-compact-head :is(.tix-head-btn,#fbAccountButton):focus-visible{outline:2px solid var(--ac);outline-offset:2px}
 .tix-point-result{display:block}.tix-point-top{display:flex;align-items:center;gap:9px;min-width:0}.tix-point-top b{display:block;overflow-wrap:anywhere;font-size:14px}.tix-point-top small{display:block;color:var(--mut);font-size:12px;margin-top:4px}.tix-point-icon{width:34px;height:34px;display:grid;place-items:center;border-radius:11px;background:var(--ch);color:var(--mut);flex:none}.tix-point-icon svg{width:22px;height:22px}.tix-point-lines{margin:9px 0 0;padding:0;gap:6px}.tix-point-lines .chip{font-size:12px}.tix-point-top .chip{flex:none;font-size:12px;padding:7px 10px}
 #tixHeadMenu{width:min(310px,calc(100vw - 30px));max-height:calc(100dvh - 40px);margin:max(12px,env(safe-area-inset-top)) auto auto max(12px,env(safe-area-inset-left));padding:10px;border:1px solid var(--bd);border-radius:20px;background:var(--card);color:var(--fg);box-shadow:0 14px 50px #0006}
 #tixHeadMenu::backdrop{background:#0007;backdrop-filter:blur(2px)}
 #tixHeadMenu .tix-menu-top{display:flex;align-items:center;justify-content:space-between;padding:3px 4px 7px 10px;border-bottom:1px solid var(--bd);margin-bottom:5px}
 #tixHeadMenu .tix-menu-top strong{font-size:17px;font-weight:700}
 #tixHeadMenu button{appearance:none;display:flex;align-items:center;gap:13px;width:100%;min-height:48px;padding:9px 12px;border:0;border-radius:12px;background:transparent;color:var(--fg);font:600 14px system-ui;text-align:left;cursor:pointer}
 #tixHeadMenu button:active,#tixHeadMenu button:hover{background:var(--ch)}
 #tixHeadMenu button:focus-visible{outline:2px solid var(--ac)}
 #tixHeadMenu button svg{width:22px;height:22px;flex:none;color:var(--mut)}
 #tixHeadMenu .tix-menu-top button{width:38px;min-height:38px;padding:8px;justify-content:center}
 #tixHeadMenu .tix-menu-rule{height:1px;background:var(--bd);margin:5px 0}
 @media(max-width:360px){#app>header.tix-compact-head{padding-inline:10px;grid-template-columns:minmax(64px,1fr) auto minmax(88px,1fr);gap:0 4px}#app>header.tix-compact-head .tix-head-search{padding-inline:9px 6px;gap:5px}}
 @media(min-width:780px){#app>header.tix-compact-head.tix-head-home{grid-template-columns:60px 72px minmax(200px,650px) minmax(102px,1fr);grid-template-areas:'menu brand search actions';column-gap:14px;padding:6px 22px}#app>header.tix-compact-head .tix-head-search{margin:0}#app>header.tix-compact-head:not(.tix-head-home){padding:6px 22px}}
 `;
 document.head.append(style);
 const menuButton=button('tix-head-btn tix-head-menu','Abrir menu','menu');menuButton.setAttribute('aria-haspopup','dialog');menuButton.setAttribute('aria-controls','tixHeadMenu');
 const actions=document.createElement('div');actions.className='tix-head-actions';actions.append(account);
 const mark=document.createElement('span');mark.className='tix-brand-tile';mark.setAttribute('aria-hidden','true');logo.replaceChildren(mark);
 donate.dataset.tixLegacy='';theme.dataset.tixLegacy='';
 const menu=document.createElement('dialog');menu.id='tixHeadMenu';menu.setAttribute('aria-labelledby','tixHeadMenuTitle');
 menu.innerHTML=`<div class="tix-menu-top"><strong id="tixHeadMenuTitle">Menu</strong><button type="button" data-menu-close aria-label="Fechar menu">${icon('close')}</button></div>`;
 const addMenu=(label,graphic,callback)=>{const b=document.createElement('button');b.type='button';b.innerHTML=icon(graphic)+'<span>'+label+'</span>';b.addEventListener('click',()=>{menu.close();callback()});menu.append(b)};
 const go=name=>document.querySelector('#nav button[data-v="'+name+'"]')?.click();
 addMenu('Linhas','bus',()=>go('Lines'));addMenu('Planejar rota','route',()=>go('Route'));addMenu('Paradas próximas','pin',()=>go('Near'));addMenu('Favoritas','saved',()=>go('Fav'));
 const divider=document.createElement('div');divider.className='tix-menu-rule';menu.append(divider);
 addMenu('Aparência','theme',()=>theme.click());addMenu('Apoiar o TixBus','heart',()=>donate.click());
 menu.querySelector('[data-menu-close]').addEventListener('click',()=>menu.close());
 menu.addEventListener('click',e=>{if(e.target===menu){const r=menu.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)menu.close()}});
 menu.addEventListener('close',()=>{menuButton.setAttribute('aria-expanded','false')});
 menuButton.setAttribute('aria-expanded','false');menuButton.addEventListener('click',()=>{if(!menu.open){menu.showModal();menuButton.setAttribute('aria-expanded','true')}});
 document.body.append(menu);
 /* One search: existing line engine renders immediately. Locations are appended
    after the lines, using the existing stop indexes and the navigation actions. */
 const searchIcon=document.createElement('span');searchIcon.innerHTML=icon('search');
 line.placeholder='Buscar linha, ponto ou estação';line.setAttribute('aria-label','Buscar linha, ponto, terminal ou estação');
 if(station.value.trim()&&!line.value.trim())line.value=station.value;station.value='';station.hidden=true;
 function sync(){header.classList.toggle('tix-head-home',home.classList.contains('on'))}
 search.classList.add('tix-head-search');search.prepend(searchIcon.firstElementChild);header.append(menuButton,actions,search);header.classList.add('tix-compact-head');sync();
 new MutationObserver(sync).observe(home,{attributes:true,attributeFilter:['class']});
 let placeLimit=12,lastQuery='',pendingSearch=0,urbanSource=null,urbanIndex=[];
 const norm=v=>lineSearchNorm(v),rank=(n,q)=>n===q?0:n.startsWith(q)?1:2;
 function urbanPoints(q,tokens){
  if(!Array.isArray(allStops))return [];
  if(urbanSource!==allStops||urbanIndex.length===0&&allStops.length){urbanSource=allStops;urbanIndex=allStops.filter(s=>s.id!=null&&s.name&&!['terminal','tubo','prisma'].includes(stopKind(s))).map(s=>({s,n:norm(displayStopName(s.name)),hay:norm('ponto '+s.id+' '+displayStopName(s.name))}))}
  return urbanIndex.filter(({s,hay})=>/^\d+$/.test(q)?String(s.id)===q:tokens.every(t=>hay.includes(t))).sort((a,b)=>rank(a.n,q)-rank(b.n,q)||a.n.localeCompare(b.n,'pt-BR',{numeric:true}));
 }
 function metroPoints(q,tokens){
  if(/^\d+$/.test(q))return [];
  return amepIndex().filter(x=>x.n&&!/^(terminal|esta[çc][ãa]o|tubo)\b/i.test(x.n)).map(s=>({s,n:norm(s.n)})).filter(({n})=>tokens.every(t=>('ponto '+n).includes(t))).sort((a,b)=>rank(a.n,q)-rank(b.n,q)||a.n.localeCompare(b.n,'pt-BR',{numeric:true}));
 }
 function urbanCard({s}){
  const codes=[...(s.lines||[])].filter(code=>byCod[code]).slice(0,8);
  return `<div class="card tix-point-result"><div class="tix-point-top"><span class="tix-point-icon">${icon('pin')}</span><div class="i"><b>${esc(displayStopName(s.name))}</b><small>Ponto ${esc(String(s.id))} · URBS</small></div><button type="button" class="chip" data-a="see" data-v="${esc(String(s.id))}">Mapa</button></div>${codes.length?`<div class="chips tix-point-lines">${codes.map(code=>`<button type="button" class="chip" data-a="line" data-v="${esc(code)}" data-s="${esc(String(s.id))}"><b style="color:${lc(byCod[code])}">${esc(byCod[code].AMEP_CODE||code)}</b> ${esc(byCod[code].NOME)}</button>`).join('')}</div>`:''}</div>`;
 }
 function metroCard({s}){
  const links=[...s.links.values()].filter(([code,,trip,id])=>byCod[code]&&trip&&id).slice(0,8);
  return `<div class="card tix-point-result"><div class="tix-point-top"><span class="tix-point-icon">${icon('pin')}</span><div class="i"><b>${esc(s.n)}</b><small>Ponto · AMEP</small></div>${links.length?`<button type="button" class="chip" data-a="amepNearMap" data-v="${esc([links[0][0],links[0][2],links[0][3]].join('|'))}">Mapa</button>`:''}</div>${links.length?`<div class="chips tix-point-lines">${links.map(([c,,trip,id])=>`<button type="button" class="chip" data-a="amepNearOpen" data-v="${esc([c,trip,id].join('|'))}"><b style="color:${lc(byCod[c])}">${esc(byCod[c].AMEP_CODE||c)}</b> ${esc(byCod[c].NOME)}</button>`).join('')}</div>`:''}</div>`;
 }
 function addLocations(query){
  if(!home.classList.contains('on')||line.value.trim()!==query||!Array.isArray(lines))return;
  const q=norm(query);if(q.length<2)return;const tokens=q.split(' '),box=document.getElementById('list'),count=document.getElementById('lineCount');
  if(!box||!count)return;
  const hits=matchingLines(query),stations=matchingStations(query),metStations=matchingAmepStations(query),urban=urbanPoints(q,tokens),metro=metroPoints(q,tokens);
  const total=stations.length+metStations.length+urban.length+metro.length;if(!total)return;
  if(!hits.length)box.replaceChildren();else box.insertAdjacentHTML('afterbegin','<h2 class="fb-search-group">Linhas de ônibus</h2>');
  const h=[];if(stations.length){prepareStationSearchIcons();h.push('<h2 class="fb-search-group">Estações e terminais · URBS</h2>'+stations.slice(0,placeLimit).map(stationResultCard).join(''))}
  if(metStations.length)h.push(amepStationSearch(metStations,placeLimit));
  if(urban.length)h.push('<h2 class="fb-search-group">Pontos · URBS</h2>'+urban.slice(0,placeLimit).map(urbanCard).join(''));
  if(metro.length)h.push('<h2 class="fb-search-group">Pontos · AMEP</h2>'+metro.slice(0,placeLimit).map(metroCard).join(''));
  if([stations,metStations,urban,metro].some(a=>a.length>placeLimit))h.push('<button type="button" class="act fb-load-more" data-a="tixMoreSearchPlaces">Mostrar mais pontos e estações</button>');
  box.insertAdjacentHTML('beforeend',h.join(''));count.textContent=`${hits.length} linha${hits.length===1?'':'s'} · ${total} ${total===1?'local':'locais'}`;
 }
 const originalRender=renderList;
 renderList=function(...args){const result=originalRender.apply(this,args);clearTimeout(pendingSearch);const query=line.value.trim();if(query!==lastQuery){lastQuery=query;placeLimit=12}if(query&&home.classList.contains('on'))pendingSearch=setTimeout(()=>{try{addLocations(query)}catch(e){console.warn('Busca de locais indisponível; as linhas continuam disponíveis.',e)}},150);return result};
 act.tixMoreSearchPlaces=()=>{placeLimit+=12;renderList()};
 // Reorder actual rendered favourite cards: no change to storage or click handlers.
 const originalFav=renderFav;
 function reorderFavorites(){const box=document.getElementById('favBox');if(!box)return;const nodes=[...box.children],p=nodes.findIndex(n=>n.matches('h2')&&n.textContent.trim()==='Pontos fixados'),l=nodes.findIndex(n=>n.matches('h2')&&n.textContent.trim()==='Linhas favoritas');if(p>=0&&l>p)for(const n of nodes.slice(p,l))box.append(n)}
 renderFav=function(...args){const result=originalFav.apply(this,args);reorderFavorites();return result};
 reorderFavorites();if(line.value.trim())renderList();
 // New visual identity on the web; keep installable PWA/Android assets intact.
 for(const link of document.querySelectorAll('link[rel="icon"],link[rel="shortcut icon"]')){link.removeAttribute('media');link.type='image/jpeg';link.removeAttribute('sizes');link.href='./tixbus-logo-2027.jpg'}
})();
