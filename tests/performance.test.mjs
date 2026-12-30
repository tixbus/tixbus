import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
const source=fs.readFileSync(new URL('../passenger-ui.js',import.meta.url),'utf8');
const fragment=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i+1);assert(i>=0&&j>i);return source.slice(i,j)};
let currentScroll,observer,calls=[],writes=0;
const boxes=n=>Array.from({length:n},(_,i)=>({dataset:{stop:String(i),dir:'Circular'},set innerHTML(v){this.value=v;writes++},get innerHTML(){return this.value},value:'—'}));
const scroll=(n)=>({boxes:boxes(n),isConnected:true,querySelectorAll(){return this.boxes},addEventListener(n,fn){this.focus=fn},removeEventListener(){this.focus=null}});
const trip={t:Array.from({length:48},(_,i)=>['m'+i])};
class IO{
 constructor(fn,opts){this.fn=fn;this.opts=opts;observer=this}
 observe(){}
 disconnect(){this.stopped=true}
 emit(entered=[],exited=[]){this.fn([...entered.map(target=>({target,isIntersecting:true})),...exited.map(target=>({target,isIntersecting:false}))])}
}
const ui={sheet:{classList:{contains:()=>true}},sb:{querySelector:()=>currentScroll}};
const ctx=vm.createContext({get:id=>ui[id],document:{hidden:false},IntersectionObserver:IO,
 cur:{l:{COD:'689'},tab:'r'},times:{'689':[[1]]},
 todayDay:()=>ctx.day,day:'1',hw:()=>{calls.push('hw');return 'interval'},
 diagramArrivalHtml:(code,stop,dir)=>{calls.push(['u',stop,dir]);return '04:27'},
 amepDiagramTimes:(r,p,s)=>{calls.push(['m',s[0]]);return '05:20'},
 amepRecord:()=>({}),amepSelectTrip:()=>trip,amepFallback:()=>trip,amepClock:()=>({day:'1'}),
 lineDiagramTab:()=>Array.from({length:116},(_,i)=>ctx.diagramArrivalHtml('689',String(i),'Circular')),
 amepRouteTab:()=>trip.t.map((s,i)=>i===trip.t.length-1?'Fim':ctx.amepDiagramTimes({},trip,s,{})),
 body:()=>{currentScroll=scroll(ctx.cur.l.METRO?48:116);return 'original body'},refreshDiagramArrivals:()=>{calls.push('original refresh')}
});
vm.runInContext(fragment(' function installHeadwayCache(){',' function init(){')+'\ninstallHeadwayCache();globalThis.observe=installDiagramOptimization();',ctx);
assert.equal(ctx.hw('689'),'interval');assert.equal(ctx.hw('689'),'interval');assert.equal(calls.filter(x=>x==='hw').length,1);
ctx.day='2';ctx.hw('689');assert.equal(calls.length,2);
ctx.times['689']=[];ctx.hw('689');assert.equal(calls.length,3);
calls=[];
assert.equal(ctx.lineDiagramTab().length,116);assert.equal(calls.length,0);
assert.equal(ctx.diagramArrivalHtml('689','2','Circular'),'04:27');assert.equal(calls.length,1);calls=[];
assert.equal(ctx.body(),'original body');assert.equal(observer.opts.root,currentScroll);
assert.equal(currentScroll.boxes.length,116);assert.equal(calls.length,0);
let a=currentScroll.boxes.slice(0,5);observer.emit(a);assert.equal(calls.length,5);assert.equal(a[0].innerHTML,'04:27');assert.equal(currentScroll.boxes[100].innerHTML,'—');
writes=0;calls=[];ctx.refreshDiagramArrivals();assert.equal(calls.length,5);assert.equal(writes,0);
const b=currentScroll.boxes.slice(-5);observer.emit(b,a);assert.equal(b.at(-1).innerHTML,'04:27');calls=[];ctx.refreshDiagramArrivals();assert(calls.every(c=>Number(c[1])>=111));assert.equal(calls.length,5);
ctx.document.hidden=true;calls=[];ctx.refreshDiagramArrivals();assert.equal(calls.length,0);
ctx.document.hidden=false;ctx.refreshDiagramArrivals();assert.equal(calls.length,5);
const old=observer;ctx.cur={l:{METRO:true,COD:'AMEP-123'},tab:'r',day:'1'};calls=[];
assert.equal(ctx.amepRouteTab().length,48);assert.equal(calls.length,0);ctx.body();assert(old.stopped);
observer.emit(currentScroll.boxes.slice(-4));assert.equal(calls.length,3);assert.equal(currentScroll.boxes.at(-1).innerHTML,'<span>Fim</span>');assert.equal(currentScroll.boxes.at(-2).innerHTML,'05:20');
old.emit(a);assert.equal(calls.length,3);
const focusBox=currentScroll.boxes[9];currentScroll.focus({target:{closest:()=>({querySelector:()=>focusBox})}});assert.equal(focusBox.innerHTML,'05:20');
ctx.cur.tab='h';ctx.observe();assert(observer.stopped);
const noIO=vm.createContext({hw:()=>'',times:{},todayDay:()=>1,body:()=>42,refreshDiagramArrivals:()=>43});
vm.runInContext(fragment(' function installHeadwayCache(){',' function init(){')+'\ninstallDiagramOptimization();',noIO);assert.equal(noIO.body(),42);assert.equal(noIO.refreshDiagramArrivals(),43);
// Verify the exact alert eligibility and geometry functions remain in use.
const now=Date.now(),lat=-25.45,lon=-49.25;
const all=[['s','Stop',lat,lon,1,'Centro','','p'],['n','Next',lat+.004,lon,2,'Centro','','p']];
const geometry={a:[[lat-.01,lon],[lat,lon],[lat+.004,lon]]};
const gc=vm.createContext({window:{},crypto:webcrypto,active:()=>true,cur:{l:{COD:'689',NOME:'Linha 689'},stop:'s',dir:'Centro',auto:true,day:1},todayDay:()=>1,me:[lat,lon],meAt:now,meAcc:20,Date,stops:{'689':all},shapes:{'689':geometry},dist:(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])*110540});
vm.runInContext(fragment(' function routeProjection(', ' async function syncRemote(){')+'\nglobalThis.target=remoteTarget;globalThis.projections=0;const oldProjection=routeProjection;routeProjection=(...args)=>{projections++;return oldProjection(...args)};',gc);
const first=gc.target();assert(first&&first.routes.length===1);assert.equal(gc.projections,2);assert.equal(gc.target(),first);assert.equal(gc.projections,2);
gc.me=[lat+.01,lon];assert.equal(gc.target(),null,'must recheck distance even for cached route');gc.me=[lat,lon];gc.meAt=now-190000;assert.equal(gc.target(),null,'stale GPS must remain ineligible');gc.meAt=now;gc.meAcc=90;assert.equal(gc.target(),null);gc.meAcc=20;gc.shapes['689']={...geometry};assert.notEqual(gc.target(),first);assert.equal(gc.projections,4);
console.log('Performance: 5 of 116 URBS cells per refresh; AMEP final stop, focus, scrolling, background and unsupported browsers; timetable cache invalidation; unchanged GPS alert eligibility.');
