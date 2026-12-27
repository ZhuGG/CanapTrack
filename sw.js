const cacheName='canaptrack-1829dcc7e2bfee81',entries=["./","./style.css","./banques.js","./atelier.js","./canaptrack-192.png","./canaptrack-512.png","./manifest.webmanifest","./index.html"];
 self.addEventListener('install',e=>e.waitUntil((async()=>{
  const cache=await caches.open(cacheName);
  for(const name of entries){
   const url=new URL(name,self.registration.scope).href;
   let lastError;
   for(let i=0;i<2;i++){
    try{
     const res=await fetch(url,{cache:'no-store'});
     if(!res.ok)throw Error('Chargement impossible '+name);
     const data=await res.arrayBuffer();
     if(name==='./banques.js'&&data.byteLength!==17958737)throw Error('Banque incomplète');
     await cache.put(url,new Response(data,{headers:{'Content-Type':res.headers.get('Content-Type')}}));
     lastError=null;break;
    }catch(error){lastError=error}
   }
   if(lastError)throw lastError;
  }
 })()));
 self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const key of await caches.keys())if(key!==cacheName&&key.startsWith('canaptrack-'))await caches.delete(key);
  await self.clients.claim();
 })()));
 self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||!entries.some(name=>new URL(name,self.registration.scope).href===e.request.url))return;
  e.respondWith(caches.open(cacheName).then(async cache=>(await cache.match(e.request))||fetch(e.request)));
 });