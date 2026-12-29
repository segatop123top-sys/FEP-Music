/* FEP Music 0.7.0 • account transport and password-protected device profiles */
'use strict';
const MusicAccess=(()=>{
 const enc=new TextEncoder(),dec=new TextDecoder();
 const fail=reason=>{throw Error(reason)};
 const base64=bytes=>{
   const a=new Uint8Array(bytes);let str='';
   for(let p=0;p<a.length;p+=16384)str+=String.fromCharCode(...a.subarray(p,p+16384));
   return btoa(str);
 };
 const unpack=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
 const random=n=>crypto.getRandomValues(new Uint8Array(n));
 const hex=bytes=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
 function storage(fn){try{return fn()}catch(e){fail(e.name==='QuotaExceededError'?'disk':'storage')}}
 async function device(op,login,pass){
   if(!globalThis.crypto?.subtle)fail('crypto');
   const name=login.trim().normalize('NFKC').toLowerCase();
   const id=hex(await crypto.subtle.digest('SHA-256',enc.encode('FEP Music/device/v1/'+name)));
   const path='fep-device-1:'+id;
   const read=()=>storage(()=>localStorage.getItem(path));
   const create=op==='register';
   let previous=read();
   if(create&&previous)fail('deviceExists');
   if(!create&&!previous)fail('deviceMissing');
   let salt,record;
   try{record=previous?JSON.parse(previous):null;salt=record?unpack(record.salt):random(16)}
   catch{fail('damaged')}
   const material=await crypto.subtle.importKey('raw',enc.encode(pass),'PBKDF2',false,['deriveKey']);
   const key=await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},material,
     {name:'AES-GCM',length:256},false,['encrypt','decrypt']);
   const params=iv=>({name:'AES-GCM',iv,additionalData:enc.encode(path)});
   let state,dead=false;
   const commit=async next=>{
     const iv=random(12);
     const bytes=await crypto.subtle.encrypt(params(iv),key,enc.encode(JSON.stringify(next)));
     const serialized=JSON.stringify({salt:base64(salt),iv:base64(iv),data:base64(bytes)});
     const save=()=>{
       if(dead||read()!==previous)fail('changed');
       storage(()=>localStorage.setItem(path,serialized));previous=serialized;state=next;
     };
     if(globalThis.navigator?.locks?.request)await navigator.locks.request(path,save);else save();
   };
   if(create)await commit({tracks:[],lists:[],blocked:[]});
   else{
     let clear;
     try{clear=await crypto.subtle.decrypt(params(unpack(record.iv)),key,unpack(record.data))}
     catch{fail('devicePassword')}
     try{state=JSON.parse(dec.decode(clear));if(!['tracks','lists','blocked'].every(k=>Array.isArray(state[k])))fail('damaged')}
     catch{fail('damaged')}
   }
   const token='device:'+hex(random(20));
   async function run(action,args){
     if(dead||args.key!==token)fail('credentials');
     if(action==='logout'){dead=true;state=null;return {ok:true}}
     if(read()!==previous)fail('changed');
     if(action==='erase'){storage(()=>localStorage.removeItem(path));dead=true;state=null;return {ok:true}}
     const {tracks,lists,blocked}=state;
     switch(action){
       case 'list':return {tracks:tracks.slice(),more:false};
       case 'shelves':return {lists:lists.map(({id,name,count})=>({id,name,count})),blocked:blocked.slice()};
       case 'getList':{
         const item=lists.find(x=>x.id===args.id);if(!item)fail('missing');
         return {tracks:item.items.slice(),name:item.name};
       }
       case 'add':{
         const next=[args.song,...tracks.filter(t=>t.id!==args.song.id)];if(next.length>1000)fail('full');
         await commit({...state,tracks:next});break;
       }
       case 'remove':await commit({...state,tracks:tracks.filter(x=>x.id!==args.id)});break;
       case 'createList':{
         if(lists.length>=30)fail('max-lists');
         if(!args.items.length||args.items.length>100)fail('long');
         const id=hex(random(16)),list={id,name:String(args.title).slice(0,64),count:args.items.length,items:args.items};
         await commit({...state,lists:[list,...lists]});return {id,name:list.name,count:list.count};
       }
       case 'dropList':await commit({...state,lists:lists.filter(t=>t.id!==args.id)});break;
       case 'block':await commit({...state,blocked:[args.id,...blocked.filter(x=>x!==args.id)].slice(0,300)});break;
       default:fail('cloudOnly');
     }
     return {ok:true};
   }
   let last=Promise.resolve();
   const use=(op,args)=>{
     const out=last.then(()=>run(op,args));last=out.catch(()=>{});return out;
   };
   return {key:token,settings:'d-'+id.substring(0,24),created:create,device:use};
 }
 function decode(status,raw){
   let data;
   try{data=JSON.parse(raw)}catch{}
   if(data&&typeof data.error==='string'&&/^[a-z0-9-]{1,36}$/.test(data.error))fail(data.error);
   if(status===401)fail('credentials');
   if(status===403||status===451)fail('denied');
   if(status===429)fail('wait');
   if(status===413)fail('size');
   if(status>=500)fail('service');
   if(status>=300&&status<400)fail('redirect');
   if(status!==200||!data||typeof data!=='object'||Array.isArray(data))fail('invalid');
   return data;
 }
 let port=null,id=0;
 const jobs=new Map();
 function attach(){
   addEventListener('message',ev=>{
     if(port||window!==window.top||ev.data!=='fep.library/1'||ev.ports.length!==1||
       (ev.source&&ev.source!==window)||!ev.isTrusted)return;
     port=ev.ports[0];
     port.onmessage=e=>{
       if(typeof e.data!=='string')return;
       const pos=e.data.indexOf('\n'),key=e.data.slice(0,pos);
       const job=jobs.get(key);if(!job)return;
       clearTimeout(job.timer);jobs.delete(key);
       const result=e.data.slice(pos+1);
       try{
         if(!/^\d{3}\n/.test(result))fail(/^(dns|tls|timeout|wait|invalid|network|redirect|size)$/.test(result)?result:'invalid');
         job.resolve(decode(+result.slice(0,3),result.slice(4)));
       }catch(err){job.reject(err)}
     };
   });
 }
 function nativePost(bytes){
   return new Promise((resolve,reject)=>{
     const key=String(++id);
     const timer=setTimeout(()=>{jobs.delete(key);reject(Error('timeout'))},38000);
     jobs.set(key,{resolve,reject,timer});
     try{port.postMessage(key+'\n'+bytes)}
     catch{clearTimeout(timer);jobs.delete(key);reject(Error('network'))}
   })
 }
 async function post(api,op,fields={}){
   if(String(fields.key||'').startsWith('device:'))fail('cloudOnly');
   const usesCookie=op==='resume'||op==='remember'||String(fields.key||'').startsWith('session:')||
     (['erase','logout'].includes(op)&&!api);
   const body=JSON.stringify({op,...fields});
   if(!api&&port&&!usesCookie&&op!=='options'&&op!=='google')return nativePost(body);
   const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),['register','login','resume','remember'].includes(op)?22000:38000);
   try{
     let r,raw;
     try{
       r=await fetch(api+'/api/library',{method:'POST',credentials:usesCookie?'same-origin':'omit',cache:'no-store',redirect:'error',
         headers:{'Content-Type':'text/plain;charset=UTF-8','Accept':'application/json'},body,signal:ctrl.signal});
       raw=await r.text();
     }catch{fail(ctrl.signal.aborted?'timeout':navigator.onLine===false?'offline':'network')}
     return decode(r.status,raw);
   }finally{clearTimeout(timer)}
 }
 return {post,device,attach};
})();
