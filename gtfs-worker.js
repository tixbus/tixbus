import {zipEntries,readEntry,csvRow,csvBatches} from './gtfs-zip.js';
const TABLES=['routes.txt','stops.txt','calendar.txt','calendar_dates.txt','trips.txt'];
const norm=v=>String(v??'').trim(),canon=v=>{v=norm(v).toUpperCase();return /^\d{1,3}$/.test(v)?v.padStart(3,'0'):v};
const COLS=['monday','tuesday','wednesday','thursday','friday','saturday','sunday'];
const date8=d=>d.toISOString().slice(0,10).replaceAll('-','');
// Never use a holiday / one-off service as the permanent weekday template.
export function representativeDays(date,cal,exc,official={}){
 const start=new Date(date+'T12:00:00Z'),out={},exceptionDates=new Set(exc.map(e=>e.date));
 if(cal.length){
  for(let i=0;i<35;i++){
   const d=new Date(start);d.setUTCDate(d.getUTCDate()+i);
   const n=d.getUTCDay(),k=n===0?'3':n===6?'2':'1',iso=d.toISOString().slice(0,10),key=date8(d),weekday=COLS[(n+6)%7];
   if(out[k]||official[iso]||exceptionDates.has(key)||!cal.some(c=>c.start_date<=key&&key<=c.end_date&&c[weekday]==='1'))continue;
   out[k]={date:key,weekday};
  }
 }else{
  // Some GTFS feeds use only calendar_dates. Require a service set that repeats
  // on at least two ordinary matching days before replacing a reusable table.
  const dates=new Map(),groups={};
  for(const e of exc){if(e.exception_type!=='1')continue;(dates.get(e.date)||dates.set(e.date,new Set()).get(e.date)).add(e.service_id)}
  for(let i=0;i<35;i++){
   const d=new Date(start);d.setUTCDate(d.getUTCDate()+i);const n=d.getUTCDay(),k=n===0?'3':n===6?'2':'1',iso=d.toISOString().slice(0,10),key=date8(d),ids=dates.get(key);
   if(official[iso]||!ids?.size)continue;
   const signature=JSON.stringify([...ids].sort()),m=groups[k]??=new Map(),v=m.get(signature)||{count:0,info:{date:key,weekday:COLS[(n+6)%7]}};
   v.count++;m.set(signature,v);
  }
  for(const [k,m] of Object.entries(groups)){const ranked=[...m.values()].sort((a,b)=>b.count-a.count);if(ranked[0].count>=2&&(!ranked[1]||ranked[0].count>ranked[1].count))out[k]=ranked[0].info}
 }
 return out;
}
async function table(z,name,required,optional=false){
 if(!z.has(name)){if(optional)return [];throw Error('missing_'+name)}
 const t=(await readEntry(z.get(name),15*1024*1024)).split(/\r?\n/).filter(Boolean),head=csvRow(t.shift()).map(x=>x.trim());
 if(!required.every(x=>head.includes(x)))throw Error('columns_'+name);
 return t.map(l=>{const v=csvRow(l);if(v.length!==head.length)throw Error('csv_'+name);return Object.fromEntries(head.map((x,i)=>[x,v[i]]))});
}
function matchDist(a,b){return Math.hypot((a[0]-b[0])*111000,(a[1]-b[1])*100000)}
function point(lat,lon){lat=Number(lat);lon=Number(lon);return Number.isFinite(lat)&&Number.isFinite(lon)&&lat>-25.95&&lat<-25.05&&lon>-49.85&&lon<-48.85?[lat,lon]:null}
function time(v){const m=norm(v).match(/^(\d{1,2}):([0-5]\d)(?::[0-5]\d)?$/);return m&&+m[1]<48?m[1].padStart(2,'0')+':'+m[2]:null}
export async function buildPatch(bytes,base,date,official={}){
 const z=zipEntries(bytes),[lines,shapes,stops,times]=base,known=new Map(lines.filter(l=>!l.METRO).map(l=>[l.COD,l]));
 const rs=await table(z,'routes.txt',['route_id']),ss=await table(z,'stops.txt',['stop_id','stop_lat','stop_lon','stop_name']),cal=await table(z,'calendar.txt',['service_id','start_date','end_date',...COLS],true),exc=await table(z,'calendar_dates.txt',['service_id','date','exception_type'],true),ts=await table(z,'trips.txt',['route_id','trip_id','service_id']);
 const route=new Map(rs.map(r=>[r.route_id,canon(r.route_short_name||r.route_id)])),stop=new Map(),coords=new Map(),amb=new Set();
 const validPts=new Set(Object.values(stops).flatMap(v=>v.map(s=>s[0])));
 for(const s of ss){const code=norm(s.stop_code||s.stop_id);if(!code)continue;const p=point(s.stop_lat,s.stop_lon);if(!p)continue;stop.set(s.stop_id,code);if(coords.has(code)&&matchDist(coords.get(code),p)>8)amb.add(code);else if(!coords.has(code))coords.set(code,p)}
 const days=representativeDays(date,cal,exc,official),services=new Map();
 for(const c of cal){const set=services.get(c.service_id)||new Set();for(const [day,info] of Object.entries(days))if(c.start_date<=info.date&&info.date<=c.end_date&&c[info.weekday]==='1')set.add(day);services.set(c.service_id,set)}
 for(const e of exc){const set=services.get(e.service_id)||new Set();for(const [day,info] of Object.entries(days))if(e.date===info.date){if(e.exception_type==='1')set.add(day);else if(e.exception_type==='2')set.delete(day)}services.set(e.service_id,set)}
 if(![...services.values()].some(s=>s.size))throw Error('calendar_inactive');
 const patterns=new Map(),names=new Map();
 for(const [code,rows] of Object.entries(stops)){if(!known.has(code))continue;const groups=new Map(),n=new Map();for(const s of rows){n.set(s[0],s[1]);const k=s[5]+'|'+s[7];if(!groups.has(k))groups.set(k,[]);groups.get(k).push(s)}names.set(code,n);const m=new Map();for(const r of groups.values()){const a=r.slice().sort((a,b)=>+a[4]-+b[4]);const k=a.map(s=>s[0]).join(',');if(a.length>=2)m.set(k,a)}patterns.set(code,m)}
 const trips=new Map(),stats=new Map(),shapeCandidates=new Map(),processed=new Set();
 const stat=(code,day)=>{const k=code+'|'+day;let o=stats.get(k);if(!o){o={code,day,total:0,matched:0,rows:[]};stats.set(k,o)}return o};
 for(const t of ts){const code=route.get(t.route_id),active=[...(services.get(t.service_id)||[])];if(!known.has(code)||!patterns.get(code)?.size||!active.length)continue;if(trips.has(t.trip_id))throw Error('duplicate_trip');trips.set(t.trip_id,{code,days:active,shape:t.shape_id});for(const day of active)stat(code,day).total++}
 if(!trips.size)throw Error('no_compatible_routes');
 // Only full, exactly ordered patterns can replace a line/day timetable. Old
 // directions and station kinds are never guessed, nor are new lines exposed
 // without their own validated path and stops.
 let current=null,rows=[],head=null,idx={};let totalRows=0;
 function flush(){
  if(current===null)return;
  const t=trips.get(current);if(!t){rows=[];return}
  if(processed.has(current))throw Error('noncontiguous_trip');processed.add(current);
  rows.sort((a,b)=>a.seq-b.seq);
  const seq=rows.map(x=>x.code).join(','),pattern=patterns.get(t.code)?.get(seq);
  if(pattern&&rows.length>=2&&rows.every((r,i)=>r.code&&(!i||r.seq>rows[i-1].seq))){
   const timed=rows.filter(r=>r.when);
   if(timed.length&&timed.every((x,i)=>!i||x.when>=timed[i-1].when)){
    for(const day of t.days){const st=stat(t.code,day);st.matched++;for(const r of timed)st.rows.push([r.when,names.get(t.code).get(r.code)||r.code,day,r.code,'GTFS-'+current]);totalRows+=timed.length}
    if(totalRows>1500000)throw Error('too_many_times');
    if(t.shape&&shapes[t.code]?.[t.shape])shapeCandidates.set(String(t.shape),t.code);
   }
  }
  rows=[];
 }
 for await(const batch of csvBatches(z.get('stop_times.txt')))for(const row of batch){
  if(!head){head=row.map((x,i)=>i===0?x.replace(/^\uFEFF/,''):x);for(const k of ['trip_id','stop_id','stop_sequence','arrival_time','departure_time']){idx[k]=head.indexOf(k);if(idx[k]<0)throw Error('stop_time_columns')}continue}
  const id=row[idx.trip_id];if(id!==current){flush();current=id}
  if(!trips.has(id))continue;
  const c=stop.get(row[idx.stop_id])||'',seq=Number(row[idx.stop_sequence]);
  if(!Number.isFinite(seq)||rows.length>500)throw Error('invalid_sequence');
  rows.push({seq,code:c,when:time(row[idx.departure_time]||row[idx.arrival_time])});
 }flush();
 const updates={},touched=new Set();
 for(const s of stats.values()){
  // Do not remove full existing schedules if a new source has partial trips.
  if(s.total===0||s.matched!==s.total||!s.rows.length)continue;
  const old=(times[s.code]||[]).filter(t=>t[2]===s.day),anchors=new Set(old.map(t=>t[3])),newAnchors=new Set(s.rows.map(t=>t[3]));
  if([...anchors].some(id=>!newAnchors.has(id))||s.rows.length<old.length*.5)continue;
  (updates[s.code]??={})[s.day]=s.rows.sort((a,b)=>a[0].localeCompare(b[0]));touched.add(s.code)
 }
 // Use only unique matching stop codes with small, platform-preserving corrections.
 const pointUpdates={};
 for(const v of Object.values(stops))for(const s of v){
  const p=coords.get(s[0]);if(p&&validPts.has(s[0])&&!amb.has(s[0])&&matchDist([s[2],s[3]],p)<=25)pointUpdates[s[0]]=p
 }
 // Refresh geometry only when a trip links the same shape ID to an exact
 // existing pattern, and endpoints agree with the established trajectory.
 const shapeUpdates={},shapeMap=new Map();
 if(z.has('shapes.txt')&&shapeCandidates.size){
  let h=null,ix={};
  for await(const batch of csvBatches(z.get('shapes.txt')))for(const row of batch){
    if(!h){h=row.map((x,i)=>i?x:x.replace(/^\uFEFF/,''));for(const k of ['shape_id','shape_pt_lat','shape_pt_lon','shape_pt_sequence']){ix[k]=h.indexOf(k);if(ix[k]<0)throw Error('shape_columns')}continue}
    const id=row[ix.shape_id];if(!shapeCandidates.has(id))continue;
    const p=point(row[ix.shape_pt_lat],row[ix.shape_pt_lon]),seq=+row[ix.shape_pt_sequence];
    if(!p||!Number.isFinite(seq))continue;
    (shapeMap.get(id)||shapeMap.set(id,[]).get(id)).push([seq,p]);
  }
  for(const [id,pts] of shapeMap){
    const code=shapeCandidates.get(id),previous=shapes[code][id],p=pts.sort((a,b)=>a[0]-b[0]).map(x=>x[1]);
    if(p.length<2||matchDist(p[0],previous[0])>250||matchDist(p.at(-1),previous.at(-1))>250)continue;
    (shapeUpdates[code]??={})[id]=p;
  }
 }
 return {updates,pointUpdates,shapeUpdates,updatedCodes:[...touched],stats:{matchedLines:touched.size,matchedDays:Object.values(updates).reduce((n,v)=>n+Object.keys(v).length,0),knownRoutes:patterns.size,matchedStops:Object.keys(pointUpdates).length,matchedShapes:Object.values(shapeUpdates).reduce((n,v)=>n+Object.keys(v).length,0),unmatchedTrips:[...stats.values()].reduce((n,v)=>n+v.total-v.matched,0)}};
}
if(typeof self!=='undefined'&&typeof self.postMessage==='function')self.onmessage=async ({data})=>{
 try{
  const r=await fetch(data.url,{cache:'force-cache',credentials:'omit',signal:AbortSignal.timeout(60000)});
  if(!r.ok)throw Error('download_failed');const bytes=new Uint8Array(await r.arrayBuffer());
  if(bytes.length>30*1024*1024)throw Error('archive_size');
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  if(hash!==data.version)throw Error('archive_hash');
  const patch=await buildPatch(bytes,data.base,data.date,data.official);
  self.postMessage({ok:true,patch});
 }catch(e){self.postMessage({ok:false,status:String(e?.message||'invalid_dataset').slice(0,80)})}
};
