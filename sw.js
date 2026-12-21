const CACHE='asobu-yasumu-v3-46-0-quota-calendar-report';
const FILES=['./daily-quota-store.js?v=3.46.0','./daily-parent-start.js?v=3.46.0','./','./index.html','./parent.html','./style.css?v=3.46.0','./app.js?v=3.46.0','./timer-operations.js?v=3.46.0','./timer-policy.js?v=3.46.0','./pause-timing.js','./cycle-policy.js','./video-cycle-policy.js','./self-limit-policy.js','./self-limit-store.js','./self-limit-ui.js','./voice-timer-ui.js?v=3.46.0','./parent-identities.js?v=3.46.0','./firebase-config.js','./pokedex-data.js','./evolution-data.js','./release-notes.js?v=3.46.0','./feedback.js?v=3.46.0','./pause-timing.js?v=3.46.0','./cycle-policy.js?v=3.46.0','./video-cycle-policy.js?v=3.46.0','./early-resume-policy.js?v=3.46.0','./evolution-recovery.js?v=3.46.0','./pokemon-release-policy.js?v=3.46.0','./pokedex-link-policy.js?v=3.46.0','./retro-policy.js?v=3.46.0','./backup-data.js?v=3.46.0','./google-home-ui.js?v=3.46.0','./google-home-monitor.js?v=3.46.0','./google-home-policy.js?v=3.46.0','./manifest.webmanifest','./icon-192.png','./icon-512.png','./manifest.webmanifest?v=3.46.0','./parent.webmanifest?v=3.46.0','./parent.webmanifest','./icon-kid-v3251-180.png','./icon-kid-v3251-192.png','./icon-kid-v3251-512.png','./icon-parent-v3251-180.png','./icon-parent-v3251-192.png','./icon-parent-v3251-512.png'];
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
