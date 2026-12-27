import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const chunk=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert(i>=0&&j>i);return html.slice(i,j)};
const now=Date.now(),base=-25.45,lon=-49.25;
const row=(id,lat,order,dir='Centro')=>[id,id,lat,lon,order,dir,'Parada','trip'];
const context=vm.createContext({amepCode:l=>l.AMEP_CODE||l.COD,stops:{'502':[row('before',base-.07,1),row('stop',base,2),row('after',base+.003,3)]},shapes:{'502':{a:[[base-.07,lon],[base,lon],[base+.003,lon]]}},coords:v=>[v.lat,v.lon],kmh:(d,dt)=>d/dt*3600,MAX_AGE:240000,window:{FootixHistoricalSpeed:()=>32},todayDay:()=>1,dayHour:()=>12,validFeed:()=>true,validVehicle:()=>true,pending:false,feed:{vehicles:[]}});
vm.runInContext(chunk('function paidBoardingStop(t)','function paysAtStop(id)')+chunk('const AMEP_FARES_2026=', '// Confirmed shared services only.')+chunk('function project(p,shape)','let liveVehicleLayer=')+chunk('function mergeGpsSnapshots(old,next)','function validFeed(now)')+chunk('function gpsArrivalStatus(code','window.TixBusGpsArrivalStatus=')+'\nglobalThis.api={amepFareData,amepFareHtml,fareMini,lineCashAccess,noPay,predict,gpsArrivalStatus,mergeGpsSnapshots};',context);
const q=context.api;const f=c=>Array.from(q.amepFareData({COD:c})||[]);
assert.deepEqual(f('206'),[600,590,613]);assert.deepEqual(f('G11'),[750,650,767]);assert.deepEqual(f('P31'),[550,525,562]);assert.deepEqual(f('P32'),[700,650,716]);assert.deepEqual(f('R99'),[0,0,0]);assert.deepEqual(f('UNKNOWN'),[]);
assert.match(q.amepFareHtml({COD:'G11'},true),/R\$ 7,67/);assert.match(q.amepFareHtml({COD:'R99'},true),/Gratuita/);assert.match(q.amepFareHtml({COD:'UNKNOWN'}),/não confirmada/);
const metro=q.amepFareHtml({COD:'206'},true);
assert.match(metro,/Tarifa \(dinheiro\):<\/span><span>R\$ 6,00/);
assert.match(metro,/Cartões de Crédito\/Débito:<\/span><span>R\$ 6,13/);
assert.match(metro,/metrocard-logo\.png[^>]*><span>R\$ 5,90/);
assert.doesNotMatch(metro,/<span>Metrocard:<\/span>/);
assert.match(metro,/payment-logos\.png[^>]*alt="Mastercard, Visa e Elo"/);
assert.match(q.fareMini({COD:'182'}),/payment-logos\.png[^>]*alt="Mastercard, Visa e Elo"/);
for(const file of ['payment-logos.png','metrocard-logo.png'])assert.equal(fs.readFileSync(new URL('../'+file,import.meta.url)).subarray(0,8).toString('hex'),'89504e470d0a1a0a');
for(const file of ['payment-logos.png','metrocard-logo.png'])assert.equal(fs.readFileSync(new URL('../'+file,import.meta.url))[25],6,'PNG must use RGBA');
assert.match(html,/\.fare-brands img\{[^}]*background:transparent/);
assert.match(html,/\.fare-metrocard\{[^}]*background:transparent/);
const colors=vm.runInNewContext(chunk("const METRO_COLOR=", "const toMin=")+";({lc,fg})");
assert.equal(colors.lc({METRO:1,NOME_COR:'VINHO'}),'#B0AF9A');
assert.equal(colors.fg({METRO:1,NOME_COR:'VINHO'}),'#172033');
assert.equal(colors.lc({NOME_COR:'VERMELHA'}),'#DC2626');
assert.equal(colors.fg({NOME_COR:'VERMELHA'}),'#fff');
assert.doesNotMatch(metro,/Carteira Google|Integração temporal Metrocard/);
assert.match(metro,/metrocard-logo\.png/);
assert.match(metro,/fare-cash-icon/);
assert.match(q.fareMini({COD:'AMEP-B16',AMEP_CODE:'B16',METRO:true}),/Metrocard/,'AMEP list card must show payment information');
context.stops['182']=[['term','Terminal Barreirinha',0,0,0,'','Plataforma']];
context.stops['809']=[['street','Rua X',0,0,0,'','Chapéu chinês']];
assert.doesNotMatch(q.fareMini({COD:'182'}),/fare-cash-icon|Dinheiro nos terminais\/tubos/);
assert.doesNotMatch(q.fareMini({COD:'182'},false,true),/fare-cash-icon|Dinheiro nos terminais\/tubos/);
assert.match(q.fareMini(null,true),/fare-cash-icon/);
assert.doesNotMatch(q.fareMini({COD:'809'}),/fare-cash-icon/);
assert.doesNotMatch(q.amepFareHtml({COD:'R99'}),/fare-cash-icon|metrocard-logo/);
const data=JSON.parse(html.match(/<script id="data"[^>]*>([\s\S]*?)<\/script>/)[1]);
const actual=Object.fromEntries(data[0].map(l=>[l.COD,l]));
Object.assign(context.stops,data[2]);
for(const code of ['502','602','203','500','250','022','350','206']){
 assert(q.noPay(actual[code]),code+' must be prepaid at the tube/terminal');
 for(const detail of [false,true]){
  const info=q.fareMini(actual[code],false,detail);
  assert.match(info,/Pagamento no terminal\/tubo · sem cobrança a bordo/);
  assert.match(info,/R\$ 6,00/);
  assert.doesNotMatch(info,/payment-logos|fare-cash-icon|Cartões de Crédito/);
 }
}
for(const code of ['220','707','X36','182','464']){
 assert(!q.noPay(actual[code]),code+' must retain card payment or explicit card status');
 assert.match(q.fareMini(actual[code]),/payment-logos/);
}
assert(!q.noPay({COD:'unknown',CATEGORIA_SERVICO:'EXPRESSO',SOMENTE_CARTAO:'N'}));
assert.match(q.fareMini(null,true),/payment-logos|fare-cash-icon/);
// Restore synthetic GPS stop fixture used below.
context.stops['502']=[row('before',base-.07,1),row('stop',base,2),row('after',base+.003,3)];
console.log('Prepaid rapid services:',data[0].filter(q.noPay).length);


const t=n=>new Date(n).toISOString(),v={line:'502',id:'bus',lat:base-.048,lon,timestamp:t(now-10000),previous:{lat:base-.052,lon,timestamp:t(now-70000)}};
assert.equal(q.predict('502','stop','Centro',[v],now,'',false).length,0,'alert distance threshold stays strict');
assert.equal(q.predict('502','stop','Centro',[v],now,'',true).length,1,'display may use confirmed GPS outside alert distance');
assert.equal(q.predict('502','stop','Centro',[{...v,previous:{...v.previous,lat:base-.045}}],now,'',true).length,0,'departing bus rejected');
assert.equal(q.predict('502','stop','Centro',[{...v,previous:undefined}],now,'',true).length,0,'one fix does not invent ETA');
const first={...v,lat:base-.052,timestamp:t(now-70000),previous:undefined},second={...v,previous:undefined};
let merged=q.mergeGpsSnapshots({vehicles:[first]},{vehicles:[second]});
assert.equal(merged.vehicles[0].previous.lat,first.lat);
assert.equal(q.predict('502','stop','Centro',merged.vehicles,now,'',true).length,1);
assert.equal(q.mergeGpsSnapshots({vehicles:[first]},{vehicles:[{...second,line:'464'}]}).vehicles[0].previous,undefined);
assert.equal(q.mergeGpsSnapshots({vehicles:[first]},{vehicles:[{...second,timestamp:t(now-70000)}]}).vehicles[0].previous,undefined);
assert.equal(q.mergeGpsSnapshots(merged,{vehicles:[second]}).vehicles[0].previous.timestamp,first.timestamp);
assert.equal(q.mergeGpsSnapshots({vehicles:[{...first,timestamp:t(now-400000)}]},{vehicles:[second]}).vehicles[0].previous,undefined);
assert.equal(q.gpsArrivalStatus('502',now),'no-vehicle');context.feed.vehicles=[{...v,previous:null}];assert.equal(q.gpsArrivalStatus('502',now),'waiting');context.feed.vehicles=[v];assert.equal(q.gpsArrivalStatus('502',now),'active');
assert.match(html,/predict\(code,stop,dir,feed\.vehicles\.filter\(v=>v\.line===code&&validVehicle\(v,now\)\),now,groupKey,true\)/);
console.log('AMEP fares: standard, exceptions, free lines, unknown fares; GPS: active vs ETA, extended display, strict alerts and direction rejection.');
