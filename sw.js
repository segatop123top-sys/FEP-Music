const HOME=self.registration.scope;
const PREFIX='fep-music:'+HOME+':';
const NAME=PREFIX+'1ec6a1f9f1c47d';
const files=["assets/bold.ttf", "assets/ja.mp3", "assets/ja.svg", "assets/jb.mp3", "assets/jb.svg", "assets/orbit.mp3", "assets/orbit.svg", "assets/regular.ttf", "assets/sun.mp3", "assets/sun.webp", "icon-192.png", "icon-512.png", "index.html", "manifest.webmanifest", "lyrics.css", "lyrics.js", "updates.css", "updates.js", "music.css", "music.js"].map(f=>new URL(f,HOME).href);
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const cache=await caches.open(NAME);
  await cache.addAll(files.map(u=>new Request(u,{cache:'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const key of await caches.keys())if(key!==NAME&&key.startsWith(PREFIX))await caches.delete(key);
  await self.clients.claim();
})()));
async function serve(url,req){
  const res=await (await caches.open(NAME)).match(url);
  if(!res)return fetch(req);
  const bytes=req.headers.get('Range');
  if(!bytes||!url.endsWith('.mp3'))return res;
  const match=bytes.match(/^bytes=(\d*)-(\d*)$/);
  if(!match)return fetch(req);
  const blob=await res.blob(),total=blob.size;
  const start=match[1]?+match[1]:Math.max(0,total-(+match[2]));
  const last=match[1]&&match[2]?Math.min(+match[2],total-1):total-1;
  if(start>=total||last<start)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+total}});
  return new Response(blob.slice(start,last+1,'audio/mpeg'),{status:206,headers:{'Content-Type':'audio/mpeg','Content-Length':last-start+1,'Accept-Ranges':'bytes','Content-Range':'bytes '+start+'-'+last+'/'+total}});
}
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||!e.request.url.startsWith(HOME))return;
  const u=new URL(e.request.url);u.search='';u.hash='';
  const href=u.href===HOME?HOME+'index.html':u.href;
  if(files.includes(href))e.respondWith(serve(href,e.request));
});
