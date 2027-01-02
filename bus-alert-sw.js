// Notification worker only. No network interception or offline caching.
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('notificationclick',event=>{
 const d=event.notification.data||{};
 if(d.type==='TIXBUS_TRIP_PROGRESS'){event.waitUntil((async()=>{const clientsList=await self.clients.matchAll({type:'window',includeUncontrolled:true});const target=clientsList.find(c=>c.url.startsWith(self.registration.scope));if(target){await target.focus()}else{event.notification.close();await self.clients.openWindow(self.registration.scope)}})());return}
 event.notification.close();
 if(!/^[A-Z0-9]{3}$/.test(String(d.code||''))||!/^\d{1,12}$/.test(String(d.stopId||'')))return;
 event.waitUntil((async()=>{
  const clientsList=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const target=clientsList.find(c=>c.url.startsWith(self.registration.scope));
  if(target){await target.focus();target.postMessage({type:'TIXBUS_FOLLOW_BUS',...d});return}
  const url=new URL(self.registration.scope);url.searchParams.set('linha',d.code);url.searchParams.set('ponto',d.stopId);
  if(d.dir)url.searchParams.set('sentido',String(d.dir).slice(0,150));
  await self.clients.openWindow(url.href);
 })());
});

// Web Push is delivered even when no TixBus tab is open. Ignore expired
// predictions; short server TTL prevents late alerts after the bus passes.
self.addEventListener('push',event=>{
 let d;try{d=event.data.json()}catch{return}
 const now=Date.now();
 if(!d||!Number.isFinite(d.eta)||!Number.isFinite(d.expires)||d.expires<=now||d.eta<=now+30000||!Number.isInteger(d.minutes)||d.minutes<2||d.minutes>5||!(/^[A-Z0-9]{3}$/).test(String(d.code))||!(/^\d{1,12}$/).test(String(d.stopId)))return;
 event.waitUntil(self.registration.showNotification('Seu ônibus está próximo!',{body:String(d.body||'').slice(0,200),icon:'./icon-192.png',badge:'./favicon-32.png',tag:'tixbus-arrival-countdown',renotify:true,data:{code:d.code,stopId:d.stopId,dir:d.dir,eta:d.eta}}));
});
