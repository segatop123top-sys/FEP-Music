
'use strict';
const catalog = [
  {
    "id": "sun",
    "title": "После заката",
    "kind": "music",
    "duration": 60.02,
    "artist": "FEP mods",
    "src": "assets/sun.mp3",
    "cover": "assets/sun.webp",
    "accent": "#ffa566",
    "halo": "255,127,73",
    "pos": "82% center",
    "bytes": 962019
  },
  {
    "id": "orbit",
    "title": "Низкая орбита",
    "kind": "music",
    "duration": 49.24,
    "artist": "FEP mods",
    "src": "assets/orbit.mp3",
    "cover": "assets/orbit.svg",
    "accent": "#c3abff",
    "halo": "165,137,255",
    "pos": "center",
    "bytes": 789797
  },
  {
    "id": "ja",
    "title": "Джарвис A",
    "kind": "voice",
    "duration": 7.54,
    "artist": "Низкий баритон",
    "src": "assets/ja.mp3",
    "cover": "assets/ja.svg",
    "accent": "#82def5",
    "halo": "88,190,255",
    "pos": "center",
    "bytes": 137571
  },
  {
    "id": "jb",
    "title": "Джарвис B",
    "kind": "voice",
    "duration": 8.31,
    "artist": "Светлый тембр",
    "src": "assets/jb.mp3",
    "cover": "assets/jb.svg",
    "accent": "#ffb3cf",
    "halo": "255,110,166",
    "pos": "center",
    "bytes": 151406
  }
];
const $=id=>document.getElementById(id);
const all=s=>[...document.querySelectorAll(s)];
const audio=$('audio');
const ic=s=>'<svg class="ico" aria-hidden="true"><use href="#i-'+s+'"/></svg>';
const tag=(name,cls,value)=>{const a=document.createElement(name);a.className=cls||'';if(value!=null)a.textContent=value;return a};
const clamp=(v,l,h)=>Math.max(l,Math.min(h,Number(v)||0));
const secs=t=>{if(!Number.isFinite(t))return '–:––';t=Math.floor(t);return (t>=3600?Math.floor(t/3600)+':':'')+String(Math.floor(t/60)%60).padStart(t>=3600?2:1,'0')+':'+String(t%60).padStart(2,'0')};
const label=(el,s)=>{el.title=s;el.setAttribute('aria-label',s)};
const press=(el,on)=>el.setAttribute('aria-pressed',String(!!on));
const bar=el=>el.style.setProperty('--v',(el.value-el.min)*100/(el.max-el.min)+'%');
const lower=t=>t.toLocaleLowerCase('ru').replace(/ё/g,'е');
let noticeTimer;
function notify(s){clearTimeout(noticeTimer);$('message').textContent=s;$('message').classList.add('show');noticeTimer=setTimeout(()=>{$('message').classList.remove('show');$('message').textContent=''},3650)}
let st={};
try{st=JSON.parse(localStorage.getItem('fep-music-01'))||{}}catch{}
const stars=new Set(Array.isArray(st.stars)?st.stars:[]);
let tracks=catalog.slice(),cur=tracks[0],tab='music',mode='music',mix=false,cycle=0,historyIds=[],bag=[],sel=0;
function savePrefs(){
  st.stars=[...stars].filter(id=>tracks.some(t=>t.id===id&&(!t.local||$('keep').checked)));
  try{localStorage.setItem('fep-music-01',JSON.stringify(st))}catch{}
}
const match=(t,filter)=>filter==='favorites'?stars.has(t.id):t.kind===filter;
const queue=()=>{let q=tracks.filter(t=>t.kind===cur.kind&&match(t,mode));if(!q.some(t=>t===cur))q=tracks.filter(t=>t.kind===cur.kind);return q};
const playing=()=>!audio.paused&&!audio.ended;
function setCover(div,t){div.style.setProperty('--pos',t.pos||'center');div.style.backgroundImage=t.cover?'url("'+t.cover+'")':t.paint}
function heart(el,t){
 const on=stars.has(t.id);
 press(el,on);label(el,(on?'Убрать из избранного':'В избранное')+' · '+t.title);
}
function toggleStar(t){
 if(stars.has(t.id))stars.delete(t.id);else stars.add(t.id);
 savePrefs();heart($('star'),cur);bag=[];
 if(tab==='favorites')render();else for(const item of $('list').children)if(item.dataset.id===t.id)heart(item.querySelector('.heart'),t);
}
const meter='<span class="bars"><i></i><i></i><i></i><i></i></span>';
function refreshPlay(){
 const on=playing();
 for(const btn of [$('play'),$('miniPlay')]){btn.innerHTML=ic(on?'pause':'play');label(btn,on?'Пауза':'Воспроизвести')}
 for(const row of $('list').querySelectorAll('.row')){
   const active=row.dataset.id===cur.id;
   row.classList.toggle('active',active);
   row.querySelector('.thumb').innerHTML=active?(on?meter:ic('play')):'';
   row.querySelector('.pick').setAttribute('aria-current',active?'true':'false');
 }
 document.title=on?cur.title+' · FEP Music':'FEP Music';
 if('mediaSession' in navigator){try{navigator.mediaSession.playbackState=on?'playing':'paused'}catch{}}
}
function plural(n,forms){return n+' '+forms[n%100>10&&n%100<15?2:n%10===1?0:n%10>=2&&n%10<=4?1:2]}
function setTab(which){
 tab=which;$('query').value='';$('list').scrollTop=0;render();
}
function render(){
 const kw=lower($('query').value).trim().split(/\s+/);
 const items=tracks.filter(t=>match(t,tab)&&kw.every(w=>lower(t.title+' '+t.artist).includes(w)));
 $('counter').textContent=plural(items.length,tab==='voice'?['запись','записи','записей']:['трек','трека','треков']);
 all('[data-tab]').forEach(x=>press(x,x.dataset.tab===tab));
 $('voiceHelp').hidden=tab!=='voice';
 const block=document.createDocumentFragment();
 if(!items.length)block.append(tag('p','empty',kw[0]?'Ничего не нашлось. Попробуй другое название.':'Нажми на сердечко рядом с треком, чтобы добавить его сюда.'));
 for(const t of items){
   const item=tag('div','row'),pick=tag('button','pick'),thumb=tag('span','thumb'),info=tag('span','names'),like=tag('button','heart');
   item.dataset.id=t.id;setCover(thumb,t);
   const name=tag('strong','',t.title),artist=tag('small','',t.artist);
   info.append(name,artist);pick.append(thumb,info,tag('span','dur',secs(t.duration)));
   pick.title=t.title+' — '+t.artist;
   pick.onclick=()=>{mode=tab;historyIds=[];bag=[];if(cur===t)toggle();else choose(t,true)};
   like.innerHTML=ic('heart');heart(like,t);like.onclick=()=>toggleStar(t);
   item.append(pick,like);
   if(t.local){
     const del=tag('button','remove');del.innerHTML=ic('close');label(del,'Убрать только из плеера · '+t.title);
     del.onclick=()=>removeLocal(t);
     item.append(del);
   }
   block.append(item);
 }
 $('list').replaceChildren(block);refreshPlay();
}
function progress(){
 const d=Number.isFinite(audio.duration)&&audio.duration>0?audio.duration:cur.duration||0;
 const t=audio.currentTime||0;
 $('length').textContent=secs(d||NaN);$('elapsed').textContent=secs(t);
 $('scrub').max=d||1;$('scrub').value=t;$('scrub').disabled=!d;bar($('scrub'));
 $('scrub').setAttribute('aria-valuetext',secs(t)+' из '+secs(d));
}
function updateMedia(){
 if('mediaSession' in navigator&&'MediaMetadata' in window)try{
   const md={title:cur.title,artist:cur.artist,album:'FEP Music'};
   if(cur.cover&&!cur.cover.startsWith('data:image/svg'))md.artwork=[{src:cur.cover}];
   navigator.mediaSession.metadata=new MediaMetadata(md);
 }catch{}
}
function showTrack(){
 $('now').textContent=cur.title;$('who').textContent=cur.artist;$('now').title=cur.title;
 $('miniName').textContent=cur.title;
 document.documentElement.style.setProperty('--accent',cur.accent);
 document.documentElement.style.setProperty('--halo',cur.halo);
 setCover($('cover'),cur);setCover($('mini').querySelector('.thumb'),cur);
 $('cover').classList.remove('pop');void $('cover').offsetWidth;$('cover').classList.add('pop');
 heart($('star'),cur);updateMedia();refreshPlay();progress();
}
let loadingDemo=null;
async function prepareDemo(t){
 if(t.local||t.src.startsWith('blob:'))return;
 if(!t.downloading){
   t.downloading=(async()=>{
     for(let i=0;i<2;i++){
       try{
         const r=await fetch(t.src,{cache:i?'reload':'default',credentials:'omit'});
         if(!r.ok)throw Error('audio unavailable');
         const file=await r.blob();
         if(file.size!==t.bytes)throw Error('incomplete audio');
         t.src=URL.createObjectURL(file.slice(0,file.size,'audio/mpeg'));
         return;
       }catch(e){if(i)throw e}
     }
   })().finally(()=>{t.downloading=null});
 }
 return t.downloading;
}
function choose(t,autoplay){
 if(!t)return;
 audio.pause();cur=t;const id=++sel;loadingDemo=null;$('play').removeAttribute('aria-busy');
 const attach=start=>{
   audio.src=t.src;audio.load();audio.playbackRate=rate;
   showTrack();if(start)play();
 };
 if(t.local||t.src.startsWith('blob:')){attach(autoplay);return}
 audio.removeAttribute('src');audio.load();
 showTrack();
 const pending={start:autoplay};
 loadingDemo=pending;
 $('play').setAttribute('aria-busy','true');
 if(autoplay)ensureAudio();
 prepareDemo(t).then(()=>{
   if(sel!==id)return;
   loadingDemo=null;$('play').removeAttribute('aria-busy');attach(pending.start);
 }).catch(()=>{
   if(sel!==id)return;
   loadingDemo=null;$('play').removeAttribute('aria-busy');
   notify('Демотрек не загрузился. Повтори попытку или добавь свой файл.');
   refreshPlay();
 });
}
function play(){
 if(loadingDemo){loadingDemo.start=true;ensureAudio();return}
 if(!cur.local&&!cur.src.startsWith('blob:')){choose(cur,true);return}


 const id=sel;
 if(!audio.paused&&!audio.ended)return;
 if(audio.ended)audio.currentTime=0;
 ensureAudio();
 const p=audio.play();if(p)p.catch(e=>{if(id===sel&&e.name!=='AbortError'){
   if(!audio.error)notify(e.name==='NotAllowedError'?'Нажми на кнопку воспроизведения.':'Не удалось включить трек. Проверь файл и формат.');
   refreshPlay();
 }});
}
function toggle(){if(loadingDemo&&loadingDemo.start){loadingDemo.start=false;return}playing()?audio.pause():play()}
function step(dir,end=false){
 if(dir<0&&audio.currentTime>3.5&&!end){audio.currentTime=0;progress();return}
 const q=queue(),idx=q.indexOf(cur);
 if(end&&cycle===2){audio.currentTime=0;play();return}
 let t;
 if(mix&&q.length>1){
   if(dir<0)while(historyIds.length&&!t){const id=historyIds.pop();t=q.find(a=>a.id===id)}
   if(!t){
     if(!bag.length){
       if(end&&!cycle&&historyIds.length>=q.length-1){audio.currentTime=0;audio.pause();historyIds=[];return}
       bag=q.filter(a=>a!==cur).map(a=>a.id);
       for(let i=bag.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[bag[i],bag[j]]=[bag[j],bag[i]]}
     }
     t=q.find(a=>a.id===bag.pop());
     if(dir>0)historyIds.push(cur.id);
     if(historyIds.length>q.length*2)historyIds.shift();
   }else{bag=[...bag.filter(id=>id!==t.id&&id!==cur.id),cur.id]}
 }else{
   if(end&&!cycle&&idx===q.length-1){audio.pause();audio.currentTime=0;progress();refreshPlay();return}
   t=q[(idx+dir+q.length)%q.length];
 }
 if(t)choose(t,true);
}
function jump(t){if(Number.isFinite(audio.duration)){audio.currentTime=clamp(t,0,audio.duration);progress()}}
$('star').onclick=()=>toggleStar(cur);
$('prev').onclick=()=>step(-1);
$('next').onclick=$('miniNext').onclick=()=>step(1);
$('back').onclick=()=>window.scrollTo({top:0,behavior:'smooth'});
$('play').onclick=$('miniPlay').onclick=toggle;
$('shuffle').onclick=()=>{mix=!mix;historyIds=[];bag=[];press($('shuffle'),mix);notify(mix?'Случайный порядок':'По порядку')};
$('loop').onclick=()=>{cycle=(cycle+1)%3;const v=['Повтор выключен','Повтор очереди','Повтор трека'][cycle];press($('loop'),cycle);$('loop').innerHTML=ic(cycle===2?'one':'loop');label($('loop'),v);notify(v)};
$('scrub').oninput=e=>jump(+e.target.value);
audio.ontimeupdate=progress;audio.ondurationchange=progress;
audio.onloadedmetadata=()=>{
 audio.playbackRate=rate;
 if(Number.isFinite(audio.duration)){
   cur.duration=audio.duration;
   for(const node of $('list').querySelectorAll('.row'))if(node.dataset.id===cur.id)node.querySelector('.dur').textContent=secs(cur.duration);
 }
 progress();
};
audio.onplay=audio.onpause=refreshPlay;
audio.onended=()=>step(1,true);
audio.onerror=()=>{if(audio.error){notify('Не удалось прочитать аудио. Выбери другой файл или формат.');refreshPlay()}};
$('query').oninput=render;all('[data-tab]').forEach(btn=>btn.onclick=()=>setTab(btn.dataset.tab));
if('IntersectionObserver' in window)new IntersectionObserver(items=>{$('mini').hidden=items[0].isIntersecting||items[0].boundingClientRect.top>0}).observe($('play'));
if('mediaSession' in navigator){
 const handlers={play,pause:()=>audio.pause(),nexttrack:()=>step(1),previoustrack:()=>step(-1),seekto:e=>jump(e.seekTime),seekforward:e=>jump(audio.currentTime+(e.seekOffset||10)),seekbackward:e=>jump(audio.currentTime-(e.seekOffset||10))};
 for(const [a,f] of Object.entries(handlers))try{navigator.mediaSession.setActionHandler(a,f)}catch{}
}
document.addEventListener('keydown',e=>{
 if($('settings').open||$('downloads').open)return;
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();$('query').focus();$('query').select();return}
 if(e.ctrlKey||e.metaKey||e.altKey||e.target.tagName==='INPUT')return;
 if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();toggle()}
 if(e.code==='ArrowRight'||e.code==='ArrowLeft'){e.preventDefault();jump(audio.currentTime+(e.code==='ArrowRight'?5:-5))}
});

let rate=[.75,1,1.15,1.25,1.5].includes(st.rate)?st.rate:1;
let gain=Array.isArray(st.eq)&&st.eq.length===5?st.eq.map(x=>Math.round(clamp(x,-8,8))):[0,0,0,0,0];
const presets={'Ровно':[0,0,0,0,0],'Бас':[6,3,-1,0,1],'Вокал':[-3,-1,3,3,1],'Детали':[2,0,-1,2,4]},freq=[80,250,1000,4000,12000];
let ctx,filters=[],pre,output,feed;
const eqSupported=window.AudioContext||window.webkitAudioContext;
function ensureAudio(force=false){
 if(!ctx&&eqSupported&&(force||gain.some(Boolean))){
   try{
     ctx=new eqSupported();
     pre=ctx.createGain();output=ctx.createGain();
     let last=pre;
     filters=freq.map((f,i)=>{
       const node=ctx.createBiquadFilter();node.type=i===0?'lowshelf':i===4?'highshelf':'peaking';
       node.frequency.value=f;node.Q.value=.94;last.connect(node);last=node;return node;
     });
     last.connect(output);output.connect(ctx.destination);
     feed=ctx.createMediaElementSource(audio);feed.connect(pre);applyEQ();volume();
   }catch{
     if(feed&&ctx){feed.disconnect();feed.connect(ctx.destination)}
     ctx=null;filters=[];output=null;notify('Браузер не поддерживает эквалайзер для этого файла.');
   }
 }
 if(ctx&&ctx.state!=='running')ctx.resume().catch(()=>{});
}
function applyEQ(){
 if(!ctx||!pre)return;
 pre.gain.setTargetAtTime(10**(-Math.max(0,...gain)*.8/20),ctx.currentTime,.015);
 filters.forEach((f,i)=>f.gain.setTargetAtTime(gain[i],ctx.currentTime,.015));
}
function syncSound(){
 gain.forEach((v,i)=>{const a=$('eq'+i);a.value=v;bar(a);a.parentNode.querySelector('output').textContent=(v>0?'+':'')+v+' дБ'});
 all('#presets button').forEach(el=>press(el,presets[el.textContent].every((v,i)=>gain[i]===v)));
 all('#rates button').forEach(el=>press(el,+el.dataset.value===rate));
 audio.playbackRate=rate;
 $('tune').querySelector('span').textContent=rate===1?'Звук':String(rate).replace('.',',')+'×';
 st.eq=gain;st.rate=rate;savePrefs();applyEQ();
}
for(const [name,vs] of Object.entries(presets)){
 const el=tag('button','',name);el.onclick=()=>{gain=vs.slice();ensureAudio(true);syncSound()};$('presets').append(el);
}
for(const [i,f] of freq.entries()){
 const row=tag('label','band'),el=tag('input');
 Object.assign(el,{id:'eq'+i,type:'range',min:-8,max:8,value:gain[i],step:1});
 el.oninput=()=>{gain[i]=+el.value;ensureAudio(true);syncSound()};
 row.append(tag('span','',f>=1000?(f/1000)+' кГц':f+' Гц'),el,tag('output'));$('bands').append(row);
}
if(!eqSupported){$('bands').textContent='Эквалайзер недоступен в этом браузере.';$('presets').hidden=true}
for(const v of [.75,1,1.15,1.25,1.5]){
 const el=tag('button','',String(v).replace('.',',')+'×');
 el.dataset.value=v;el.onclick=()=>{rate=v;syncSound()};$('rates').append(el);
}
let lastVolume=.82;
function volume(){
 const v=+$('volume').value;
 if(output&&ctx){audio.volume=1;output.gain.setTargetAtTime(v,ctx.currentTime,.008)}
 else audio.volume=v;
 audio.muted=!v;bar($('volume'));
 if(v)lastVolume=v;
 $('mute').innerHTML=ic(v?'sound':'silent');label($('mute'),v?'Выключить звук':'Включить звук');
}
$('volume').value=typeof st.volume==='number'&&st.volume>0?st.volume:.82;
$('volume').oninput=()=>{volume();st.volume=+$('volume').value;savePrefs()};
$('mute').onclick=()=>{$('volume').value=audio.muted?lastVolume:0;volume()};
$('tune').onclick=()=>{if($('settings').showModal)$('settings').showModal();else $('settings').setAttribute('open','')};
$('close').onclick=$('done').onclick=()=>{if($('settings').close)$('settings').close();else $('settings').removeAttribute('open')};
$('settings').onclick=e=>{if(e.target===$('settings')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$('close').click()}};
$('reset').onclick=()=>{gain=[0,0,0,0,0];rate=1;syncSound()};

let db,storing=0;
function requestDB(){
 return new Promise((ok,no)=>{
   const req=indexedDB.open('fep-music-local-v1',1);
   req.onupgradeneeded=()=>req.result.createObjectStore('audio');
   req.onsuccess=()=>ok(req.result);req.onerror=req.onblocked=()=>no();
 });
}
function storeOps(work,write=true){
 return new Promise((ok,no)=>{
   const tx=db.transaction('audio',write?'readwrite':'readonly');
   const ret=work(tx.objectStore('audio'));
   tx.oncomplete=()=>ok(ret&&ret.result);tx.onerror=tx.onabort=()=>no(tx.error);
 });
}
function hint(){
 $('saveHint').textContent=!db?'Браузер разрешает только временное хранение':storing?'Сохраняю файлы…':$('keep').checked?'Копии в этом браузере. Выключи, чтобы удалить их.':'Файлы доступны до закрытия страницы';
}
async function remember(list,initial=false){
 if(!db||!$('keep').checked)return;
 storing++;hint();
 try{
   await storeOps(b=>{
     if(initial){b.clear();b.put(true,'enabled')}
     for(const t of list)if(t.local)b.put({file:t.file,idx:t.idx},t.id);
   });
 }catch{
   if(initial)$('keep').checked=false;
   notify('Не хватило места или браузер ограничил хранение. Новые треки доступны до закрытия.');
 }finally{storing--;hint()}
}
$('keep').onchange=async()=>{
 if(!db)return;
 $('keep').disabled=true;
 if($('keep').checked)await remember(tracks,true);
 else try{await storeOps(b=>b.clear());notify('Сохранённые копии удалены. Исходные файлы остались на устройстве.')}
 catch{$('keep').checked=true;notify('Браузер не смог удалить копии.')}
 $('keep').disabled=false;hint();savePrefs();
};
function removeLocal(t){
 if(t===cur){const alt=tracks.find(o=>o!==t&&o.kind==='music');mode='music';choose(alt,false)}
 tracks=tracks.filter(o=>o!==t);stars.delete(t.id);bag=[];historyIds=[];
 if(db&&$('keep').checked)storeOps(o=>o.delete(t.id)).catch(()=>notify('Не удалось удалить сохранённую копию.'));
 URL.revokeObjectURL(t.src);
 if(t.cover)URL.revokeObjectURL(t.cover);
 savePrefs();render();
}
function tagText(bytes){
 if(!bytes.length)return '';
 let enc=['windows-1251','utf-16le','utf-16be','utf-8'][bytes[0]]||'utf-8';
 if(bytes[0]===1&&bytes[1]===254&&bytes[2]===255)enc='utf-16be';
 const decoded=new TextDecoder(enc).decode(bytes.subarray(1,1024));
 return decoded.split('\0')[0].replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,200);
}
async function tags(file){
 const h=new Uint8Array(await file.slice(0,10).arrayBuffer());
 if(String.fromCharCode(...h.subarray(0,3))!=='ID3'||![2,3,4].includes(h[3]))return {};
 const v=h[3],number=(x,start,n,base=256)=>x.subarray(start,start+n).reduce((s,c)=>s*base+c,0);
 const max=Math.min(number(h,6,4,128),4*1024*1024),r={};
 const x=new Uint8Array(await file.slice(10,max+10).arrayBuffer());
 let p=(h[5]&64)?number(x,0,4,v===4?128:256)+(v===3?4:0):0;
 for(let f=0;f<300&&p+10<x.length&&x[p];f++){
   const k=v===2?3:4,id=String.fromCharCode(...x.subarray(p,p+k));
   const n=number(x,p+k,k,v===4?128:256);p+=v===2?6:10;
   if(!n||p+n>x.length)break;
   const val=x.subarray(p,p+n);p+=n;
   if(id==='TIT2'||id==='TT2')r.title=tagText(val);
   if(id==='TPE1'||id==='TP1')r.artist=tagText(val);
   if((id==='APIC'||id==='PIC')&&!r.img&&n<3*1024*1024){
     for(let j=2;j<Math.min(n-3,1024);j++){
       const jpg=val[j]===255&&val[j+1]===216&&val[j+2]===255;
       const png=val[j]===137&&val[j+1]===80&&val[j+2]===78&&val[j+3]===71;
       if(jpg||png){r.img=new Blob([val.subarray(j)],{type:jpg?'image/jpeg':'image/png'});break}
     }
   }
 }
 return r;
}
let metaQueue=[],busy=0,paintTimer=0,seq=0;
function repaint(){
 if(!paintTimer)paintTimer=setTimeout(()=>{paintTimer=0;render()},140);
}
function getDuration(src){
 return new Promise(done=>{
   const player=new Audio(),timer=setTimeout(()=>stop(NaN),9000);
   function stop(d){player.onloadedmetadata=player.onerror=null;clearTimeout(timer);player.removeAttribute('src');player.load();done(d)}
   player.onloadedmetadata=()=>stop(player.duration);player.onerror=()=>stop(NaN);
   player.preload='metadata';player.src=src;
 });
}
function scan(){
 while(busy<3&&metaQueue.length){
   const t=metaQueue.shift();if(!tracks.includes(t))continue;
   busy++;
   Promise.all([tags(t.file).catch(()=>({})),getDuration(t.src)]).then(([data,d])=>{
     if(!tracks.includes(t))return;
     if(Number.isFinite(d))t.duration=d;
     if(data.title)t.title=data.title;
     if(data.artist)t.artist=data.artist;
     if(data.img)t.cover=URL.createObjectURL(data.img);
     if(cur===t)showTrack();repaint();
   }).finally(()=>{busy--;scan()});
 }
}
function importFiles(files,restore=false){
 const newTracks=[],ids=new Set(tracks.map(t=>t.id));
 let dup=0,skip=0;
 for(const f of files){
   if(!(f instanceof Blob)||!f.size||(!f.type.startsWith('audio/')&&!/\.(mp3|wav|flac|oga|opus|ogg|aac|m4a|aiff|weba)$/i.test(f.name))){skip++;continue}
   const id=JSON.stringify([f.name,f.lastModified,f.size]);
   if(ids.has(id)){dup++;continue}
   const parts=f.name.replace(/\.[^.]+$/,'').split(/\s+[-–—]\s+/);
   const artist=parts.length>1?parts.shift():'С устройства';
   const palette=[['#ffac80','251,127,81'],['#8be2c1','66,207,167'],['#bcb3ff','157,119,255'],['#ffd176','255,157,58'],['#87d5ff','69,163,250']];
   const [accent,halo]=palette[(seq++)%palette.length];
   const t={id,title:parts.join(' — ')||f.name,artist,kind:'music',local:true,file:f,src:URL.createObjectURL(f),idx:seq,accent,halo,paint:'radial-gradient(circle at 56% 45%,#20212b 0 3%,transparent 3.4% 12%,#1d1b25b8 12.5% 21%,transparent 21.3%),repeating-radial-gradient(circle at 56% 45%,#0001 3px,#0001 4px,#ffffff0c 5px,#ffffff0c 6px),linear-gradient(148deg,'+accent+',#262336 67%,#161622)'};
   newTracks.push(t);ids.add(id);
 }
 if(newTracks.length){
   const index=tracks.findIndex(t=>!t.local);
   tracks.splice(index,0,...newTracks);metaQueue.push(...newTracks);scan();
   bag=[];historyIds=[];
   if(!restore){
     setTab('music');
     if(!playing()){mode='music';choose(newTracks[0],false)}
     if($('keep').checked)remember(newTracks);
   }else render();
 }
 if(!restore){
   const info=[];
   if(newTracks.length)info.push('Добавлено '+plural(newTracks.length,['трек','трека','треков']));
   if(dup)info.push('Уже в библиотеке — '+dup);
   if(skip)info.push('Пропущено — '+skip);
   if(info.length)notify(info.join(' · '));
 }
}
$('add').onclick=$('drop').onclick=()=>$('files').click();
$('files').onchange=e=>{importFiles([...e.target.files]);e.target.value=''};
let dragDepth=0;
function hasFile(e){return Array.from(e.dataTransfer?.types||[]).includes('Files')}
window.addEventListener('dragenter',e=>{if(hasFile(e)){e.preventDefault();dragDepth++;$('drag').hidden=false}});
window.addEventListener('dragleave',()=>{if(--dragDepth<=0){dragDepth=0;$('drag').hidden=true}});
window.addEventListener('dragover',e=>{if(hasFile(e))e.preventDefault()});
window.addEventListener('drop',e=>{e.preventDefault();dragDepth=0;$('drag').hidden=true;importFiles([...e.dataTransfer.files])});
async function restoreDB(){
 $('keep').disabled=true;
 try{
   db=await requestDB();
   const values=await storeOps(b=>b.getAll(),false);
   if(values.includes(true)){
     $('keep').checked=true;
     importFiles(values.filter(x=>x.file).sort((a,b)=>a.idx-b.idx).map(x=>x.file),true);
   }
   $('keep').disabled=false;
   db.onversionchange=()=>{db.close();db=null;$('keep').disabled=true;hint()};
 }catch{db=null}
 hint();
}

render();
choose(cur,false);
volume();
restoreDB().finally(()=>{if(eqSupported)syncSound()});

const sheet=$('downloads');
function showDownload(){if(sheet.showModal)sheet.showModal();else sheet.setAttribute('open','')}
$('apps').onclick=showDownload;
$('downloadText').onclick=showDownload;
$('dismiss').onclick=()=>sheet.close?sheet.close():sheet.removeAttribute('open');
sheet.onclick=e=>{if(e.target===sheet){const r=sheet.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$('dismiss').click()}};
if(location.hash==='#download')showDownload();
if('serviceWorker' in navigator&&location.protocol!=='file:'){
  navigator.serviceWorker.register('./sw.js',{scope:'./'}).then(()=>navigator.serviceWorker.ready).then(()=>{
    const span=document.querySelector('.mode');
    if(span)span.title='Плеер доступен без сети';
  }).catch(()=>{});
}
