const CACHE='asobu-yasumu-v3-35-3-individual-usage';
const FILES=['./','./index.html','./parent.html','./style.css?v=3.35.3','./app.js?v=3.35.3','./parent-identities.js?v=3.35.3','./firebase-config.js','./pokedex-data.js','./evolution-data.js','./release-notes.js?v=3.35.3','./feedback.js?v=3.35.3','./pause-timing.js?v=3.35.3','./cycle-policy.js?v=3.35.3','./video-cycle-policy.js?v=3.35.3','./early-resume-policy.js?v=3.35.3','./evolution-recovery.js?v=3.35.3','./pokemon-release-policy.js?v=3.35.3','./pokedex-link-policy.js?v=3.35.3','./retro-policy.js?v=3.35.3','./backup-data.js?v=3.35.3','./google-home-ui.js?v=3.35.3','./google-home-monitor.js?v=3.35.3','./google-home-policy.js?v=3.35.3','./manifest.webmanifest','./icon-192.png','./icon-512.png','./manifest.webmanifest?v=3.35.3','./parent.webmanifest?v=3.35.3','./parent.webmanifest','./icon-kid-v3251-180.png','./icon-kid-v3251-192.png','./icon-kid-v3251-512.png','./icon-parent-v3251-180.png','./icon-parent-v3251-192.png','./icon-parent-v3251-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('asobu-yasumu')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==self.location.origin)return;
  if(e.request.mode==='navigate'||u.pathname.endsWith('firebase-config.js')){e.respondWith(fetch(e.request).catch(()=>caches.match(e.request)));return}
  e.respondWith(fetch(e.request).then(r=>{if(r.ok){const c=r.clone();caches.open(CACHE).then(cache=>cache.put(e.request,c)).catch(()=>{})}return r}).catch(()=>caches.match(e.request)));
});

// v3.5: フォアグラウンドで表示したシステム通知をタップするとアプリを開く。
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(
  self.clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>{
    const existing=list.find(client=>client.url.startsWith(self.registration.scope)&&'focus' in client);
    return existing?existing.focus():self.clients.openWindow('./');
  })
);});
