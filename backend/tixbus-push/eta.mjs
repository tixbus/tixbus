// Same conservative projection criteria as the foreground GPS ETA.
// Only a real newer fix moving upstream toward the selected stop may alert.
const point=p=>Array.isArray(p)&&p.length===2&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&p[0]>=-25.95&&p[0]<=-25.05&&p[1]>=-49.85&&p[1]<=-48.85;
export function project(p,shape){
 let best=null,along=0;const k=111320*Math.cos(p[0]*Math.PI/180);
 for(let i=1;i<shape.length;i++){const a=shape[i-1],b=shape[i],x=(b[1]-a[1])*k,y=(b[0]-a[0])*110540,px=(p[1]-a[1])*k,py=(p[0]-a[0])*110540,len=Math.hypot(x,y);if(!len)continue;const t=Math.max(0,Math.min(1,(x*px+y*py)/(len*len))),off=Math.hypot(px-t*x,py-t*y);if(!best||off<best.off)best={off,pos:along+t*len};along+=len}
 return best;
}
export function normalizeRoutes(routes){
 if(!Array.isArray(routes)||!routes.length||routes.length>8)throw Error('routes');
 return routes.map(r=>{
  if(!point(r.stop)||!point(r.other)||!Array.isArray(r.shape)||r.shape.length<2||r.shape.length>3000||!r.shape.every(point)||![1,-1].includes(r.order))throw Error('geometry');
  const t=project(r.stop,r.shape),o=project(r.other,r.shape);
  if(!t||!o||t.off>75||o.off>75||Math.abs(o.pos-t.pos)<25||Math.abs(o.pos-t.pos)>3500)throw Error('projection');
  return {shape:r.shape,t,sign:Math.sign(o.pos-t.pos)*r.order};
 });
}
export function arrival(w,vehicles,now){
 const routes=w.routes;const results=[];
 for(const v of vehicles){
  if(v.line!==w.code||!v.previous||!point([v.lat,v.lon])||!point([v.previous.lat,v.previous.lon])||!/^\w{1,12}$/.test(v.id))continue;
  const ts=Date.parse(v.timestamp),dt=ts-Date.parse(v.previous.timestamp);
  if(!Number.isFinite(ts)||ts>now+10000||now-ts>180000||!Number.isFinite(dt)||dt<30000||dt>300000)continue;
  const choices=[];
  for(const r of routes){
   const a=project([v.previous.lat,v.previous.lon],r.shape),b=project([v.lat,v.lon],r.shape);if(!a||!b||a.off>70||b.off>70)continue;
   const movement=(b.pos-a.pos)*r.sign,remaining=(r.t.pos-b.pos)*r.sign,speed=movement/dt*3600;
   if(movement<45||speed<4||speed>75||remaining<35||remaining>4000)continue;
   const eta=ts+remaining/Math.min(40,speed)*3600;
   if(eta<=now+45000||eta>now+300000)continue;
   choices.push({eta,id:v.id,ts,remaining,score:a.off+b.off+r.t.off});
  }
  choices.sort((a,b)=>a.score-b.score);
  if(choices.length&&!choices.some(c=>c.score<choices[0].score+40&&Math.abs(c.eta-choices[0].eta)>120000))results.push(choices[0]);
 }
 return results.sort((a,b)=>a.eta-b.eta)[0]||null;
}
export function allowedEndpoint(value){
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash&&value.length<=2048&&(
  u.hostname==='fcm.googleapis.com'&&u.pathname.startsWith('/fcm/send/')||
  u.hostname==='updates.push.services.mozilla.com'&&u.pathname.startsWith('/wpush/')||
  (u.hostname==='web.push.apple.com'||u.hostname.endsWith('.push.apple.com')||u.hostname==='push.apple.com')&&u.pathname.length>2||
  u.hostname==='wns2-par02p.notify.windows.com'||u.hostname.endsWith('.notify.windows.com')
 )}catch{return false}
}

// A consultation follows one arrival, never the next bus on the same line.
export function watchDecision(w,vehicles,now){
 const previous=w.last_notice||{};
 if(previous.completed)return {action:'wait'};
 const a=arrival(w,previous.id?vehicles.filter(v=>v.id===previous.id):vehicles,now);
 if(!a)return previous.id&&now>=previous.eta-45000
  ?{action:'complete',marker:{...previous,completed:true}}:{action:'wait'};
 if(previous.id&&a.ts<=previous.ts)return {action:'wait'};
 const minutes=Math.ceil((a.eta-now)/60000);
 if(minutes<2||minutes>5)return {action:'wait'};
 if(previous.id&&previous.minutes<=minutes)return {action:'update',marker:{...previous,eta:a.eta,ts:a.ts}};
 return {action:'send',a,minutes,marker:{id:a.id,minutes,eta:a.eta,ts:a.ts}};
}
