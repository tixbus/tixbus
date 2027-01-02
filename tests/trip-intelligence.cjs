const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../trip-intelligence.js'),'utf8');
const engine=src.slice(src.indexOf('const TixTripEngine='),src.indexOf('let tixTripNoticeReg'));
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const routeProject=(a,u,v)=>{const dx=v[0]-u[0],dy=v[1]-u[1],t=Math.max(0,Math.min(1,((a[0]-u[0])*dx+(a[1]-u[1])*dy)/(dx*dx+dy*dy||1)));const q=[u[0]+dx*t,u[1]+dy*t];return {q,t,e:dist(a,q)}};
const E=new Function('dist','routeProject',engine+'return TixTripEngine')(dist,routeProject);
const rows=[0,200,400,600,800].map((x,i)=>[i,'Stop '+i,x,0]),g={p:{v:rows},b:0,a:4};
const trace=E.make(g,rows.map(s=>[s[2],s[3]])),state=E.state(trace);let t=0;
function feed(x,speed,phase,acc=8,y=0){t+=8000;return E.step(state,{a:[x,y],t,acc,speed},phase)}
assert.equal(feed(0,0,'board').board,undefined);assert.equal(feed(35,5,'board').board,undefined);assert.equal(feed(110,9,'board').board,true);
feed(210,9,'ride');feed(240,5,'ride');assert.equal(state.passed,1);
feed(420,9,'ride',100);assert.equal(state.passed,1);
feed(420,9,'ride');feed(450,5,'ride');assert.equal(state.passed,2);
feed(650,9,'ride',8,200);assert.equal(state.passed,2);
feed(650,9,'ride');feed(680,5,'ride');assert.equal(state.passed,3);
feed(800,0,'ride');assert.equal(feed(800,0,'ride').arrived,true);assert.equal(state.passed,4);assert.equal(feed(800,0,'ride').transfer,true);
const s2=E.state(trace);E.step(s2,{a:[100,0],acc:8,t:1000,speed:10},'board');assert.equal(E.step(s2,{a:[20,0],acc:8,t:2000,speed:10},'board').board,undefined);
console.log('GPS: boarding, stop countdown, signal loss, off-route and transfer checks passed.');
