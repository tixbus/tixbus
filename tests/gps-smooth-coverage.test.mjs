import assert from 'node:assert/strict';import vm from 'node:vm';import fs from 'node:fs';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const data=JSON.parse(html.match(/<script[^>]*id="data"[^>]*>(.*?)<\/script>/s)[1]);const part=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert(i>=0&&j>i);return html.slice(i,j)};
const t=Date.parse('2026-12-30T17:59:38Z'),clock=t+1000;
const ctx=vm.createContext({stops:data[2],shapes:data[1],Date:class extends Date{static now(){return clock}}});
vm.runInContext(part('function project(','function predict(')+part('const directionModelCache=','function precomputeVehicleDirections(')+part('const BUS_ESTIMATE_MS=','function liveBusIcon(')+'\nglobalThis.api={directionModel,vehicleTravelDirection,estimateBusTravel,estimatedBusPoint,busPath,busPathPoint};',ctx);
const a=ctx.api,fix=(xy,ms,line='863')=>({id:'TEST01',line,lat:xy[0],lon:xy[1],timestamp:new Date(t+ms).toISOString()});
const v=fix([-25.436458,-49.274158],0),p=fix([-25.433246,-49.272628],-185000);
const line=data[0].find(x=>x.COD==='863'),model=a.directionModel('863',line);
const routeSet=Object.values(data[1]['863']);
const plan=a.estimateBusTravel(v,[p,v],routeSet,'Água Verde',model,data[2]['863']);
assert(plan&&!plan.stationary,'real Água Verde geometry: prior observation 72m off its current variant; current GPS only 1m off');
assert(a.estimatedBusPoint(plan,t+30000).distance>50);
assert(a.estimatedBusPoint(plan,t+165000).distance>(a.estimatedBusPoint(plan,t+145000).distance),'motion remains active across the former early freeze');
assert.equal(a.estimatedBusPoint(plan,t+245000).paused,true);
for(const code of ['503','220','515','541','464','020']){
 const variants=Object.values(data[1][code]),shape=variants.sort((a,b)=>b.length-a.length)[0],path=a.busPath(shape);let moved=0;
 for(let pos=450;pos<Math.min(path.length-500,2700);pos+=400){
  const prior=fix(a.busPathPoint(path,pos-180,1).xy,-90000,code),latest=fix(a.busPathPoint(path,pos,1).xy,0,code);
  const q=a.estimateBusTravel(latest,[prior,latest],[shape]);
  if(q&&a.estimatedBusPoint(q,t+60000)?.distance>20)moved++;
 }
 assert(moved>=2,'motion on '+code);
}
const noHistory=a.estimateBusTravel(v,[v],routeSet,'Água Verde',model);assert.equal(noHistory,null,'no guessed velocity from a single position');
const same=[fix([v.lat,v.lon],-240000),fix([v.lat,v.lon],-120000),v];
assert(a.estimateBusTravel(v,same,routeSet,'Água Verde',model).stationary,'three timestamped official observations stop animation');
// Camera follow should not move the map every frame, nor force zoom to change.
let time=t,panCount=0,pixel=10;
const f={context:{},line:'863',id:'TEST01',lastFrame:0};
const cc=vm.createContext({Date:class extends Date{static now(){return time}},arrivalFollow:f,cur:f.context,liveMapActive:()=>true,arrivalFocusPanelBusy:false,$:()=>({classList:{contains:()=>false}}),validFeed:()=>true,validVehicle:()=>true,lineMapSpace:()=>({w:100,visible:100}),map:{latLngToContainerPoint:()=>({x:50+pixel,y:50}),panBy:()=>{panCount++}}});
vm.runInContext(part('function followArrivalVehicleFrame(','function syncArrivalFollow(')+'\nglobalThis.follow=followArrivalVehicleFrame;',cc);
const rec={marker:{getLatLng:()=>({lat:v.lat,lng:v.lon})}};
cc.follow(v,rec);assert.equal(panCount,0,'dead zone prevents jitter');
pixel=30;time+=80;cc.follow(v,rec);assert.equal(panCount,0,'no camera update every frame');
time+=450;cc.follow(v,rec);assert.equal(panCount,1);
time+=80;cc.follow(v,rec);assert.equal(panCount,1);
cc.follow(v,rec,true);assert.equal(panCount,2,'official GPS correction still has priority');
assert.doesNotMatch(part('function precomputeVehicleDirections(','// Public direction'),/vehicleTravelDirection\(/,'do not calculate hundreds of hidden route models during map rendering');
assert.match(part('function precomputeVehicleDirections(','// Public direction'),/rememberVehicleFixes/,'still retain all buses’ actual history');
console.log('Smooth movement: real geometry of 7 lines, older fixes, 3-poll stationary rule, no guessed direction, camera throttling and background history validated.');
