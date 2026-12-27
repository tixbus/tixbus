import assert from 'node:assert/strict';
import fs from 'node:fs';
import '../urbs-service-calendar.js';
import {representativeDays} from '../gtfs-worker.js';

const C=globalThis.TixBusCalendar;
const confirmed=JSON.parse(fs.readFileSync(new URL('../urbs-service-days.json',import.meta.url),'utf8'));
assert(C.set(confirmed));
const t=d=>new Date(d+'T12:00:00Z');
for(const [date,day] of Object.entries({'2026-12-23':'1','2026-12-24':'2','2026-12-25':'3','2026-12-26':'2','2026-12-27':'3','2026-12-28':'1','2026-12-30':'1','2026-12-31':'2','2027-01-01':'3','2027-01-02':'2','2027-01-03':'3','2027-01-04':'1'})){
 assert.equal(C.service('503',0,t(date)).day,day,date);
}
assert.equal(C.service('979',0,t('2026-12-24')).day,'1');
assert.equal(C.service('979',0,t('2026-12-31')).day,'1');
assert.equal(C.service('979',0,t('2026-12-25')).day,'3');
assert.equal(C.service('METRO',0,t('2026-12-24'),true).day,'1');
assert.equal(C.service('503',1,t('2026-12-24')).day,'3');
assert.equal(C.service('503',1,t('2026-12-31')).day,'3');
assert.equal(C.service('503',0,new Date('2026-12-25T02:59:00Z')).day,'2');
assert.equal(C.service('503',0,new Date('2026-12-25T03:00:00Z')).day,'3');
assert.equal(C.service('503',0,t('2027-12-24')).day,'1'); // never repeat an exception annually
assert.equal(C.service('503',0,t('2026-12-24')).holiday,false);
assert.equal(C.service('503',0,t('2026-12-25')).holiday,true);
assert(!C.set({schema:1,dates:{'2026-12-24':{day:'7',label:'bad',published:'2026-12-18',source:'https://www.urbs.curitiba.pr.gov.br/'}}}));
assert.equal(C.service('503',0,t('2026-12-24')).day,'2');
const cal=[{service_id:'regular',start_date:'20261201',end_date:'20270131',monday:'1',tuesday:'1',wednesday:'1',thursday:'1',friday:'1',saturday:'1',sunday:'1'}];
const days=representativeDays('2026-12-24',cal,[{date:'20261228',service_id:'regular',exception_type:'2'}],confirmed.dates);
assert.equal(days['1'].date,'20261229');assert.equal(days['2'].date,'20261226');assert.equal(days['3'].date,'20261227');
const onlyDates=[{date:'20261224',service_id:'special',exception_type:'1'},{date:'20261228',service_id:'regular',exception_type:'1'},{date:'20261229',service_id:'regular',exception_type:'1'}];
assert.equal(representativeDays('2026-12-24',[],onlyDates,confirmed.dates)['1'].date,'20261228');
assert.equal(representativeDays('2026-12-24',[],onlyDates.slice(0,1),confirmed.dates)['1'],undefined);
console.log('OK: calendar, Curitiba timezone, line exceptions, AMEP isolation, rollover and GTFS template protection');
