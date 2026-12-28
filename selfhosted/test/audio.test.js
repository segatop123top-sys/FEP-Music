import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readdirSync,readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {application,settings} from '../server/server.js';
function tone(freq=411,seconds=4,format='mp3'){
  const dir=mkdtempSync(join(tmpdir(),'fep-tone-')),path=join(dir,'tone.'+format);
  try{
    execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','sine=frequency='+freq+':duration='+seconds,
      '-metadata','title=DO_NOT_EXPORT',path]);
    return readFileSync(path);
  }finally{rmSync(dir,{recursive:true,force:true})}
}
const id=()=>randomBytes(32).toString('hex');
async function sandbox(t,opts={}){
  const folder=mkdtempSync(join(tmpdir(),'fep-test-'));
  const config=settings({PUBLIC_ORIGIN:'https://test.example',DATA_DIR:folder,...opts});
  let app,base;
  const start=async()=>{
    app=application(config);
    await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
    base='http://127.0.0.1:'+app.server.address().port;
  };
  const stop=async()=>await new Promise(r=>{app.server.close(r);app.server.closeAllConnections()});
  t.after(async()=>{if(app.server.listening)await stop();rmSync(folder,{recursive:true,force:true})});
  await start();
  const go=(url,options)=>fetch(base+url,options);
  const api=async(b,status=200,h={})=>{
    const r=await go('/api/library',{method:'POST',headers:{origin:config.origin,'Content-Type':'text/plain',...h},body:JSON.stringify(b)});
    const d=await r.json();assert.equal(r.status,status,b.op+' / '+b.action+' '+(d.error||''));return d;
  };
  const user=async()=>{const name=id(),proof=id();const {key,uploads}=await api({op:'register',name,proof});assert.equal(uploads,true);return {name,proof,key}};
  const m=(key,action,args={},status=200)=>api({key,op:'media',action,...args},status);
  const init=async(key,buf,params={},code=200)=>(await m(key,'init',{title:'Сон',artist:'Маяк',genre:'Indie',rights:true,size:buf.length,...params},code)).token;
  async function put(token,buf,status=200){
    const r=await go('/api/audio',{method:'PUT',body:buf,headers:{'Content-Type':'application/octet-stream',Authorization:'Bearer '+token}});
    const d=await r.json();assert.equal(r.status,status,'recording '+JSON.stringify(d));return d;
  }
  async function send(key,buf=tone(),status=200){return (await put(await init(key,buf),buf,status)).track}
  const role=key=>{const digest=app.db.sql.prepare('SELECT owner FROM library_keys WHERE digest=?');
    return crypto.subtle.digest('SHA-256',new TextEncoder().encode(key)).then(bytes=>{
      const {owner}=digest.get(Buffer.from(bytes).toString('hex'));
      app.db.sql.prepare('INSERT INTO roles(owner,moderator) VALUES(?,1)').run(owner);
    })
  };
  return {go,api,user,m,send,init,put,role,folder,start,stop,config};
}
test('Профиль, синхронизация, изоляция, прослушивание и повторный вход',async t=>{
  const {go,api,user,m,send,folder,stop,start}=await sandbox(t);
  const a=await user(),b=await user();
  const item=await send(a.key);
  assert.equal(item.state,'private');
  assert.equal(item.duration,4);
  const record=readFileSync(join(folder,'audio',item.id.slice(7)+'.mp3'));
  assert.ok(!record.includes('DO_NOT_EXPORT'));
  const id=item.id;
  assert.equal((await m(b.key,'mine')).tracks.length,0);
  for(const action of ['delete','play','publish','approve','withdraw'])await m(b.key,action,{id,rights:true},404);
  await api({op:'add',key:b.key,song:item},400);
  await api({op:'add',key:a.key,song:{...item,title:'Подмена'}});
  const list=await api({op:'createList',key:a.key,items:[item],title:'Моё'});
  assert.equal((await api({op:'list',key:a.key})).tracks[0].title,item.title);
  assert.equal((await api({op:'getList',key:a.key,id:list.id})).tracks[0].id,id);
  const token=(await m(a.key,'play',{id})).token;
  const get=(range)=>go('/api/stream/'+token,{headers:{Range:range}});
  const r=await get('bytes=200-399');
  assert.equal(r.status,206);assert.equal(r.headers.get('content-range'),'bytes 200-399/'+record.length);
  assert.deepEqual(Buffer.from(await r.arrayBuffer()),record.subarray(200,400));
  assert.deepEqual(Buffer.from(await (await get('bytes=-129')).arrayBuffer()),record.subarray(-129));
  for(const range of ['bytes=-','bytes=300-100','bytes=9999999-','bytes=4-7,8-9'])assert.equal((await get(range)).status,416);
  await api({op:'logout',key:a.key});
  assert.equal((await get('bytes=1-2')).status,404);
  await stop();await start();
  const key=(await api({op:'login',name:a.name,proof:a.proof})).key;
  assert.equal((await m(key,'mine')).tracks[0].id,id);
  await m(key,'delete',{id});
  assert.equal((await api({op:'getList',key,id:list.id})).tracks.length,0);
  assert.equal((await api({op:'list',key})).tracks.length,0);
  assert.deepEqual(readdirSync(join(folder,'audio')),[]);
});
test('Модерация, общий поиск, жалоба и снятие трека',async t=>{
  const {go,user,m,send,api,role}=await sandbox(t);
  const a=await user(),b=await user(),mod=await user();
  await role(mod.key);await role(a.key);
  const item=await send(a.key);
  const id=item.id,search=async()=> (await (await go('/api/search?src=upload&q='+encodeURIComponent('МАЯК сон'))).json()).tracks;
  await m(a.key,'publish',{id},400);await m(a.key,'publish',{id,rights:true});
  await m(b.key,'review',{},403);await m(b.key,'approve',{id},404);await m(a.key,'approve',{id},404);
  await m(b.key,'play',{id},404);
  assert.equal((await search()).length,0);
  assert.equal((await m(mod.key,'review')).tracks[0].id,id);
  const preview=await m(mod.key,'play',{id});
  await m(mod.key,'decline',{id,reason:'Проверь исполнителя'});
  assert.equal((await go('/api/stream/'+preview.token)).status,404);
  await m(a.key,'publish',{id,rights:true});await m(mod.key,'approve',{id});
  assert.equal((await search())[0].id,id);
  assert.equal((await search())[0].owner,undefined);
  await send(b.key,tone(),409);
  const x=await send(b.key,tone(616));
  const list=await api({op:'createList',key:b.key,items:[x],title:'Моё'});
  await m(b.key,'append',{id,list:list.id});await m(b.key,'append',{id,list:list.id},409);
  await api({op:'add',key:b.key,song:item});
  const url='/api/stream/'+(await m(b.key,'play',{id})).token;
  assert.equal((await go(url,{method:'HEAD'})).status,200);
  await m(b.key,'report',{id,reason:'Проверить авторство'});
  assert.equal((await m(mod.key,'review')).tracks[0].reports[0],'Проверить авторство');
  await m(mod.key,'hide',{id,reason:'Права не подтверждены'});
  assert.equal((await search()).length,0);assert.equal((await go(url)).status,404);
  assert.equal((await api({op:'getList',key:b.key,id:list.id})).tracks.length,1);
  assert.equal((await api({op:'list',key:b.key})).tracks.length,0);
  await m(a.key,'publish',{id,rights:true},404);
});
test('Ограничения, подделка формата, повторное использование разрешения, удаление аккаунта',async t=>{
  const {api,m,init,put,send,user,folder,go}=await sandbox(t,{TRACKS:'2',FILE_MIB:'1'});
  const a=await user();const data=tone();
  await init(a.key,data,{rights:false},400);await init(a.key,data,{size:1048577},413);
  await init(id(),data,{},401);
  const token=await init(a.key,data);
  await put(token,Buffer.alloc(data.length),422);await put(token,data,401);
  await send(a.key,tone(345,.6),422);await send(a.key,data);await send(a.key,data,409);
  await send(a.key,tone(509,3,'mp3'));await init(a.key,data,{},413);
  for(const url of ['/data/fep.sqlite','/.env','/server/server.js','/../.env','/android/secret/pass'])assert.equal((await go(url)).status,404);
  assert.equal((await go('/api/health',{headers:{Origin:'https://bad.example'}})).status,403);
  await api({op:'erase',key:a.key});await m(a.key,'mine',{},401);
  assert.deepEqual(readdirSync(join(folder,'audio')),[]);assert.deepEqual(readdirSync(join(folder,'work')),[]);
});
test('Чат, профиль, заявки в друзья и комнаты',async t=>{
  const {api,user}=await sandbox(t);const a=await user(),b=await user();
  const s=(key,action,fields={})=>api({op:'social',key,action,...fields});
  for(const [u,handle] of [[a,'миша'],[b,'маша']])await s(u.key,'save',{handle,nickname:handle,hue:2});
  await s(a.key,'ask',{handle:'маша'});await s(b.key,'accept',{handle:'миша'});
  await s(a.key,'say',{text:'Привет'});
  const feed=await s(b.key,'feed');
  assert.equal(feed.chat[0].body,'Привет');assert.equal(feed.pals[0].ok,1);
  const {code}=await s(a.key,'create',{title:'Вместе',listed:false});
  assert.equal((await s(b.key,'enter',{code})).title,'Вместе');
});
test('MP3, WAV, FLAC, M4A, Ogg и отказ при повреждённом файле',async t=>{
  const {send,user}=await sandbox(t,{EXTENDED_AUDIO:'1'});const {key}=await user();
  let n=310;
  for(const fmt of ['mp3','wav','flac','m4a','ogg']){
    const file=tone(++n,4,fmt);
    assert.equal((await send(key,file)).duration,4,fmt);
  }
  await send(key,Buffer.concat([Buffer.from('ID3'),Buffer.alloc(5000)]),422);
});
test('Конфигурация и профиль с cookie, защита от чужого источника',async t=>{
  const {api,go,user}=await sandbox(t);
  const a=await user();
  const r=await go('/api/library',{method:'POST',headers:{origin:'https://test.example','content-type':'text/plain'},body:JSON.stringify({op:'remember',key:a.key})});
  const cookie=r.headers.get('set-cookie').split(';')[0];
  const saved=await api({op:'resume'},200,{cookie});
  assert.equal(saved.uploads,true);
  await api({op:'media',action:'mine',key:saved.key},200,{cookie});
  await api({op:'media',action:'mine',key:saved.key},401);
  await api({op:'resume'},403,{cookie,origin:'https://other.example'});
  await api({op:'resume'},401,{cookie,origin:'https://segatop123top-sys.github.io'});
  assert.throws(()=>settings({PUBLIC_ORIGIN:'http://test.example'}));
  assert.throws(()=>settings({HOST:'0.0.0.0'}));
});
test('CODING-2 без FFmpeg принимает только последовательность целых кадров MP3',async t=>{
  const {send,user,folder}=await sandbox(t);const {key}=await user();
  const data=tone(711,33);
  await send(key,tone(444,3,'wav'),422);
  await send(key,data.subarray(0,-11),422);
  await send(key,Buffer.concat([data,Buffer.from('text')]),422);
  const x=await send(key,data);
  assert.equal(x.duration,33);
  const bytes=readFileSync(join(folder,'audio',x.id.slice(7)+'.mp3'));
  assert.equal(bytes[0],255);
  assert.ok(!bytes.includes('DO_NOT_EXPORT'));
});
