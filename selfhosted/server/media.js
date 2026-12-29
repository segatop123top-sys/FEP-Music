import {mp3} from './mp3.js';
import {randomBytes} from 'node:crypto';
import {createReadStream,createWriteStream,statfsSync,renameSync,rmSync,openSync,fsyncSync,closeSync} from 'node:fs';
import {join} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {transaction} from './storage.js';
import {bad,encode,mib,maxSeconds} from './encoding.js';
import {reply} from './catalog.js';

const random=n=>randomBytes(n).toString('hex');
const check=(val,n)=>typeof val==='string'?val.normalize('NFKC').replace(/[\p{Cc}\p{Cf}<>]/gu,' ').replace(/\s+/gu,' ').trim().slice(0,n):'';
const normalize=s=>s.toLowerCase().replace(/ё/g,'е').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const statement=(table,uid,sql)=>sql.prepare('SELECT * FROM '+table+' WHERE id=?').get(uid);
const song=t=>({id:'upload:'+t.id,source:'upload',artist:t.artist,title:t.title,genre:t.genre,duration:t.duration,cover:'',url:''});
const editable=t=>({...song(t),size:t.size,state:t.state,notice:t.notice,created:t.created});
function sync(path,mode){const fd=openSync(path,mode);try{fsyncSync(fd)}finally{closeSync(fd)}}

export function mediaStore(db,limits){
  const {sql,temp,file}=db;
  const convert=limits.extended?encode:mp3;
  const {maxBytes,userBytes,totalBytes,freeBytes,maxTracks,parallel,verifyForUploads}=limits;
  const uploads=new Map(),plays=new Map(),busy=new Set();
  const find=id=>statement('media',id,sql);
  const roles=owner=>sql.prepare('SELECT * FROM roles WHERE owner=?').get(owner)||{};
  const moderator=owner=>roles(owner).moderator===1;
  const verified=owner=>!!sql.prepare('SELECT 1 FROM verified_mail WHERE owner=?').get(owner);
  function auth(session){
    return sql.prepare('SELECT owner FROM library_keys WHERE digest=? AND expires_ms>?').get(session,Date.now())?.owner;
  }
  function readable(t,owner,review=false){
    return t&&(t.owner===owner||t.state==='public'||(review&&t.state==='pending'&&moderator(owner)));
  }
  function persist(raw,owner){
    const t=find(String(raw?.id||'').slice(7));
    return raw?.source==='upload'&&readable(t,owner)&&'upload:'+t.id===raw.id?song(t):null;
  }
  function prune(){
    const now=Date.now();
    for(const map of [uploads,plays])for(const [k,v] of map)if(v.until<=now)map.delete(k);
  }
  const problem=(error,status=400)=>reply({error},status);
  function mine(owner){
    const all=sql.prepare('SELECT * FROM media WHERE owner=? ORDER BY created DESC').all(owner);
    return reply({tracks:all.map(editable),used:all.reduce((a,t)=>a+t.size,0),limit:userBytes,extended:limits.extended,
      maxBytes,maxSeconds,maxTracks,moderator:moderator(owner),suspended:!!roles(owner).suspended,needMail:verifyForUploads&&!verified(owner)});
  }
  function catalog(query,start){
    const words=normalize(check(query,100)).split(' ').filter(Boolean).slice(0,12);
    const where=words.map(()=>' AND instr(search,?)>0').join('');
    const list=sql.prepare("SELECT * FROM media WHERE state='public'"+where+" ORDER BY published DESC,id LIMIT 19 OFFSET ?").all(...words,start);
    return reply({tracks:list.slice(0,18).map(song),more:list.length>18});
  }
  function room(owner,extra=0){
    const used=sql.prepare('SELECT count(*) n,coalesce(sum(size),0) bytes FROM media WHERE owner=?').get(owner);
    if(used.n>=maxTracks||used.bytes+extra>userBytes||used.bytes>=userBytes)throw bad('quota',413);
    const total=sql.prepare('SELECT coalesce(sum(size),0) bytes FROM media').get().bytes;
    const disk=statfsSync(temp);
    if(total+extra>totalBytes||total>=totalBytes||disk.bavail*disk.bsize<freeBytes+(extra?0:maxBytes+23*mib))throw bad('space',507);
  }
  function control(owner,b,session){
    const {action}=b;
    prune();
    if(action==='mine')return mine(owner);
    if(action==='init'){
      const title=check(b.title,110),artist=check(b.artist,90),genre=check(b.genre,40);
      if(!title||!artist||!normalize(title)||!normalize(artist)||b.rights!==true)return problem('fields');
      if(!Number.isSafeInteger(b.size)||b.size<256||b.size>maxBytes)return problem('size',413);
      if(roles(owner).suspended)return problem('suspended',403);
      if(verifyForUploads&&!verified(owner))return problem('mail-required',403);
      if(busy.has(owner)||uploads.size>150)return problem('busy',429);
      room(owner);
      for(const [k,v] of uploads)if(v.owner===owner)uploads.delete(k);
      const token=random(32);
      uploads.set(token,{title,artist,genre,size:b.size,owner,session,until:Date.now()+120000});
      return reply({token});
    }
    if(action==='review'){
      if(!moderator(owner))return problem('denied',403);
      const list=sql.prepare("SELECT * FROM media WHERE state IN ('pending','public') AND owner<>? AND (state='pending' OR EXISTS(SELECT 1 FROM flags WHERE id=media.id)) ORDER BY state='public' DESC, requested LIMIT 60").all(owner);
      const reasons=sql.prepare('SELECT reason FROM flags WHERE id=? ORDER BY stamp DESC LIMIT 10');
      return reply({tracks:list.map(t=>({...editable(t),reports:reasons.all(t.id).map(r=>r.reason)}))});
    }
    const uid=String(b.id||'').match(/^upload:([0-9a-f]{32})$/)?.[1];
    const t=uid&&find(uid);
    if(!t)return problem('missing',404);
    const own=t.owner===owner,mod=moderator(owner)&&!own;
    if(action==='play'){
      if(!readable(t,owner,true))return problem('missing',404);
      if(plays.size>=1200)return problem('busy',429);
      const token=random(32);
      plays.set(token,{id:t.id,owner,session,until:Date.now()+1800000});
      return reply({token});
    }
    if(action==='report'&&t.state==='public'&&!own){
      const reason=check(b.reason,300);
      if(reason.length<4)return problem('reason');
      sql.prepare('INSERT OR REPLACE INTO flags VALUES(?,?,?,?)').run(uid,owner,reason,Date.now());
      return reply({ok:true});
    }
    if(action==='append'&&readable(t,owner)){
      const row=sql.prepare('SELECT tracks FROM playlists WHERE id=? AND owner=?').get(String(b.list),owner);
      if(!row)return problem('missing',404);
      const a=JSON.parse(row.tracks);
      if(a.some(x=>x.id===b.id))return problem('duplicate',409);
      a.push(song(t));const body=JSON.stringify(a);
      if(a.length>100||Buffer.byteLength(body)>92000)return problem('long',413);
      sql.prepare('UPDATE playlists SET tracks=?,count=? WHERE id=? AND owner=?').run(body,a.length,b.list,owner);
      return reply({ok:true});
    }
    if(action==='delete'&&own){
      sql.prepare('DELETE FROM media WHERE id=? AND owner=?').run(uid,owner);db.reap();return reply({ok:true});
    }
    if(action==='publish'&&own&&['private','declined'].includes(t.state)){
      if(roles(owner).suspended)return problem('suspended',403);
      if(b.rights!==true)return problem('rights');
      if(sql.prepare("SELECT 1 FROM media WHERE fingerprint=? AND state='public'").get(t.fingerprint))return problem('published',409);
      sql.prepare("UPDATE media SET state='pending',requested=?,notice='' WHERE id=?").run(Date.now(),uid);
      return reply({ok:true});
    }
    if(action==='withdraw'&&own&&['pending','public'].includes(t.state)){
      const reported=sql.prepare('SELECT 1 FROM flags WHERE id=?').get(uid);
      sql.prepare("UPDATE media SET state=?,published=NULL,notice=? WHERE id=?").run(reported?'blocked':'private',reported?'Снято после жалобы.': '',uid);
      return reply({ok:true});
    }
    if(mod&&['approve','decline','hide','dismiss'].includes(action)){
      if(['approve','decline'].includes(action)?t.state!=='pending':t.state!=='public')return problem('changed',409);
      const reason=check(b.reason,220);
      if(['decline','hide'].includes(action)&&!reason)return problem('reason');
      if(action==='approve'&&sql.prepare("SELECT 1 FROM media WHERE fingerprint=? AND state='public'").get(t.fingerprint))return problem('published',409);
      if(action==='approve'&&roles(t.owner).suspended)return problem('suspended',403);
      transaction(sql,()=>{
        if(action!=='dismiss')sql.prepare('UPDATE media SET state=?,notice=?,published=? WHERE id=?')
         .run(({approve:'public',decline:'declined',hide:'blocked'})[action],action==='approve'?'':reason,action==='approve'?Date.now():null,uid);
        sql.prepare('DELETE FROM flags WHERE id=?').run(uid);
        sql.prepare('INSERT INTO actions(track,moderator,action,stamp) VALUES(?,?,?,?)').run(uid,owner,action,Date.now());
      });
      return reply({ok:true});
    }
    return problem('missing',404);
  }
  async function receive(req,res){
    const token=req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
    const p=uploads.get(token);uploads.delete(token);
    if(!p||p.until<Date.now()||auth(p.session)!==p.owner)throw bad('ticket',401);
    if(req.headers['content-type']!=='application/octet-stream')throw bad('format',415);
    if(+req.headers['content-length']!==p.size||p.size>maxBytes)throw bad('size',413);
    if(busy.size>=parallel||busy.has(p.owner))throw bad('busy',429);
    room(p.owner);
    busy.add(p.owner);
    const id=random(16),source=join(temp,id+'.source'),part=join(temp,id+'.part');
    const ctrl=new AbortController(),cancel=()=>ctrl.abort();
    res.once('close',cancel);
    try{
      await pipeline(req,createWriteStream(source,{flags:'wx',mode:0o600}),{signal:ctrl.signal});
      const {size,duration,fingerprint}=await convert(source,part,ctrl.signal);
      ctrl.signal.throwIfAborted();
      if(auth(p.session)!==p.owner||roles(p.owner).suspended)throw bad('credentials',401);
      if(sql.prepare('SELECT 1 FROM media WHERE owner=? AND fingerprint=?').get(p.owner,fingerprint))throw bad('duplicate',409);
      if(sql.prepare("SELECT 1 FROM media WHERE state='public' AND fingerprint=?").get(fingerprint))throw bad('published',409);
      room(p.owner,size);
      // Windows requires a writable handle to flush the completed file.
      sync(part,'r+');renameSync(part,file(id));
      try{
        // Node cannot flush a directory handle on Windows. Keep the directory barrier on Unix.
        if(process.platform!=='win32')sync(join(db.root,'audio'),'r');
        sql.prepare('INSERT INTO media(id,owner,title,artist,genre,search,fingerprint,size,duration,created) VALUES(?,?,?,?,?,?,?,?,?,?)')
          .run(id,p.owner,p.title,p.artist,p.genre,normalize(p.artist+' '+p.title+' '+p.genre),fingerprint,size,duration,Date.now());
      }catch(e){rmSync(file(id),{force:true});throw e}
      return reply({track:editable(find(id))});
    }finally{
      busy.delete(p.owner);res.off('close',cancel);
      for(const f of [source,part])rmSync(f,{force:true});
    }
  }
  function stream(req,res,token){
    const p=plays.get(token);
    if(!p||p.until<=Date.now()||auth(p.session)!==p.owner)throw bad('missing',404);
    const t=find(p.id);
    if(!readable(t,p.owner,true))throw bad('missing',404);
    const size=t.size,range=req.headers.range;
    let start=0,end=size-1;
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('Accept-Ranges','bytes');
    if(range){
      const r=/^bytes=(\d{0,12})-(\d{0,12})$/.exec(range);
      if(r){start=r[1]?Number(r[1]):Math.max(0,size-Number(r[2]));end=r[1]&&r[2]?Math.min(+r[2],size-1):size-1}
      if(!r||start>end||start>=size){
        res.writeHead(416,{'Content-Range':'bytes */'+size});res.end();return;
      }
      res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+size);
    }
    res.writeHead(range?206:200,{'Content-Type':'audio/mpeg','Content-Length':end-start+1});
    if(req.method==='HEAD')return res.end();
    return pipeline(createReadStream(file(p.id),{start,end}),res);
  }
  return {control,receive,stream,catalog,persist,prune};
}
