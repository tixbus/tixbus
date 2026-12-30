import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const script=html.match(/<script id="tix-startup-script">([\s\S]*?)<\/script>/)[1];
const videoBytes=readFileSync(new URL('../tixbus-startup-v1.mp4',import.meta.url));

function boot({saveData=false,effectiveType='4g',reduced=false,search='',hidden=false,reject=false,throwPlay=false}={}){
 let now=0,next=0,playCalls=0,pauseCalls=0,loadCalls=0,removed=false;
 const queue=new Map;
 const setTimeout=(fn,ms)=>{const id=++next;queue.set(id,{at:now+ms,fn});return id};
 const clearTimeout=id=>queue.delete(id);
 function tick(ms){const end=now+ms;while(true){const e=[...queue].filter(([,v])=>v.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!e)break;queue.delete(e[0]);now=e[1].at;e[1].fn()}now=end}
 function target(data={}){const events=new Map;return Object.assign(data,{addEventListener:(k,f)=>events.set(k,f),removeEventListener:k=>events.delete(k),emit:k=>events.get(k)?.()})}
 const video=target({src:'',muted:false,play(){playCalls++;if(throwPlay)throw Error('unsupported');return reject?Promise.reject(Error('blocked')):Promise.resolve()},pause(){pauseCalls++},load(){loadCalls++},removeAttribute(k){delete this[k]}});
 const overlay=target({hidden:true,style:{},classList:{add(v){overlay.fade=v}},remove(){removed=true}});
 const document=target({hidden,getElementById:id=>id==='tixStartup'?overlay:video});
 const window=target({matchMedia:()=>({matches:reduced})});
 vm.runInNewContext(script,{window,document,navigator:{connection:{saveData,effectiveType}},location:{search},URLSearchParams,setTimeout,clearTimeout,requestAnimationFrame:f=>setTimeout(f,16)});
 return {overlay,video,window,document,tick,get played(){return playCalls},get paused(){return pauseCalls},get released(){return loadCalls},get removed(){return removed}};
}
test('Small local MP4; readiness is independent of video playback and data initialization is unchanged',()=>{
 assert.equal(videoBytes.subarray(4,8).toString(),'ftyp');
 assert.ok(videoBytes.length<200000);
 assert.ok(html.indexOf('id="tix-startup-script"')<html.indexOf('<div id="app">'));
 assert.match(html,/buildStops\(\);renderList\(\);TixBusCalendar\.load\(\)\.then/);
 assert.match(html,/window\.TixBusHomeNearby\?\.\(\);window\.TixBusStartupReady\?\.\(\);setInterval/);
 assert.match(html,/window\.TixBusStartupReady\?\.\(\);console\.error\('TixBus: erro ao carregar dados'/);
});
test('Starts the silent local movie, releases it immediately when page is ready',()=>{
 const b=boot();assert.equal(b.played,1);assert.equal(b.video.muted,true);assert.equal(b.overlay.hidden,false);assert.equal(b.video.src,'./tixbus-startup-v1.mp4');
 b.window.TixBusStartupReady();b.tick(32);assert.equal(b.overlay.fade,'tix-startup-dismiss');assert.equal(b.paused,1);assert.equal(b.released,1);assert.equal(b.video.src,undefined);b.tick(140);assert.equal(b.removed,true);b.tick(4000);assert.equal(b.paused,1);
});
test('Video ends or fails, user dismisses, or deadline expires without blocking the page',()=>{
 for(const action of [b=>b.video.emit('ended'),b=>b.video.emit('error'),b=>b.overlay.emit('click'),b=>b.window.emit('pagehide'),b=>{b.document.hidden=true;b.document.emit('visibilitychange')},b=>b.tick(3500)]){
  const b=boot();action(b);b.tick(140);assert.equal(b.removed,true);assert.equal(b.paused,1);
 }
});
test('Does not download the movie for reduced motion, saver, slow network, deep link, or hidden tab',()=>{
 for(const opts of [{saveData:true},{effectiveType:'slow-2g'},{effectiveType:'2g'},{effectiveType:'3g'},{reduced:true},{search:'?linha=502'},{hidden:true}]){
  const b=boot(opts);assert.equal(b.played,0);assert.equal(b.removed,true);assert.equal(b.video.src,'');
 }
});
test('Autoplay rejection or synchronous failure cannot block the app',async()=>{
 for(const opts of [{reject:true},{throwPlay:true}]){
  const b=boot(opts);await Promise.resolve();b.tick(140);assert.equal(b.removed,true);
 }
});
