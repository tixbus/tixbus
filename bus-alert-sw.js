// Notification clicks only. No network interception or offline caching.
self.addEventListener('notificationclick',event=>{
 const d=event.notification.data||{};event.notification.close();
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
