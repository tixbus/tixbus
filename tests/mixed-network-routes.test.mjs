import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const chunk=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert(i>=0&&j>i);return html.slice(i,j)};
const data=JSON.parse(html.match(/<script[^>]*id="amep-data"[^>]*>(.*?)<\/script>/s)[1]);
const byCod={};
for(const c of Object.keys(data.routes)) if(c!=='206')byCod['AMEP-'+c]={COD:'AMEP-'+c,AMEP_CODE:c,METRO:true};
byCod.urban={COD:'urban',CATEGORIA_SERVICO:'EXPRESSO'};
const e=data.routes.E32.p.find(p=>p.t.at(-1)[1].includes('BOQUEIRÃO'));
const end=e.t.at(-1),A=e.t[0].slice(2,4),B=[end[2]-.012,end[3]-.012];
const urban=[['u1','Terminal Boqueirão',end[2],end[3],0,'Sul','Plataforma','urban'],['u2','Destino',...B,1,'Sul','Estação tubo','urban']];
const ctx=vm.createContext({
 byCod,AMEP_BASE:data,amepRecord:l=>data.routes[l.AMEP_CODE],amepCode:l=>l.AMEP_CODE||l.COD,amepClean:s=>s,
 amepTripTitle:p=>p.n,lineSearchNorm:s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(),
 serviceDay:(c,off=0)=>({day:'1',regular:'1',holiday:false}),todayDay:()=> '1',nextDayCode:()=> '1',
 TixBusCalendar:{clock:()=>({date:'2026-12-22'}),revision:()=>1},nowMin:()=>420,madOn:()=>false,
 allStops:urban.map(s=>({id:s[0],name:s[1],lat:s[2],lng:s[3],type:s[6]})),transferStops:[],
 stops:{urban},kindOf:()=>true,isMad:()=>false,spdLine:()=>25,SPD:{},FD:1,window:{},displayStopName:s=>s,
 dist:(a,b)=>Math.hypot((a[0]-b[0])*110540,(a[1]-b[1])*100000),
 physicalTransferFree:(a,b)=>a[0]===b[0],mixedMadTransfer:()=>true,MAD_TRANSFER_MARGIN:30,
 times:{urban:Array.from({length:48},(_,i)=>[String(Math.floor(i/2)).padStart(2,'0')+':'+(i%2?'30':'00'),'','1','u1'])},
 toMin:s=>Number(s.split(':')[0])*60+Number(s.split(':')[1]),fc:()=>[],paysAtStop:()=>true,
 document:{getElementById:()=>({textContent:'{"patterns":{},"starts":{}}'})}
});
vm.runInContext(chunk('const FDS=', 'const itBtn=')+chunk('function amepDayType(', 'function amepSelectTrip(')+chunk('const amepDepIndex=', '// A passage')+chunk('const AMEP_FARES_2026=', 'function fareMini(')+ 'let CL=null;const nz=x=>String(x).normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").toLowerCase();const wmin=m=>Math.max(1,Math.ceil(m*1.3/80));'+chunk('function routeRapid(l)','const sn=s=>')+'\nglobalThis.api={build,near,raptor,rec,routeFareQuote,routeTransferGap,routeTemporal,routeNext,routeTerminalName,routeCode};',ctx);
const q=ctx.api,graph=q.build();
assert(graph.pats.filter(p=>p.metro).length>400,'real metropolitan timetable patterns are integrated');
const p=graph.pats.find(p=>p.c==='AMEP-E32'&&p.trip.i===e.i);
assert(p,'E32 actual airport-to-Boqueirão itinerary is in graph');
assert(q.routeNext(p,0,0,'1',420),'actual AMEP timetable queried');
const urbanP=graph.pats.find(p=>p.c==='urban');
assert.equal(q.routeTransferGap(p.v.at(-1),urban[0],p,urbanP).free,true);
const O=new Map(q.near(A,500).map(([c,x])=>[c,{origin:true,cost:0,sid:x.sid}]));
const D=new Map(q.near(B,500).map(([c,x])=>[c,{walkMin:0}]));
const results=q.raptor(O,D,A,B,420,'1',500,500);
const mixed=results.find(o=>o.l.pat.c==='urban'&&o.l.prev?.pat?.metro);
assert(mixed,'real E32 schedule connects to a sample URBS onward bus');
const r=q.rec(mixed,A,B);
assert.equal(r.quote.transit.cents,590);assert.equal(r.quote.bank.cents,613);assert.equal(r.quote.transit.paid,1);
const g=(p,board,alight,depart,free=false)=>({p,board,alight,b:0,a:p.v.length-1,depart,free});
const paid=q.routeFareQuote([g(p,p.v[0],p.v.at(-1),420),g(urbanP,urban[0],urban[1],480)]);
assert.equal(paid.transit.cents,1190);assert.equal(paid.cash.cents,1200);assert.equal(paid.bank.cents,1226);
const other=['x','Terminal Guadalupe (B06)',...end.slice(2,4),0,'','Plataforma'];
assert.equal(q.routeTransferGap(other,other,{metro:true,publicCode:'B06'},{metro:true,publicCode:'E01'}).free,false);
const a={metro:true,c:'AMEP-B06',publicCode:'B06',v:[other,other]},b={metro:true,c:'AMEP-E01',publicCode:'E01',v:[other,other]};
let legs=[g(a,other,other,420),g(b,other,other,500)];
assert.equal(q.routeFareQuote(legs).transit.cents,590);assert.equal(q.routeFareQuote(legs).cash.cents,1200);
legs[1].depart=571;assert.equal(q.routeFareQuote(legs).transit.cents,1180);
console.log('Unified route: '+graph.pats.filter(p=>p.metro).length+' actual AMEP patterns; mixed bus routing; confirmed physical transfer, temporal eligibility and payment method totals.');
