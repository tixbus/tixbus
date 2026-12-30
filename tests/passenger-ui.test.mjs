import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const html=read('index.html'),script=read('passenger-ui.js'),daily=read('daily-loader.js');
assert.match(daily,/passenger-ui\.js\?v=6/);
assert.match(html,/liveMapActive\(\)&&cur.day===todayDay/);
assert.match(html,/ALERT_RADIUS=350/);
assert.match(html,/arrivalAlertDecision\(/);
assert.match(html,/data-a="ndMode"/);
assert.match(html,/data-a="ndTheme"/);
const storage=new Map();const nodes={sheet:{classList:{contains:()=>true}},vMap:{classList:{contains:()=>true}},app:{classList:{contains:()=>false}}};
const originalStops=[{id:'u1',name:'Rua Teste',lat:0,lng:0,lines:new Set(['100'])}];
let req=0,cleared=0,draws=0,bodies=0,watchCallback,notificationResult='granted';
const ctx=vm.createContext({
 crypto:webcrypto,
 document:{hidden:false,readyState:'loading',getElementById:i=>nodes[i]||null,querySelector:()=>null,querySelectorAll:()=>[],createElement:()=>({}),head:{append(){}},addEventListener(){}},
 window:{isSecureContext:true,Notification:{}},
 Notification:{permission:'default',requestPermission:async()=>{req++;return notificationResult}},
 navigator:{permissions:{query:async()=>({state:'granted'})},geolocation:{watchPosition(fn){watchCallback=fn;return 9},clearWatch(id){assert.equal(id,9);cleared++}}},
 localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)},
 lines:[{COD:'100'},{COD:'AMEP-888',AMEP_CODE:'888',METRO:true}],
 amepRecord:()=>({p:[{t:[['met1','Terminal Metropolitano',0.01,0.01],['met2','Rua Nova',0.02,0.02]]},{t:[['met1','Terminal Metropolitano',0.01,0.01]]}]}),
 allStops:originalStops,cur:{l:{COD:'100'},auto:true,gpsState:'ready',stop:'old',tab:'h',dir:'A',scheduleChoice:'old'},
 stops:{'100':[['old','Old',0,0,'','A'],['new','New',0.01,0.01,'','A'],['opposite','Opposite',0.01001,0.01001,'','B']]},
 dist:(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])*100000,
 draw:()=>draws++,body:()=>bodies++,me:null,meAt:0,meAcc:Infinity,
});
vm.runInContext(script.replace("if(document.readyState==='loading')","globalThis.test={metroStops,cleanRoutes,setPermission,syncWatch,stopWatch,updatePosition};\n if(document.readyState==='loading')"),ctx);
const api=ctx.test;
assert.equal(await api.setPermission(),true);
assert.equal(req,1);assert.equal(storage.get('tixbus-device-alerts'),'1');
notificationResult='denied';assert.equal(await api.setPermission(),false);
const metro=api.metroStops();assert.equal(metro.length,2);assert.equal(metro[0].type,'Plataforma');assert.equal([...metro[0].lines][0],'888');assert.equal(ctx.allStops,originalStops);
let catalogue;
nodes.rtq={dataset:{},value:'Terminal',oninput(){catalogue=ctx.allStops.slice()},parentElement:{querySelectorAll:()=>[]}};
nodes.rtList={childElementCount:1};nodes.rtStops={open:false,querySelector:()=>null};
api.cleanRoutes();nodes.rtq.oninput({});
assert.equal(catalogue.length,3);assert.equal(ctx.allStops,originalStops);assert.equal(nodes.rtStops.open,true);
await api.syncWatch();assert.equal(typeof watchCallback,'function');
watchCallback({coords:{latitude:0.01001,longitude:0.01001,accuracy:10},timestamp:Date.now()});
assert.equal(ctx.cur.stop,'new');assert.equal(ctx.cur.dir,'A');assert.equal(draws,1);assert.equal(bodies,1);
ctx.cur.auto=false;watchCallback({coords:{latitude:0,longitude:0,accuracy:10},timestamp:Date.now()});assert.equal(ctx.cur.stop,'new');
ctx.document.hidden=true;await api.syncWatch();assert.equal(cleared,1);
assert.match(script,/#sb>button\[data-a="share"\]/);
assert.match(script,/#vRoute \.ndpref/);
assert.match(script,/#sb>\.fb-photo-btn,#sb>button\[data-a="pin"\]/);
assert.doesNotMatch(script,/tix-stop-actions/);
assert.match(html,/\$\{photoButton\(s\[0\]\)\}/);
console.log('Passenger UI: permission flow, metro catalogue, combined search, accurate GPS watch, manual selection and cleanup OK.');

// Walking nearby doesn't end the consultation; confirmed vehicle-like movement does.
ctx.document.hidden=false;ctx.cur={l:{COD:'100'},auto:true,stop:'old',tab:'h',dir:'A'};
assert(ctx.window.TixBusAlertAllowed('100','old',[0,0],'A'));
const tick=Date.now();
ctx.window.TixBusAlertPosition([0,.0002],10,tick-10000,1);
ctx.window.TixBusAlertPosition([0,.0003],10,tick-5000,1);
assert(ctx.window.TixBusAlertAllowed('100','old',[0,0],'A'));
ctx.window.TixBusAlertPosition([0,.0024],10,tick,10);
assert.equal(ctx.window.TixBusAlertAllowed('100','old',[0,0],'A'),false);
assert.equal(ctx.window.TixBusAlertAllowed('100','new',[0,.0024],'A'),false);
ctx.cur={...ctx.cur};
assert(ctx.window.TixBusAlertAllowed('100','new',[0,.0024],'A'));
ctx.window.TixBusAlertLock({id:'a',eta:tick+120000,ts:tick});
assert.deepEqual(Array.from(ctx.window.TixBusAlertRows([{id:'a'},{id:'b'}],tick),r=>r.id),['a']);
assert.equal(ctx.window.TixBusAlertRows([{id:'b'}],tick+80000).length,0);
console.log('Boarding session: nearby walking, boarding movement, no automatic rearm, new consultation and single-vehicle lock OK.');
