import vm from 'node:vm';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const home=fs.readFileSync(new URL('../home-nearby.js',import.meta.url),'utf8');
const mini=html.match(/^function fareMini\(.*$/m)?.[0];
const quote=html.slice(html.indexOf('function routeFareQuote('),html.indexOf('const routeMoney='));
const patch=home.slice(0,home.indexOf('/* Home: nearby boarding lines'));
assert(mini&&quote&&patch);
const context=vm.createContext({
  console,document:{getElementById:()=>null},byCod:{
  "502":{COD:"502",NOME_COR:"VERMELHA",SOMENTE_CARTAO:"S"},"515":{COD:"515",SOMENTE_CARTAO:"S"},"AMEP-E32":{COD:"AMEP-E32",METRO:true},"TUR":{COD:"TUR",NOME_COR:"TURISMO"},"FREE":{COD:"FREE",METRO:true}
 },fareBrands:()=>"[brands]",fareCashIcon:()=>"[cash]",noPay:l=>l.COD==="502",amepFareHtml:()=>"<div>R$ 6,00 · R$ 6,13</div>",amepFareData:l=>l.COD==="FREE"?[0,0,0]:[600,590,613],paysAtStop:id=>id==="terminal",serviceDay:(code,offset)=>({regular:offset===1?"3":"1",holiday:offset===2}),routeTemporal:()=>true});
vm.runInContext(mini+'\n'+quote+'\n'+patch,context);
const exec=code=>vm.runInContext(code,context);
const ui=exec('fareMini(byCod["515"],false)');
for(const t of ["R$ 5,90","R$ 2,95","R$ 6,03","R$ 3,02"])assert(ui.includes(t),t);
assert(exec('fareMini(byCod["502"],false)').includes("Pagamento no terminal/tubo"));
assert(!exec('fareMini(byCod["502"],false)').includes("R$ 6,03"));
assert(exec('fareMini(byCod["AMEP-E32"],false)').includes("R$ 6,13"));
assert(exec('fareMini(byCod["TUR"],false)').includes("R$ 50,00"));
const leg=(code,metro,depart,free=false,stop="terminal")=>({p:{c:code,metro},depart,free,board:[stop]});
const q=legs=>context.routeFareQuote(legs);
for(const [day,fare,bank] of [[0,590,603],[1,295,302],[2,295,302]]){
  const x=q([leg("515",false,day*1440)]);
  assert.equal(x.transit.cents,fare);assert.equal(x.bank.cents,bank);assert.equal(x.cash.cents,fare);
}
const mixed=q([leg("515",false,0),leg("AMEP-E32",true,10)]);
assert.equal(mixed.transit.cents,1180);assert.equal(mixed.bank.cents,1216);assert.equal(mixed.cash.cents,1190);
const integrated=q([leg("515",false,0),leg("502",false,10,true)]);
assert.equal(integrated.transit.cents,590);assert.equal(integrated.transit.paid,1);assert.equal(integrated.transit.charges[1].value,0);
assert.equal(q([leg("515",false,0,false,"street")]).cash.cents,null);
assert.equal(q([leg("AMEP-E32",true,0),leg("AMEP-E32",true,10)]).transit.cents,590);
assert.equal(q([leg("FREE",true,0)]).transit.cents,0);
assert.equal(q([leg("TUR",false,0)]).transit.cents,5000);
console.log("PASS: urban four prices, holiday, metro, mixed, physical and temporal integration, unavailable payment, tourism");