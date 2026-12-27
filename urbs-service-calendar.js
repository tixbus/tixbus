/* URBS operational calendar. Dates are Curitiba civil dates, not device timezone.
   The JSON is updated independently of the app by verified official notices. */
(function(root){
'use strict';
const seed={
  "schema": 1,
  "dates": {
    "2026-12-24": {"day":"2","label":"Véspera de Natal","lines":{"979":"1"},"source":"https://www.urbs.curitiba.pr.gov.br/portal/saiba-como-vao-funcionar-os-servicos-da-urbs-durante-o-periodo-de-natal-e-ano-novo/","published":"2026-12-18"},
    "2026-12-25": {"day":"3","label":"Natal","holiday":true,"source":"https://www.urbs.curitiba.pr.gov.br/portal/saiba-como-vao-funcionar-os-servicos-da-urbs-durante-o-periodo-de-natal-e-ano-novo/","published":"2026-12-18"},
    "2026-12-31": {"day":"2","label":"Véspera de Ano Novo","lines":{"979":"1"},"source":"https://www.curitiba.pr.gov.br/noticias/saiba-como-vao-funcionar-os-servicos-da-prefeitura-de-curitiba-no-natal-e-ano-novo/86452","published":"2026-12-18"},
    "2027-01-01": {"day":"3","label":"Confraternização Universal","holiday":true,"source":"https://www.urbs.curitiba.pr.gov.br/portal/saiba-como-vao-funcionar-os-servicos-da-urbs-durante-o-periodo-de-natal-e-ano-novo/","published":"2026-12-18"}
  }
};
const zone='America/Sao_Paulo', formatter=new Intl.DateTimeFormat('en-US',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const validDay=d=>['1','2','3'].includes(d), datePattern=/^20\d{2}-\d{2}-\d{2}$/, key='tixbus-urbs-service-calendar-v1';
const names={'1':'Dia útil','2':'Sábado','3':'Domingo/feriado'};
let data=seed, minuteCache=null, rev=0, inflight;
function clock(date){
 const ts=date===undefined?Date.now():Number(date), bucket=Math.floor(ts/60000);
 if(date===undefined&&minuteCache?.bucket===bucket)return minuteCache.value;
 const p=Object.fromEntries(formatter.formatToParts(new Date(ts)).map(x=>[x.type,x.value]));
 const value={date:p.year+'-'+p.month+'-'+p.day,day:p.weekday==='Sat'?'2':p.weekday==='Sun'?'3':'1',minute:+p.hour*60+ +p.minute};
 if(date===undefined)minuteCache={bucket,value};return value;
}
function dateAt(offset=0,date){
 const c=clock(date);if(!offset)return c;
 const d=new Date(c.date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+offset);
 return clock(d);
}
function validate(raw){
 if(!raw||raw.schema!==1||!raw.dates||typeof raw.dates!=='object'||Array.isArray(raw.dates))return null;
 const dates={};
 for(const [date,x] of Object.entries(raw.dates)){
  if(!datePattern.test(date)||!x||typeof x.label!=='string'||!x.label.trim()||x.label.length>150||!datePattern.test(x.published||''))return null;
  const source=new URL(x.source);if(source.protocol!=='https:'||!['www.urbs.curitiba.pr.gov.br','urbs.curitiba.pr.gov.br','www.curitiba.pr.gov.br','curitiba.pr.gov.br','linhaturismo.curitiba.pr.gov.br'].includes(source.hostname))return null;
  const lines={};if(x.lines)for(const [code,d] of Object.entries(x.lines)){if(!/^[A-Z0-9]{1,8}$/.test(code)||!validDay(d))return null;lines[code]=d}
  if(x.day!==undefined&&!validDay(x.day)||x.day===undefined&&!Object.keys(lines).length)return null;
  dates[date]={...x,lines};
 }
 return {schema:1,dates};
}
function set(raw){try{const v=validate(raw);if(!v)return false;if(JSON.stringify(v)!==JSON.stringify(data)){data=v;rev++}return true}catch{return false}}
try{const saved=JSON.parse(root.localStorage?.getItem(key)||'null');if(saved)set(saved)}catch{}
function service(code='',offset=0,date,metro=false){
 const c=dateAt(offset,date),x=metro?null:data.dates[c.date],line=x?.lines?.[String(code)];
 const day=line||x?.day||c.day;
 return {...c,regular:c.day,day,official:!!x&&(!!line||validDay(x.day)),label:x?.label||'',source:x?.source||'',holiday:!!x?.holiday};
}
async function load(){
 if(inflight)return inflight;
 inflight=(async()=>{try{
  const r=await root.fetch('./urbs-service-days.json',{cache:'no-store',signal:AbortSignal.timeout(2500)});
  if(!r.ok)return false;const raw=await r.json();if(!set(raw))return false;
  try{root.localStorage?.setItem(key,JSON.stringify(data))}catch{}return true;
 }catch{return false}})();
 try{return await inflight}finally{inflight=null}
}
root.TixBusCalendar={clock,dateAt,service,names,load,set,revision:()=>rev,dates:()=>JSON.parse(JSON.stringify(data.dates))};
})(typeof window!=='undefined'?window:globalThis);
