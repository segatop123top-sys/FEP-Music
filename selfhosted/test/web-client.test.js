import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';

const site=new URL('../public/',import.meta.url);
const pages=new URL('../../',import.meta.url);
const github='segatop123top-sys.github.io';
const read=(dir,file)=>readFileSync(new URL(file,dir),'utf8').replaceAll('\r\n','\n');
const endpoint=read(site,'endpoint.js');

function client(hostname,{url,settings={},online=true}={}){
  const calls=[];
  const localStorage={
    getItem:key=>settings[key]??null,
    setItem:(key,value)=>{settings[key]=value}
  };
  const context={URL,AbortSignal,location:{hostname},navigator:{onLine:online},localStorage,
    async fetch(target,options){
      calls.push([target,options.cache,options.credentials,options.redirect]);
      if(!url)throw Error('unavailable');
      return Response.json({url});
    }
  };
  const api=vm.runInNewContext(endpoint+'\nEndpoint',context);
  return {api,calls,settings};
}

test('Pages reads the current server without cookies or cached redirects',async()=>{
  const url='https://updated.trycloudflare.com';
  const {api,calls}=client(github,{url,settings:{'fep-server-070':'https://manual.example'}});
  assert.equal(await api.resolve(false),url);
  assert.deepEqual(calls,[['./server.json','no-store','omit','error']]);
  const local=client('music.example',{url});
  assert.equal(await local.api.resolve(false),'');
  assert.deepEqual(local.calls,[]);
});

test('Returning users retain their original library and never retry login at another host',async()=>{
  const site='fep-music-online.woodsypansy256.chatgpt.site';
  const url='https://updated.trycloudflare.com';
  const original=client(github,{url,settings:{'fep-used6':'yes'}});
  assert.equal(await original.api.resolve(false),'https://'+site);
  assert.equal(original.api.classic,true);
  assert.deepEqual(original.calls,[]);
  const same=client(site,{url,settings:{'fep-remember6':'yes'}});
  assert.equal(await same.api.resolve(false),'');
  assert.equal(same.api.classic,true);
  assert.deepEqual(same.calls,[]);
  assert.equal(await client(site,{url}).api.resolve(false),url);
  const selected=client(site,{url,settings:{'fep-web-profile':'cloud'}});
  assert.equal(await selected.api.resolve(false),url);
  assert.equal(selected.calls[0][0],'https://'+github+'/FEP-Music/server.json');
  const fresh=client(github,{url});
  fresh.api.rememberStore();
  fresh.settings['fep-used6']='yes';
  assert.equal(await client(github,{url,settings:fresh.settings}).api.resolve(false),url);
});

test('Pages keeps the bundled fallback on missing or invalid discovery data',async()=>{
  const fallback=await client(github,{online:false}).api.resolve(false);
  assert.match(fallback,/^https:\/\//);
  for(const url of [undefined,'http://test.trycloudflare.com','https://bad.example','https://user@evil.trycloudflare.com','https://name.trycloudflare.com/path']){
    assert.equal(await client(github,{url}).api.resolve(false),fallback);
  }
});

test('Android prefers an explicitly selected host and remembers automatic discovery separately',async()=>{
  const host='fep-music-online.woodsypansy256.chatgpt.site';
  const url='https://current.trycloudflare.com';
  const auto=client(host,{url});
  assert.equal(await auto.api.resolve(true),url);
  assert.equal(auto.calls[0][0],'https://'+github+'/FEP-Music/server.json');
  assert.equal(await client(host,{settings:auto.settings,online:false}).api.resolve(true),url);
  const manual=client(host,{url,settings:{'fep-server-070':'https://manual.example'}});
  assert.equal(await manual.api.resolve(true),'https://manual.example');
  assert.deepEqual(manual.calls,[]);
});

test('Offline installation includes the whole interface and leaves live data out of the cache',async()=>{
  const scope='https://'+github+'/FEP-Music/';
  for(const dir of [site,pages]){
    if(dir===pages&&!existsSync(new URL('server.json',pages)))continue;
    const events={},files=[];
    const self={registration:{scope},skipWaiting(){},addEventListener(name,fn){events[name]=fn}};
    const caches={async open(){return {async addAll(requests){
      for(const req of requests){
        assert.ok(req.url.startsWith(scope));
        files.push(req.url.slice(scope.length));
      }
    }}}};
    vm.runInNewContext(read(dir,'sw.js'),{self,caches,URL,Request});
    let install;
    events.install({waitUntil(p){install=p}});
    await install;
    assert.equal(new Set(files).size,files.length);
    for(const file of files){
      assert.ok(existsSync(new URL(file,dir)),file);
      assert.doesNotMatch(file,/server\.json|update\.json|\.apk$|^api\//);
      if(file.startsWith('assets/fep-'))assert.deepEqual(readFileSync(new URL(file,dir)),readFileSync(new URL(file,site)));
    }
    const html=read(dir,'index.html');
    for(const [,file] of html.matchAll(/(?:src|href)="(?:\.\/)?([a-z-]+\.(?:js|css|webmanifest))"/g))assert.ok(files.includes(file),file);
    for(const name of ['bloom.webp','horizon.webp','pulse.webp','voice.webp','vinyl.webp','favorites.svg','queue.svg','search.svg','icon-192.png','icon-512.png']){
      assert.ok(files.includes('assets/fep-'+name),name);
    }
  }
});

test('Web updates and Search downloads stay separate from the official APK channel',()=>{
  const sites=[site];
  if(existsSync(new URL('server.json',pages)))sites.push(pages);
  for(const dir of sites){
    const web=JSON.parse(read(dir,'web-update.json'));
    assert.equal(web.versionName,'0.7.0');
    assert.equal(web.versionCode,9);
    assert.ok(read(dir,'updates.js').includes("fetch('./web-update.json'"));
    const html=read(dir,'index.html');
    for(const link of ['getAndroid','upAndroid'])assert.ok(html.includes('id="'+link+'"')&&
      html.split('id="'+link+'"')[1].split('>')[0].includes('href="./FEP-Music-0.7.0-search.apk"'));
    const legacy=JSON.parse(read(dir,'update.json'));
    assert.equal(legacy.versionName,dir===pages?'0.6.1':'0.7.0');
    const searchHash=read(dir,'FEP-Music-0.7.0-search.txt').split(' ')[0];
    for(const [file,expected] of [['FEP-Music.apk',legacy.sha256],['FEP-Music-0.7.0-search.apk',searchHash]]){
      const bytes=readFileSync(new URL(file,dir));
      assert.equal(createHash('sha256').update(bytes).digest('hex'),expected);
    }
    for(const file of ['endpoint.js','access.js','music.js','uploads.js','uploads.css','discovery.js','updates.js','rework.css','sw.js']){
      assert.equal(read(dir,file),read(site,file),file);
    }
  }
});
