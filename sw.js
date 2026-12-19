const VERSION='fw-2.0.0';
const ASSETS=['./','index.html','manifest.webmanifest','icon.svg'];

self.addEventListener('install',e=>{
  e.waitUntil(caches.open(VERSION).then(c=>c.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate',e=>{
  e.waitUntil(
    caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==VERSION).map(k=>caches.delete(k))))
      .then(()=>self.clients.claim())
  );
});

self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET'||!req.url.startsWith('http'))return; // data:, blob: etc. nicht anfassen
  e.respondWith((async()=>{
    const cached=await caches.match(req);
    if(cached)return cached;
    try{
      const res=await fetch(req);
      if(res&&res.ok&&new URL(req.url).origin===location.origin){
        const c=await caches.open(VERSION);c.put(req,res.clone());
      }
      return res;
    }catch(err){
      const fb=await caches.match('index.html');
      return fb||new Response('Offline',{status:503,headers:{'Content-Type':'text/plain'}});
    }
  })());
});
