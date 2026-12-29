
'use strict';
const EMPTY={id:'',title:'Выбери трек',artist:'',src:'',kind:'music',accent:'#77f6ce',halo:'80,215,179',paint:'linear-gradient(120deg,#205752,#162439)'};
const $=id=>document.getElementById(id);
const all=s=>[...document.querySelectorAll(s)];
const deviceAudio=$('audio'),streamAudio=$('streamAudio');let audio=deviceAudio;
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
const mobileApp=location.pathname.startsWith('/android-app-070/');
if(mobileApp)MusicAccess.attach();
const apiOrigin=Endpoint.resolve(mobileApp);
const canRemember=!mobileApp&&(!Endpoint.web||Endpoint.classic&&!Endpoint.pages);
const providers={upload:'От слушателей',apple:'Apple Music',audius:'Audius',deezer:'Deezer',spotify:'Spotify',soundcloud:'SoundCloud'};
const remote=t=>!!t&&Object.hasOwn(providers,t.source);
const widget=t=>t?.source==='apple'||t?.source==='spotify'||t?.source==='soundcloud';
const stars=new Set(Array.isArray(st.stars)?st.stars:[]);
let tracks=[],cur=EMPTY,tab='online',mode='music',mix=false,cycle=0,historyIds=[],bag=[],sel=0;
let lineUp=[],profile=null,cloud=new Map(),guest=new Map(),waiting=new Set(),revision=0,cloudMessage='',reading=false;
const fav=()=>profile?cloud:guest;
const liked=t=>t.local?!profile&&stars.has(t.id):fav().has(t.id);
const GUEST='fep-music-favorites-v2';
function compact(t){
 const {id,source,title,artist,cover,url,duration}=t;
 return {id,source,title,artist,cover,url:url||'',duration:duration||0,genre:String(t.genre||"").slice(0,50),bpm:+t.bpm||0,mood:String(t.mood||"").slice(0,30),tags:String(t.tags||"").slice(0,100)};
}
function song(raw){
 if(!raw||typeof raw.title!=='string'||typeof raw.artist!=='string'||typeof raw.id!=='string')return null;

 if(!remote(raw))return null;
 const t=compact(raw);
 if(t.cover==null)t.cover='';
 if(typeof t.url!=='string'||typeof t.cover!=='string')return null;
 if(t.source==='upload')return Vault.track(t);
 const allowed={apple:/^https:\/\/music\.apple\.com\/[a-z]{2}\/(?:album|song)\/[^?#]+/i,audius:/^https:\/\/audius\.co\//,deezer:/^https:\/\/www\.deezer\.com\/track\/\d+$/,spotify:/^https:\/\/open\.spotify\.com\/(track|playlist|album)\/[a-zA-Z0-9]{22}$/,soundcloud:/^https:\/\/soundcloud\.com\/[\w-]+\/(?:sets\/)?[\w-]+$/};
 if(!allowed[t.source].test(t.url)||!t.id.startsWith(t.source+':'))return null;
 if(t.source==='audius'&&!/^audius:[A-Za-z0-9]{3,25}$/.test(t.id))return null;
 if(t.source==='deezer'&&!/^deezer:\d{1,15}$/.test(t.id))return null;
 if(!/^https:\/\/[\w.-]+\/[^\s"'\\]+$/.test(t.cover))t.cover='';
 if(t.source==='deezer'&&typeof raw.sample==='string'&&/^https:\/\/[\w.-]+\.dzcdn\.net\//.test(raw.sample))t.sample=raw.sample;
 return Object.assign(t,{kind:'music',accent:'#77f6ce',halo:'78,202,162',related:raw.related===true,verified:raw.verified===true,remix:raw.remix===true,popularity:+raw.popularity||0,album:String(raw.album||''),release:String(raw.release||'')});
}
function collect(items){const m=new Map();for(const raw of items){const t=song(raw);if(t)m.set(t.id,t)}return m}
try{
 const data=JSON.parse(localStorage.getItem(GUEST));
 if(Array.isArray(data))guest=collect(data);

}catch{}
if(guest.size)try{localStorage.setItem(GUEST,JSON.stringify([...guest.values()].map(compact)))}catch{}
function savePrefs(){
 st.stars=[...stars].filter(id=>$('keep').checked);
 try{localStorage.setItem('fep-music-01',JSON.stringify(st))}catch{}
}
const queue=()=>{
 if(!cur.id)return [];
 if(['online','favorites','lists','wave'].includes(mode)){
   const q=lineUp.filter(t=>!t.local||tracks.includes(t));
   if(q.includes(cur))return q;
 }
 const list=tracks.filter(t=>t.kind===cur.kind);
 return list.includes(cur)?list:[cur];
};
const playing=()=>!audio.paused&&!audio.ended;
const coverNames=['horizon','pulse','voice','bloom'];
function fallbackArt(t){
 if(!t.id||t.local&&t.paint)return '';
 let hash=0;
 for(const c of t.id)hash=(Math.imul(31,hash)+c.charCodeAt(0))>>>0;
 return 'assets/fep-'+coverNames[hash%coverNames.length]+'.webp';
}
function setCover(div,t){
 // A failed image is transparent in CSS. Keep the same artwork under it on every screen.
 const fallback=fallbackArt(t);
 const layers=[t.cover,fallback].filter(Boolean).map(url=>'url('+JSON.stringify(url)+')');
 layers.push(t.paint||EMPTY.paint);
 div.style.setProperty('--pos',t.pos||'center');
 div.style.backgroundImage=layers.join(',');
}
function emptyState(kind,title,note){
 const box=tag('div','emptyState');
 const picture=tag('img');
 picture.alt='';picture.width=144;picture.height=101;picture.src='assets/fep-'+kind+'.svg';
 box.append(picture,tag('strong','',title),tag('p','',note));
 return box;
}
function heart(el,t){
 if(!t?.id){el.disabled=true;press(el,false);return}
 const on=liked(t);
 press(el,on);el.disabled=waiting.has(t.id);
 label(el,(on?'Убрать из избранного':'В избранное')+' · '+t.title);
}
function refreshStars(){
 if(ready04&&cur.id)lyricScreen.sync();
 $('star').hidden=!!profile&&!!cur.local;heart($('star'),cur);render();
 $('stats').textContent=plural(cloud.size,['трек','трека','треков'])+' в аккаунте';
}
async function toggleStar(t){
 if(!profile||!t?.id)return;
 if(waiting.has(t.id))return;
 if(profile&&reading)return notify('Дождись загрузки избранного.');
 if(t.local){
   if(profile)return notify('Личные файлы доступны в разделе «Мои». В облако они не загружаются.');
   if(stars.has(t.id))stars.delete(t.id);else stars.add(t.id);
   savePrefs();refreshStars();return;
 }
 const was=liked(t),current=profile;
 if(current){
   waiting.add(t.id);revision++;reading=false;refreshStars();
   try{
     await request(was?'remove':'add',{key:current.key,...(was?{id:t.id}:{song:compact(t)})});
     if(current!==profile)return;
     if(was)cloud.delete(t.id);
     else cloud=new Map([[t.id,t],...cloud]);
     if(!preferredSeed)flowDirty=true;cloudMessage='';notify(was?'Убрано из избранного':profile?.device?'Сохранено на устройстве':'Сохранено в аккаунте');
   }catch(e){if(profile===current)handleLibraryError(e,true)}
   finally{if(profile===current){waiting.delete(t.id);revision++;refreshStars()}}
 }else{
   const next=was?new Map(guest):new Map([[t.id,t],...guest]);
   if(was)next.delete(t.id);
   try{localStorage.setItem(GUEST,JSON.stringify([...next.values()].map(compact)))}catch{return notify('Браузер не смог сохранить избранное.')}
   guest=next;refreshStars();
   if(!was)notify('Сохранено на этом устройстве · Гостевой режим');
 }
}

const meter='<span class="bars"><i></i><i></i><i></i><i></i></span>';
function markPlaying(row,active,on){
 row.classList.toggle('active',active);
 row.querySelector('.thumb').innerHTML=active?(on?meter:ic('play')):'';
 row.querySelector('.pick').setAttribute('aria-current',String(active));
}
function refreshPlay(){
 if(ready04){paintMini();if(tab==='wave')drawExtras()}
 const on=playing();
 $('waveBanner').classList.toggle('running',on&&inFlow());
 $('waveStart').querySelector('use').setAttribute('href',on&&inFlow()?'#i-pause':'#i-play');
 for(const btn of [$('play'),$('miniPlay')]){
   if(btn.id==='miniPlay'&&widget(cur))continue;
   btn.innerHTML=ic(on||connecting?'pause':'play');
   label(btn,connecting?'Отменить загрузку':on?'Пауза':'Воспроизвести');
 }
 for(const row of $('list').querySelectorAll('.row'))markPlaying(row,row.dataset.id===cur.id,on);
 document.title=on?cur.title+' · FEP Music':'FEP Music';
 if('mediaSession' in navigator){try{navigator.mediaSession.playbackState=on?'playing':'paused'}catch{}}
}
function plural(n,forms){return n+' '+forms[n%100>10&&n%100<15?2:n%10===1?0:n%10>=2&&n%10<=4?1:2]}
let authMode='login',busyAuth=false,loginNonce=0,googleLoading,pendingSignup=null,resetStage=false,resetTicket='',mailChanging=false,registerEmailMode=true;
function openBox(id){if(!$(id).open)$(id).showModal()}
function tell(el,msg){if(el==='loginStatus'&&!profile)el='loginFeedback';$(el).textContent=msg;$(el).hidden=!msg}
async function request(op,fields={}){
 if(String(fields.key||'').startsWith('device:')){
   const p=profile;
   if(!p?.device||fields.key!==p.key)throw Error('credentials');
   return p.device(op,fields);
 }
 return MusicAccess.post(await apiOrigin,op,fields);
}
function authError(e){
 return ({
   network:'Не удалось подключиться к FEP Music. Повтори попытку или выбери «На устройстве».',
   offline:'Сейчас нет сети. Можно открыть профиль на устройстве.',
   dns:'Не удалось найти сервер FEP Music (DNS). Повтори попытку в другой сети или выбери «На устройстве».',
   tls:'Нет защищённого соединения. Проверь дату и время телефона. Не отключай защиту.',
   timeout:'Сервер долго отвечает. Если регистрация прошла, войди с теми же данными.',
   invalid:'Вместо ответа FEP Music пришли другие данные. Попробуй позже.',
   denied:'Сервер отклонил подключение (403/451). Можно выбрать «На устройстве».',
   redirect:'Сеть перенаправила запрос. Проверь подключение.',
   origin:'Открой официальный сайт FEP Music или обнови приложение.',
   service:'Сервер FEP Music временно недоступен. Попробуй позже.',
   credentials:'Проверь логин и пароль. Если аккаунта ещё нет, выбери «Регистрация».',
   exists:'Такой логин уже есть. Если это твой профиль, перейди ко входу.',
   format:'Проверь логин и пароль.',wait:'Слишком много попыток. Попробуй позже.',
   size:'Слишком большой объём данных. Выбери меньше треков.',
   full:'В избранном уже 1000 треков.',track:'Не удалось добавить этот трек.',
   crypto:'Недоступно шифрование. Обнови Android System WebView или открой сайт в современном браузере.',
   deviceExists:'На этом устройстве уже есть такой профиль. Перейди ко входу.',
   deviceMissing:'Здесь нет такого профиля. Выбери регистрацию или войди в облако.',
   devicePassword:'Неверный пароль для профиля на устройстве.',
   storage:'Приложение не может сохранить профиль. Проверь доступ к хранилищу.',
   disk:'Недостаточно места для сохранения. Освободи место и повтори.',
   damaged:'Данные профиля повреждены. Запись оставлена без изменений.',
   changed:'Профиль изменён в другом окне. Выйди и войди снова.',
   cloudOnly:'Для этого нужен вход в облачный аккаунт.',
   start:'Сервер подтвердил вход, но плеер не запустился. Перезапусти приложение и выбери «Вход».',
   'mail-off':'Отправка писем пока не подключена. Регистрация по почте временно недоступна.',
   'mail-taken':'Этот адрес уже привязан к другому аккаунту.',
   'mail-format':'Проверь адрес почты.',
   'mail-failed':'Почтовый сервис не принял письмо. Попробуй позже.',
   'bad-code':'Неверный код. Проверь шесть цифр.',
   'expired':'Код устарел. Запроси новый.',
   pending:'Регистрация ещё не завершена. Зарегистрируйся снова с тем же email и введи код из письма.',
   already:'Этот адрес уже привязан.',
   done:'Почта подтверждена.',
   'no-password':'У этого аккаунта нет пароля: вход выполняется через Google.'
 })[e.message]||'Не удалось выполнить действие. Повтори попытку.';
}
function handleLibraryError(e,writing=false){
 if(e.message==='credentials'){clearProfile();notify('Срок входа истёк. Войди снова.');return}
 cloudMessage=writing?'Изменение не сохранено. '+authError(e):'Не удалось обновить избранное. Проверь соединение.';
 if(writing)notify(cloudMessage);
}
async function syncFavorites(){
 const p=profile;
 if(!p||waiting.size)return;
 const rev=++revision;
 reading=true;cloudMessage='';if(tab==='favorites')render();
 try{
   const items=[];
   for(let page=0;page<10;page++){
     const data=await request('list',{key:p.key,page});
     if(rev!==revision||profile!==p)return;
     items.push(...data.tracks);if(!data.more)break;
   }
   if(rev===revision&&profile===p)cloud=collect(items);
 }catch(e){if(rev===revision&&profile===p)handleLibraryError(e)}
 finally{if(rev===revision&&profile===p){reading=false;refreshStars()}}
}
function updateProfileUI(){
 if(ready04)paintProfile();
 $('mailBox').hidden=!!profile?.device;
 $('accountNote').textContent=profile?.device?'Этот профиль сохранён на устройстве. Для почты, синхронизации и сообщества выйди и выбери «В облако».':'Избранное и плейлисты синхронизируются. Файлы с устройства остаются здесь до отдельной загрузки на сервер.';
 $('eraseNote').textContent=profile?.device?'Удалить этот профиль, лайки и плейлисты на устройстве? Восстановить их нельзя.':'Удалить профиль со всеми загрузками, плейлистами и лайками без возможности восстановления?';
 $('signedIn').hidden=!profile;$('signedOut').hidden=!!profile;
 const name=profile?.label||'';
 $('userLabel').textContent=name;$('monogram').textContent=name.slice(0,1).toUpperCase();
 $('account').querySelector('span').textContent=name||'Войти';
 label($('account'),name?'Мой аккаунт · '+name:'Войти');
 $('eraseConfirm').hidden=true;$('accountForm').reset();tell('loginStatus','');
}
function resetLibrary(){
 if(ready04){clearSocial();Vault.reset()}
 cloud=new Map();waiting=new Set();revision++;reading=false;cloudMessage='';
 resetExtras();
 $('query').value='';
 updateProfileUI();refreshStars();
}
let onDevice=false;
let sharedAfterLogin='',librarySync=Promise.resolve(),shelfSync=Promise.resolve();
function localFlag(key,value){
 try{if(value===undefined)return localStorage.getItem(key)==='yes';
   if(value)localStorage.setItem(key,'yes');else localStorage.removeItem(key)
 }catch{}
}
function gate(){
 if(profile)return;
 document.body.classList.add('locked');
 $('loginApps').hidden=mobileApp;$('loginCheck').hidden=!mobileApp;
 // Локальный профиль — только осознанный выбор на этот сеанс. Не запоминаем его как режим по умолчанию.
 onDevice=false;
 setMode(localFlag('fep-used6')||Endpoint.classic?'login':'register');
 showKind();
 $('auth').setAttribute('aria-labelledby','accessTitle');
 for(const button of all('[data-auth]'))button.autofocus=button.dataset.auth===authMode;
 openBox('auth');
 if(!mobileApp&&!onDevice)initGoogle();
}
function clearProfile(){
 profile=null;loginNonce++;pendingAuth(false);localFlag('fep-remember6',false);
 pendingSignup=null;resetStage=false;resetTicket='';
 registerEmailMode=true;
 cancelSearch();waveCtrl?.abort();homeTask?.abort();clearPlayer();
 recent04=[];history04=[];lastQuery='';found=[];tab='online';homeSongs=[];freshSongs=[];
 $('query').value='';scope='all';more=false;errorNote='';nextPages.clear();failedPages.clear();
 $('list').replaceChildren();$('newRail').replaceChildren();$('hotTracks').replaceChildren();
 $('mineQuery').value='';$('mySongs').replaceChildren();$('mineGrid').replaceChildren();$('subContent').replaceChildren();$('social').hidden=true;sharedAfterLogin='';
 for(const d of all('dialog[open]'))if(d.id!=='auth')d.close();
 resetLibrary();page04('start');gate();
}
async function finishLogin(data,name){
 if(data.device?typeof data.device!=='function'||!/^device:[a-f0-9]{40}$/.test(data.key):!data.key||!/^(?:session:)?[a-f0-9]{64}$/.test(data.key))throw Error('invalid');
 profile={key:data.key,uploads:data.uploads===true,device:data.device||null,label:name,settings:data.settings||'temp-'+Date.now()};
 pendingSignup=null;resetStage=false;resetTicket='';
 if(!profile.device)Endpoint.rememberStore();
 localFlag('fep-mode61',false);localFlag(profile.device?'fep-device-used61':'fep-used6',true);
 localFlag('fep-remember6',!profile.device&&canRemember&&(data.key.startsWith('session:')||data.remembered===true));
 resetLibrary();document.body.classList.remove('locked');$('auth').setAttribute('aria-labelledby','accountTitle');
 $('auth').close();page04('start');history04=[];
 librarySync=syncFavorites();if(!profile.device)getMe(true);loadHome();paintMini();
 notify(profile.device?'Профиль на устройстве · без синхронизации':data.missed?'Вход выполнен. Сохранить вход на сутки не удалось.':data.created?'Аккаунт создан. Добро пожаловать!':'С возвращением!');
 if(sharedAfterLogin){const incoming=sharedAfterLogin;sharedAfterLogin='';window.fepReceive(incoming)}
}
async function enter(){
 gate();
 if(!onDevice&&canRemember&&localFlag('fep-remember6')){
   pendingAuth(true);tell('loginStatus','Восстанавливаем вход…');
   try{await finishLogin(await request('resume'),'Мой профиль')}
   catch(e){if(e.message==='credentials')localFlag('fep-remember6',false);
     tell('loginStatus',e.message==='credentials'?'Войди снова, срок сессии истёк.':authError(e))}
   finally{pendingAuth(false)}
 }
}
function setMode(mode){
 if(busyAuth)return;
 pendingSignup=null;resetStage=false;resetTicket='';
 registerEmailMode=true;
 authMode=mode;const reg=mode==='register';
 $('accessTitle').textContent=reg?'Создай аккаунт':'С возвращением';
 $('accessHint').textContent=reg?'Сохраняй любимое и собирай свой поток.':'Войди, чтобы продолжить слушать.';
 all('[data-auth]').forEach(x=>press(x,x.dataset.auth===mode));
 $('secret').type='password';$('reveal').textContent='Показать';
 $('secret').autocomplete=reg?'new-password':'current-password';
 $('secret').placeholder=reg?'От 10 символов':'Твой пароль';
 $('secret').minLength=reg?10:1;
 $('confirmBox').hidden=!reg;$('confirm').required=reg;$('confirm').value='';$('secret').value='';
 $('submitLogin').textContent=reg?'Создать аккаунт':'Войти';tell('loginStatus','');showKind();
 if(!mobileApp&&!onDevice)initGoogle();
}
function applyAuthStage(){
 const verify=!!pendingSignup,reset=!verify&&resetStage;
 $('auth').setAttribute('aria-labelledby',reset?'resetTitle':verify?'signupMailInfo':'accessTitle');
 $('accountForm').hidden=verify||reset;
 $('signupVerifyForm').hidden=!verify;
 $('resetForm').hidden=!reset;
 $('forgot').hidden=verify||reset||authMode!=='login'||onDevice||Endpoint.classic;
 $('cloudChoice').hidden=!Endpoint.web||verify||reset||onDevice;
 if(verify||reset)$('social').hidden=true;
 $('rememberLine').hidden=verify||reset||onDevice||!canRemember;
 $('remedies').hidden=true;
 if(verify||reset)$('pairCloud').hidden=true;
}
function updateAuthFields(){
 const reg=authMode==='register',email=reg&&!onDevice&&!Endpoint.classic&&registerEmailMode;
 $('registerKind').hidden=!(reg&&!onDevice&&!Endpoint.classic);
 $('loginLabel').textContent=email?'Email':reg?'Логин':'Логин или почта';
 $('username').placeholder=email?'you@example.com':reg?'musicfan':'Логин или почта';
 $('username').autocomplete=email?'email':'username';
 $('registerByLogin').textContent=registerEmailMode?'Регистрация по логину без почты':'Регистрация по email с кодом';
}
function showKind(){
 const reg=authMode==='register';
 $('profileKind').textContent=onDevice?'На устройстве':Endpoint.classic?'Профили 0.6.1':Endpoint.web?'Облако 0.7.0':'Облачный профиль';
 $('pairCloud').hidden=!mobileApp||onDevice;
 $('changeKind').textContent=onDevice?'В облако':'Локальный профиль';
 $('accessTitle').textContent=reg?(onDevice?'Создай профиль':'Создай аккаунт'):'С возвращением';
 $('accessHint').textContent=onDevice?'Данные останутся здесь. Без облачной синхронизации.':reg?'Сохраняй любимое и собирай свой поток.':'Войди, чтобы продолжить слушать.';
 $('passHelp').textContent=onDevice?'Запомни пароль. Очистка данных удалит локальный профиль.':'Почту можно подтвердить в профиле. Для регистрации по почте введи email — придёт код. Сброс пароля доступен по привязанной почте.';
 if(Endpoint.web&&!onDevice){
   $('accessHint').textContent=Endpoint.classic?'В этом разделе остались профили и плейлисты версии 0.6.1.':'У облака 0.7.0 отдельные аккаунты и плейлисты.';
   if(Endpoint.classic)$('passHelp').textContent='Сохрани пароль. Для профилей 0.6.1 сброс по почте недоступен.';
 }
 $('submitLogin').textContent=onDevice?(reg?'Создать на устройстве':'Войти на устройстве'):(reg?'Создать аккаунт':'Войти');
 $('rememberLine').hidden=onDevice||!canRemember;
 $('remedies').hidden=true;
 if(onDevice)$('social').hidden=true;
 applyAuthStage();
 updateAuthFields();
}
function changeKind(){
 if(busyAuth||profile)return;
 pendingSignup=null;resetStage=false;resetTicket='';
 registerEmailMode=true;
 onDevice=!onDevice;loginNonce++;$('rememberMe').checked=false;
 if(!onDevice){
   $('secret').value='';$('confirm').value='';
   if(!mobileApp)initGoogle();
 }
 tell('loginStatus','');showKind();
}
$('changeKind').onclick=$('tryLocal').onclick=changeKind;
$('registerByLogin').onclick=()=>{if(busyAuth)return;registerEmailMode=!registerEmailMode;showKind();$('username').focus()};
$('useLogin').onclick=()=>{const v=$('secret').value;setMode('login');$('secret').value=v;$('secret').focus()};
function showIssue(e){
 tell('loginStatus',authError(e));
 const reason=e.message;
 const ambiguous=['network','dns','timeout','service','invalid','denied','redirect','tls','offline'].includes(reason);
 $('tryLocal').hidden=onDevice||!ambiguous;
 $('useLogin').hidden=authMode!=='register'||!(ambiguous||reason==='exists'||reason==='deviceExists');
 $('remedies').hidden=$('useLogin').hidden&&$('tryLocal').hidden;
}
const toHex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
async function loginProof(login,pass){
 const enc=new TextEncoder();
 const name=toHex(await crypto.subtle.digest('SHA-256',enc.encode('FEP Music/v2/'+login.normalize('NFKC').toLowerCase())));
 const base=await crypto.subtle.importKey('raw',enc.encode(pass),'PBKDF2',false,['deriveBits']);
 const proof=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode('FEP Music/key/v2/'+name),iterations:600000},base,256);
 return {name,proof:toHex(proof)};
}
// The request's finally block enables the fields before the microtask runs.
function focusAuthCode(id){
 queueMicrotask(()=>$(id).focus());
}
function pendingAuth(flag){
 busyAuth=flag;
 for(const btn of all('#auth button:not([data-close]):not(#loginApps),#auth input'))btn.disabled=flag;
 $('accountForm').setAttribute('aria-busy',String(flag));
}
$('accountForm').onsubmit=async e=>{
 e.preventDefault();if(busyAuth)return;
 const login=$('username').value.trim(),pass=$('secret').value,attempt=loginNonce;
 if(!/^[\p{L}\p{N}_.@+-]{3,120}$/u.test(login))return tell('loginStatus','Логин от 3 символов. Подойдут буквы, цифры и знаки . _ @ + -');
 if(!pass)return tell('loginStatus','Введи пароль.');
 if(authMode==='register'&&(pass.length<10||!pass.trim()))return tell('loginStatus','Придумай пароль от 10 символов.');
 if(authMode==='register'&&$('confirm').value!==pass)return tell('loginStatus','Пароли не совпадают.');
 const reg=authMode==='register',device=onDevice,remember=!device&&canRemember&&$('rememberMe').checked;
 const emailPattern=/^[^\s@]+@(?:[a-z0-9-]+\.)+[a-z]{2,63}$/i;
 const wantsEmail=reg&&!device&&!Endpoint.classic&&registerEmailMode;
 if(wantsEmail&&!emailPattern.test(login))return tell('loginStatus','Введи email для регистрации или выбери «Регистрация по логину без почты».');
 const emailLogin=reg&&!device&&!Endpoint.classic&&(wantsEmail||login.includes('@'));
 if(emailLogin&&!emailPattern.test(login))return tell('loginStatus','Проверь адрес почты.');
 $('remedies').hidden=true;
 pendingAuth(true);tell('loginStatus',reg?'Создаём профиль…':'Входим…');
 let step='crypto';
 try{
   if(!globalThis.crypto?.subtle)throw Error('crypto');
   let data;
   if(device){step='storage';data=await MusicAccess.device(authMode,login,pass)}
   else{
     const proof=await loginProof(login,pass);
     if(attempt!==loginNonce)return;
     if(emailLogin){
       step='network';tell('loginStatus','Отправляем код на почту…');
       data=await request('registerEmail',{name:proof.name,proof:proof.proof,email:login.normalize('NFKC').toLowerCase()});
       if(attempt!==loginNonce)return;
       if(!data.pending||!data.ticket)throw Error('invalid');
       pendingSignup={ticket:data.ticket,masked:data.masked,login:login.normalize('NFKC').toLowerCase(),name:proof.name,proof:proof.proof,remember};
       $('signupMailInfo').textContent='Код отправлен на '+data.masked+'. Введи его, чтобы завершить регистрацию.';
       $('signupMailStatus').hidden=true;$('signupMailStatus').textContent='';
       $('signupCode').value='';$('secret').value='';$('confirm').value='';
       applyAuthStage();focusAuthCode('signupCode');
       return;
     }
     step='network';tell('loginStatus',reg?'Регистрируем на сервере…':'Проверяем данные…');
     data=await request(authMode,proof);
     if(remember&&/^[a-f0-9]{64}$/.test(data.key||'')){
       try{data.remembered=!!(await request('remember',{key:data.key})).ok}catch{data.missed=true}
     }
   }
   if(attempt!==loginNonce){if(!device)request('logout',{key:data.key}).catch(()=>{});return}
   step='start';
   await finishLogin(data,login);
 }catch(err){
   if(attempt!==loginNonce)return;
   if(profile&&step==='start'){clearProfile();showIssue(Error('start'));return}
   showIssue(err.name==='Error'?err:Error(step));
 }finally{pendingAuth(false)}
};
function signupText(s){const el=$('signupMailStatus');el.textContent=s;el.hidden=!s}
$('signupVerifyForm').onsubmit=async e=>{
 e.preventDefault();if(busyAuth||!pendingSignup)return;
 const p=pendingSignup,code=$('signupCode').value.trim(),attempt=loginNonce;
 if(!/^\d{6}$/.test(code))return signupText('Введи шесть цифр из письма.');
 pendingAuth(true);signupText('');
 try{
   const data=await request('registerEmailVerify',{ticket:p.ticket,code});
   if(attempt!==loginNonce)return;
   if(p.remember&&/^[a-f0-9]{64}$/.test(data.key||'')){
     try{data.remembered=!!(await request('remember',{key:data.key})).ok}catch{data.missed=true}
   }
   pendingSignup=null;
   await finishLogin(data,p.login);
 }catch(err){if(attempt===loginNonce)signupText(authError(err))}
 finally{pendingAuth(false)}
};
$('signupResend').onclick=async()=>{
 if(busyAuth||!pendingSignup)return;
 const p=pendingSignup,attempt=loginNonce;
 pendingAuth(true);signupText('Отправляем код…');
 try{
   const data=await request('registerEmail',{name:p.name,proof:p.proof,email:p.login});
   if(attempt!==loginNonce)return;
   if(data.pending&&data.ticket){
     pendingSignup={...p,ticket:data.ticket,masked:data.masked};
     $('signupMailInfo').textContent='Код отправлен на '+data.masked+'.';
     signupText('Письмо отправлено. Код действует 10 минут.');
     $('signupCode').value='';focusAuthCode('signupCode');
   }
 }catch(err){if(attempt===loginNonce)signupText(authError(err))}
 finally{pendingAuth(false)}
};
$('signupCancel').onclick=()=>{
 if(busyAuth)return;
 pendingSignup=null;$('signupVerifyForm').reset();$('signupMailStatus').hidden=true;
 setMode('register');$('username').focus();
};
$('forgot').onclick=()=>{
 if(busyAuth)return;
 pendingSignup=null;resetStage=true;resetTicket='';
 $('resetForm').reset();$('resetCodeBox').hidden=true;$('resetSend').hidden=false;
 tell('resetStatus','');applyAuthStage();$('resetEmail').focus();
};
$('resetBack').onclick=()=>{
 if(busyAuth)return;
 resetStage=false;resetTicket='';$('resetForm').reset();$('resetCodeBox').hidden=true;$('resetSend').hidden=false;
 tell('resetStatus','');setMode('login');$('username').focus();
};
async function requestResetCode(){
 if(busyAuth)return;
 const email=$('resetEmail').value.trim().toLowerCase(),attempt=loginNonce;
 if(!/^[^\s@]+@(?:[a-z0-9-]+\.)+[a-z]{2,63}$/i.test(email))return tell('resetStatus','Проверь адрес почты.');
 pendingAuth(true);tell('resetStatus','Отправляем код…');
 try{
   const data=await request('resetRequest',{email});
   if(attempt!==loginNonce)return;
   resetTicket=data.ticket||'';$('resetCodeBox').hidden=false;$('resetSend').hidden=true;
   $('resetCode').value='';focusAuthCode('resetCode');
   tell('resetStatus','Если адрес привязан, письмо отправлено. Код действует 10 минут.');
 }catch(err){if(attempt===loginNonce)tell('resetStatus',authError(err))}
 finally{pendingAuth(false)}
}
$('resetSend').onclick=requestResetCode;
$('resetForm').onsubmit=async e=>{
 e.preventDefault();if(busyAuth)return;
 if($('resetCodeBox').hidden)return requestResetCode();
 const login=$('resetLogin').value.trim(),pass=$('resetPass').value,attempt=loginNonce;
 if(!/^[\p{L}\p{N}_.@+-]{3,120}$/u.test(login))return tell('resetStatus','Логин от 3 символов.');
 if(!/^\d{6}$/.test($('resetCode').value.trim()))return tell('resetStatus','Введи шесть цифр из письма.');
 if(pass.length<10||!pass.trim())return tell('resetStatus','Придумай пароль от 10 символов.');
 if($('resetConfirm').value!==pass)return tell('resetStatus','Пароли не совпадают.');
 pendingAuth(true);tell('resetStatus','Проверяем код и меняем пароль…');
 try{
   const proof=await loginProof(login,pass);if(attempt!==loginNonce)return;
   const data=await request('resetConfirm',{ticket:resetTicket,code:$('resetCode').value.trim(),name:proof.name,proof:proof.proof});
   if(attempt!==loginNonce)return;
   resetStage=false;resetTicket='';$('resetForm').reset();$('resetCodeBox').hidden=true;$('resetSend').hidden=false;
   await finishLogin(data,login);
 }catch(err){if(attempt===loginNonce)tell('resetStatus',authError(err))}
 finally{pendingAuth(false)}
};
function loadGsi(){
 if(!googleLoading)googleLoading=new Promise((ok,no)=>{
   const s=document.createElement('script');s.src='https://accounts.google.com/gsi/client';s.async=true;
   s.onload=()=>ok(window.google.accounts.id);s.onerror=()=>{googleLoading=null;no(Error('google'))};
   document.head.append(s);
 });
 return googleLoading;
}
async function initGoogle(){
 const attempt=loginNonce;
 $('social').hidden=true;$('googleButton').replaceChildren();
 try{
   const {google:client_id,nonce}=await request('options');
   if(!client_id||attempt!==loginNonce||profile||onDevice)return;
   const g=await loadGsi();
   if(attempt!==loginNonce||profile)return;
   g.initialize({client_id,nonce,auto_select:false,ux_mode:'popup',callback:async ({credential})=>{
     if(busyAuth||profile||attempt!==loginNonce)return;
     pendingAuth(true);tell('loginStatus','Проверяем вход через Google…');
     try{
       const data=await request('google',{credential,nonce});
       if(attempt!==loginNonce){request('logout',{key:data.key}).catch(()=>{});return}
       await finishLogin(data,'Google');
     }catch{if(attempt===loginNonce){tell('loginStatus','Не удалось подтвердить вход через Google. Попробуй ещё раз.');initGoogle()}}
     finally{pendingAuth(false)}
   }});
   $('social').hidden=false;
   g.renderButton($('googleButton'),{theme:'filled_black',shape:'pill',size:'large',text:'continue_with',locale:'ru',width:Math.min(350,Math.max(215,$('accountForm').clientWidth))});
 }catch{/* Local login stays available when Google is unreachable. */}
}
$('account').onclick=()=>{
 if(!profile)setMode('login');
 updateProfileUI();openBox('auth');
 if(profile&&!profile.device)mailPanel();
};
$('auth').oncancel=e=>{if(!profile)e.preventDefault()};
$('auth').onclose=()=>{if(!profile){openBox('auth');return}loginNonce++;pendingSignup=null;resetStage=false;resetTicket='';$('accountForm').reset();$('mailForm').reset();$('verifyForm').reset();$('signupVerifyForm').reset();$('resetForm').reset();$('resetCodeBox').hidden=true;$('resetSend').hidden=false;$('googleButton').replaceChildren()};
all('[data-auth]').forEach(x=>x.onclick=()=>setMode(x.dataset.auth));
$('reveal').onclick=()=>{
 const el=$('secret');el.type=el.type==='password'?'text':'password';
 $('reveal').textContent=el.type==='password'?'Показать':'Скрыть';
};
$('openLikes').onclick=()=>{$('auth').close();setTab('favorites')};
$('logout').onclick=()=>{
 const p=profile;if(!p)return;
 clearProfile();window.google?.accounts?.id?.disableAutoSelect();
 if(p.device)p.device('logout',{key:p.key}).catch(()=>{});else request('logout',{key:p.key}).catch(()=>{});
 tell('loginStatus',p.device?'Выход выполнен. Локальный профиль сохранён.':'Выход выполнен. Избранное осталось в аккаунте.');
};
$('erase').onclick=()=>{$('eraseConfirm').hidden=false};
$('eraseNo').onclick=()=>{$('eraseConfirm').hidden=true};
$('eraseYes').onclick=async()=>{
 if(!profile||busyAuth)return;
 pendingAuth(true);const p=profile;
 try{await request('erase',{key:p.key});if(profile===p){if(p.device){try{localStorage.removeItem(flowKey())}catch{}localFlag('fep-device-used61',false)}clearProfile();notify('Профиль удалён.')}}
 catch(e){tell('loginStatus',authError(e))}finally{pendingAuth(false)}
};
window.addEventListener('focus',()=>{if(profile&&!reading&&!waiting.size&&!$('auth').open)syncFavorites()});
all('[data-close]').forEach(x=>x.onclick=()=>{if(profile||x.dataset.close!=='auth')$(x.dataset.close).close()});
$('privacyButton').onclick=()=>openBox('notice');
let installEvent;
window.addEventListener('beforeinstallprompt',e=>{if(mobileApp)return;e.preventDefault();installEvent=e;$('install').hidden=false});
$('install').onclick=async()=>{if(!installEvent)return;const p=installEvent;installEvent=null;$('install').hidden=true;await p.prompt()};

let scope='all',found=[],lastQuery='',resultsBusy=false,errorNote='',more=false,searchTimer,searchId=0,task=null;
// A failed page must not advance the cursor for its source.
const nextPages=new Map(),failedPages=new Map();
const linkLike=q=>/^https?:\/\//i.test(q);
const textQuery=()=>$('query').value.trim();
async function getJSON(url,signal){
 if(url.startsWith('/api/'))url=(await apiOrigin)+url;
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),profile?.device?6500:10500);
 const off=()=>controller.abort();
 if(signal?.aborted)off();else signal?.addEventListener('abort',off,{once:true});
 try{
   const r=await fetch(url,{signal:controller.signal,credentials:'omit'});
   if(!r.ok)throw Error('catalog');
   return await r.json();
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',off)}
}
async function fromAudius(q,offset,signal){
 const path=q?'search':'trending',params=new URLSearchParams({limit:18,offset,app_name:'FEPMusic',...(q?{query:q}:{time:'week'})});
 const {data}=await getJSON('https://api.audius.co/v1/tracks/'+path+'?'+params,signal);
 const tracks=data.filter(a=>a.is_streamable&&!a.is_stream_gated&&!a.is_unlisted&&!a.is_delete&&!a.is_private&&!a.is_scheduled_release&&!a.is_hidden&&a.title&&a.user?.name)
 .map(a=>({id:'audius:'+a.id,source:'audius',title:a.title,artist:a.user.name,verified:!!a.user.is_verified,popularity:a.play_count,remix:!!a.remix_of?.tracks?.length,genre:a.genre,mood:a.mood,tags:a.tags,bpm:a.bpm,url:'https://audius.co'+(/^\/[\w-]+\/[\w-]+$/.test(a.permalink)?a.permalink:'/tracks/'+a.id),duration:+a.duration||0,cover:a.artwork?.['480x480']||a.artwork?.['150x150']||''}));
 return {tracks,more:data.length===18};
}
function linkData(input){
 const x=new URL(input);
 if(x.protocol!=='https:'||x.username||x.password||x.port)throw Error('link');
 const p=x.pathname.replace(/\/$/,'');
 if(x.hostname==='open.spotify.com'){
   const m=p.match(/^\/(?:intl-[A-Za-z-]{2,6}\/)?(?:embed\/)?(track|playlist|album)\/([A-Za-z0-9]{22})$/);
   if(m)return {source:'spotify',id:'spotify:'+m[1]+':'+m[2],url:'https://open.spotify.com/'+m[1]+'/'+m[2],title:({track:'Трек',album:'Альбом',playlist:'Плейлист'})[m[1]]+' · '+m[2].slice(0,6),artist:'Spotify',cover:''};
 }
 if(['soundcloud.com','www.soundcloud.com','m.soundcloud.com'].includes(x.hostname)){
   const m=p.match(/^\/([\w-]{1,90})\/((?:sets\/)?[\w-]{1,180})$/);
   if(m&&!['search','discover','stream','you','charts','settings','signin','upload','messages','oauth','connect'].includes(m[1]))return {source:'soundcloud',id:'soundcloud:'+p.slice(1).toLowerCase(),url:'https://soundcloud.com'+p,title:m[2].replace(/^sets\//,'').replace(/-/g,' '),artist:m[1],cover:''};
 }
 throw Error('link');
}
async function appleSearch(q,start,signal){
 const params=new URLSearchParams({term:q.slice(0,100)||'The Weeknd',media:'music',entity:'song',country:'US',limit:18,offset:start});
 const {results}=await getJSON('https://itunes.apple.com/search?'+params,signal);
 const tracks=results.filter(a=>a.kind==='song'&&a.trackViewUrl&&a.trackName&&a.artistName&&Number.isSafeInteger(a.trackId)).map(t=>{
   const url=new URL(t.trackViewUrl);url.searchParams.delete('uo');
   return {id:'apple:'+t.trackId,source:'apple',genre:t.primaryGenreName,title:t.trackName,artist:t.artistName,duration:Math.round(t.trackTimeMillis/1000),url:url.href,cover:t.artworkUrl100||''};
 });
 return {tracks,more:results.length===18};
}
async function lookup(src,q,start,signal){
 if(src==='embed'){
   try{return await resolveLink(q,signal)}catch{}
   const ref=linkData(q);
   try{return await getJSON('/api/embed?link='+encodeURIComponent(ref.url),signal)}catch{
     if(signal.aborted)throw Error('cancelled');
     return {tracks:[ref],note:'Название не удалось загрузить. Проверь трек в плеере сервиса.'};
   }
 }
 const params=new URLSearchParams({src,q:q.slice(0,100),offset:start});

 try{
   const data=await getJSON('/api/search?'+params,signal);
   if(src==='deezer'&&data.tracks?.length===0&&q&&start===0)return await appleSearch(q,start,signal);
   return data;
 }catch(e){
   if(signal.aborted)throw e;
   if(src==='audius')return await fromAudius(q.slice(0,100),start,signal);
   if(src!=='deezer')throw e;
   return appleSearch(q,start,signal);
 }
}
function cancelSearch(){clearTimeout(searchTimer);task?.abort();searchId++;resultsBusy=false}
function schedule(){
 if(tab!=='online'){render();return}
 cancelSearch();errorNote='';resultsBusy=true;found=[];more=false;render();
 searchTimer=setTimeout(()=>search(),430);
}
function search(append=false,retry=false){
 if(tab!=='online'){render();return}
 cancelSearch();
 const id=searchId,q=lastQuery=textQuery(),link=linkLike(q);
 if(!append){
   found=[];nextPages.clear();failedPages.clear();$('list').scrollTop=0;
   const sources=link?['embed']:scope==='all'?['audius']:[scope];
   if(!link&&Vault.enabled()&&['all','audius'].includes(scope))sources.push('upload');
   for(const src of sources)nextPages.set(src,0);
 }
 const pages=[...(retry?failedPages:nextPages)];
 if(!pages.length)return;
 task=new AbortController();const signal=task.signal;
 const blocks=[],start=found.slice();
 let left=pages.length;
 more=false;resultsBusy=true;errorNote='';render();
 pages.forEach(async([src,offset],i)=>{
   try{
     const r=await lookup(src,q,offset,signal);
     if(id!==searchId)return;
     blocks[i]=[...collect(r.tracks).values()];
     failedPages.delete(src);
     if(r.more&&offset<(src==='upload'?99990:180))nextPages.set(src,offset+18);
     else nextPages.delete(src);
     if(r.note)errorNote=r.note;
   }catch{
     if(id===searchId){failedPages.set(src,offset);nextPages.delete(src)}
   }
   finally{
     if(id!==searchId)return;
     const out=Discovery.rank([...start,...blocks.flatMap(block=>block||[])],q);
     resultsBusy=--left>0;
     found=out;
     more=nextPages.size>0;
     if(!resultsBusy&&failedPages.size){
       const names=[...failedPages.keys()].map(src=>providers[src]||'ссылка');
       errorNote=link?'Нужна публичная ссылка на трек, плейлист или альбом Spotify или SoundCloud.':
         'Не удалось загрузить '+names.join(', ')+'.'+(found.length?'':' Проверь подключение или открой «Мои».');
     }
     render();
   }
 });
}
function setTab(which){
 if(ready04)page04('results',which);
 const changed=tab!==which;
 if(!changed&&which==='online'&&resultsBusy)return;
 if(changed&&resultsBusy)found=[];
 tab=which;cancelSearch();
 if(changed)$('query').value=which==='online'?lastQuery:'';
 $('list').scrollTop=0;
 if(which==='online'&&(!found.length||textQuery()!==lastQuery))search();else render();
 if(which==='favorites'&&profile)syncFavorites();if(which==='lists')refreshLists(true);
}
function render(){
 const s=textQuery(),online=tab==='online',likes=tab==='favorites',link=linkLike(s);
 const kw=lower(s).split(/\s+/);
 const data=tab==='wave'?wave:tab==='lists'?shelfTracks:likes?[...fav().values(),...(!profile?tracks.filter(t=>t.local&&liked(t)):[])]:tracks.filter(t=>t.kind===tab);
 const items=online?found:data.filter(t=>kw.every(w=>lower(t.title+' '+t.artist).includes(w)));
 const working=online?resultsBusy:tab==='wave'?waveBusy:tab==='lists'?listBusy:likes&&reading;
 $('libraryName').textContent=({wave:'Мой поток',lists:'Плейлисты',online:'Поиск музыки',favorites:'Избранное',music:'Моя музыка'})[tab];
 drawExtras();$('resultsLabel').textContent=tab==='wave'?'Дальше в потоке':tab==='lists'?(selectedShelf()?.name||'Мои плейлисты'):online?(link?'По ссылке':s?'Результаты поиска':found[0]?.source==='apple'?'Подборка · The Weeknd':'Сейчас слушают'):likes?(profile?.device?'На устройстве':profile?'В аккаунте':'На устройстве'):'На устройстве';
 $('counter').textContent=working?'Загрузка…':plural(items.length,['трек','трека','треков']);
 $('query').placeholder=online?(matchMedia('(max-width:375px)').matches?'Трек или исполнитель':'Трек, исполнитель или ссылка'):'Поиск в этом разделе';
 $('scopes').hidden=!online||link;
 $('find').hidden=!online;
 $('also').hidden=!online||!s||link;
 if(!$('also').hidden){
   $('spFind').href='https://open.spotify.com/search/'+encodeURIComponent(s);
   $('scFind').href='https://soundcloud.com/search/sounds?q='+encodeURIComponent(s);
 }
 document.querySelector('.foot').hidden=tab!=='music';
 all('[data-tab]').forEach(x=>press(x,x.dataset.tab===tab));
 all('[data-scope]').forEach(x=>press(x,x.dataset.scope===scope));

 const alert=$('cloudNotice');
 alert.hidden=!likes||!!profile&&!cloudMessage;
 if(!alert.hidden){
   alert.textContent=profile?cloudMessage:'Гостевой режим. Избранное хранится в этом браузере.';
   const action=tag('button','',profile?'Обновить':'Войти');
   action.onclick=()=>profile?syncFavorites():$('account').click();alert.append(action);
 }
 tell('statusLine',online?errorNote:'');
 if(online&&errorNote&&!link&&failedPages.size){const retry=tag('button','','Повторить');retry.onclick=()=>search(true,true);$('statusLine').append(retry)}
 const block=document.createDocumentFragment();
 if(!items.length&&!(online&&errorNote&&!working)){
   if(working)block.append(tag('p','empty',likes?'Получаем избранное…':'Ищем музыку…'));
   else if(online||s)block.append(emptyState('search','Ничего не нашлось','Попробуй другое название или имя исполнителя.'));
   else if(likes)block.append(emptyState('favorites','В избранном пока пусто','Нажми на сердечко рядом с треком, чтобы сохранить его здесь.'));
   else if(tab==='lists')block.append(tag('p','empty','Нажми «Перенести», чтобы добавить плейлист из другого сервиса.'));
   else if(tab==='wave')block.append(tag('p','empty','Выбери основу и нажми «Слушать поток».'));
   else block.append(tag('p','empty','Добавь музыку с устройства.'));
 }
 for(const t of items){
   const item=tag('div','row'),pick=tag('button','pick'),thumb=tag('span','thumb'),info=tag('span','names'),like=tag('button','heart');
   item.dataset.id=t.id;setCover(thumb,t);
   const name=tag('strong','',t.title),artist=tag('small','',t.artist+(t.versionTag?' · '+t.versionTag:'')+(remote(t)&&providers[t.source]!==t.artist?' · '+providers[t.source]:''));
   const dur=tag('span','dur');
   dur.append(tag('span','durationValue',widget(t)&&t.source!=='apple'?'↗':t.duration?secs(t.duration):'–:––'));
   if(t.source==='audius'||t.source==='deezer'||t.source==='apple')dur.prepend(tag('small',t.source==='audius'?'full':'',t.source==='audius'?'Целиком':'Фрагмент'));
   info.append(name,artist);pick.append(thumb,info,dur);
   pick.title=t.title+' — '+t.artist;
   if(tab==='wave'&&t.why)artist.textContent=t.artist+' · '+t.why;
   pick.onclick=()=>{
     mode=tab;historyIds=[];bag=[];
     const same=cur.id===t.id;
     lineUp=items.filter(a=>a.kind===t.kind&&(!widget(a)||widget(t))).map(a=>a.id===cur.id?cur:a);
     if(same)toggle();else choose(t,true);
   };
   like.innerHTML=ic('heart');heart(like,t);like.onclick=()=>toggleStar(t);
   if(t.local&&profile)like.hidden=true;
   item.append(pick,like);
   if(t.source==='upload')item.append(Vault.more(t));
   if(tab==='wave'){const skip=tag('button','ban','×');label(skip,'Не рекомендовать · '+t.title);skip.onclick=()=>reject(t);item.append(skip)}
   if(t.local){
     const del=tag('button','remove');del.innerHTML=ic('close');label(del,'Убрать только из плеера · '+t.title);
     del.onclick=()=>removeLocal(t);item.append(del);
   }
   block.append(item);
 }
 if(online&&more&&!working){const b=tag('button','more','Показать ещё');b.onclick=()=>search(true);block.append(b)}
 const pos=$('list').scrollTop;
 $('list').replaceChildren(block);$('list').scrollTop=pos;
 $('list').setAttribute('aria-busy',String(!!working));refreshPlay();
}
$('query').oninput=schedule;
$('query').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();search();$('query').blur()}};
$('find').onclick=()=>search();
all('[data-tab]').forEach(btn=>btn.onclick=()=>setTab(btn.dataset.tab));
all('[data-scope]').forEach(btn=>btn.onclick=()=>{scope=btn.dataset.scope;search()});
let lists=[],shelfId='',shelfTracks=[],listBusy=false,listEpoch=0,wave=[],waveBusy=false,waveEpoch=0;
let blocked=new Set(),recent=[],flavor='match',round=0,importEpoch=0,preview=[],mailTime=0;
const selectedShelf=()=>lists.find(x=>x.id===shelfId);
const uniqueById=tracks=>[...new Map(tracks.map(t=>[t.id,t])).values()];
function readGuest(key){try{const arr=JSON.parse(localStorage.getItem('fep-v3-'+key));return Array.isArray(arr)?arr:[]}catch{return []}}
function putGuest(key,arr){localStorage.setItem('fep-v3-'+key,JSON.stringify(arr))}
function resetExtras(){
 ++listEpoch;++waveEpoch;++importEpoch;
 lists=[];shelfId='';shelfTracks=[];wave=[];recent=[];blocked=new Set();round=0;mailTime=0;
 listBusy=waveBusy=false;preview=[];$('choices').replaceChildren();$('incoming').value='';$('mixName').value='';
 $('seed').replaceChildren(new Option('Избранное',''));$('mailForm').reset();$('verifyForm').reset();
 tell('waveNote','');tell('shelfStatus','');tell('mailStatus','');tell('verified','');
 restoreFlow();shelfSync=profile?refreshLists(false):Promise.resolve();
}
function setSeeds(){
 const was=preferredSeed;
 const frag=document.createDocumentFragment();frag.append(new Option('Избранное',''));
 for(const list of lists)frag.append(new Option(list.name,list.id));
 $('seed').replaceChildren(frag);
 if(lists.some(l=>l.id===was))$('seed').value=was;else if(was)preferredSeed='';
}
function drawExtras(){
 $('waveControls').hidden=tab!=='wave';$('waveBanner').hidden=tab!=='wave';
 $('shelves').hidden=tab!=='lists';$('quickImport').hidden=tab!=='favorites'||!fav().size;
 $('listActions').hidden=!shelfTracks.length||listBusy;
 $('waveStart').disabled=waveBusy;$('refreshWave').disabled=waveBusy;
 $('waveStart').querySelector('b').textContent=waveBusy?'Собираю поток…':inFlow()&&playing()?'Пауза':inFlow()?'Продолжить':'Слушать поток';
 $('waveCaption').textContent=waveBusy?'Подбираю музыку…':inFlow()&&playing()?'Сейчас играет':$('seed').value?'По плейлисту':fav().size?'На основе избранного':'Открывай новую музыку';
 all('[data-flavor]').forEach(x=>press(x,x.dataset.flavor===flavor));
 if(tab!=='lists')return;
 const frag=document.createDocumentFragment();
 for(const l of lists){
   const b=tag('button','',l.name+' · '+l.count);
   press(b,shelfId===l.id);b.onclick=()=>loadShelf(l.id);
   frag.append(b);
 }
 $('shelfButtons').replaceChildren(frag);
}
async function tracksOf(id,p=profile){
 if(!id)return [...fav().values()].filter(t=>t.kind==='music'&&remote(t));
 const items=p?(await request('getList',{key:p.key,id})).tracks:lists.find(l=>l.id===id)?.items;
 return [...collect(items||[]).values()];
}
async function loadShelf(id){
 const p=profile,gen=++listEpoch;shelfId=id;shelfTracks=[];listBusy=true;
 $('deleteList').textContent='Удалить';$('query').value='';tell('shelfStatus','');render();
 try{const items=await tracksOf(id,p);if(gen===listEpoch&&p===profile)shelfTracks=items}
 catch{if(gen===listEpoch)tell('shelfStatus','Не удалось получить плейлист. Выбери его ещё раз.')}
 finally{if(gen===listEpoch){listBusy=false;render()}}
}
async function refreshLists(openFirst){
 const p=profile,gen=++listEpoch;
 listBusy=openFirst;tell('shelfStatus','');if(openFirst)render();
 try{
   if(p){
     const result=await request('shelves',{key:p.key});
     if(gen!==listEpoch||p!==profile)return;
     lists=result.lists;blocked=new Set(result.blocked);
   }else lists=readGuest('lists');
   setSeeds();
   if(openFirst&&lists.length){await loadShelf(selectedShelf()?.id||lists[0].id);return}
   if(!lists.length){shelfTracks=[];shelfId=''}
 }catch{if(gen===listEpoch)tell('shelfStatus','Не удалось обновить плейлисты. Открой этот раздел ещё раз.')}
 finally{if(gen===listEpoch){listBusy=false;render()}}
}
function startSet(source,items){
 if(!items.length)return;
 mode=source;historyIds=[];bag=[];mix=false;press($('shuffle'),false);
 lineUp=items.filter(t=>!widget(t));
 if(!lineUp.length)lineUp=items.slice();
 choose(lineUp[0],true);
}
$('runList').onclick=()=>startSet('lists',shelfTracks);
$('deleteList').onclick=async()=>{
 if(!shelfId)return;
 const b=$('deleteList'),id=shelfId,p=profile;
 if(b.textContent!=='Подтвердить'){b.textContent='Подтвердить';setTimeout(()=>{if(shelfId===id)b.textContent='Удалить'},5000);return}
 b.disabled=true;
 try{
   if(p)await request('dropList',{key:p.key,id});
   else putGuest('lists',lists.filter(l=>l.id!==id));
   if(p===profile){shelfId='';shelfTracks=[];await refreshLists(true);notify('Плейлист удалён. Лайки сохранены.')}
 }catch{notify('Не удалось удалить подборку.')}finally{b.disabled=false;b.textContent='Удалить'}
};
async function copyText(s){
 try{await navigator.clipboard.writeText(s);notify('Скопировано')}
 catch{
   const a=tag('textarea');a.value=s;a.style.position='fixed';a.style.top='0';a.style.opacity='0';
   document.body.append(a);a.select();let ok=false;try{ok=document.execCommand('copy')}catch{}a.remove();
   if(ok)notify('Скопировано');else{openImport(s);$('incoming').select();tell('importStatus','Выдели текст и выбери «Копировать».')}
 }
}
const copySet=items=>copyText(items.map(t=>t.url||t.artist+' — '+t.title).join('\n'));
$('copySong').onclick=()=>{if(cur.url)copyText(cur.url)};
$('copyLikes').onclick=()=>copySet([...fav().values()]);
$('shareList').onclick=()=>copySet(shelfTracks);
$('fromLikes').onclick=()=>{openImport('');showPreview([...fav().values()].slice(0,100).map(t=>({t,checked:true})),'Из избранного',fav().size>100?'Первые 100 записей.':'')};
function mailText(s){tell('mailStatus',s)}
async function mailPanel(){
 const p=profile;if(!p)return;
 mailChanging=false;$('mailForm').hidden=true;$('verifyForm').hidden=true;$('changeMail').hidden=true;tell('verified','');mailText('Проверяем адрес…');
 try{
   const a=await request('contact',{key:p.key});if(profile!==p)return;
   if(a.masked){tell('verified','✓ '+a.masked);mailText('Адрес подтверждён.');$('changeMail').hidden=Endpoint.classic;return}
   if(!a.ready){mailText('Привязка будет доступна после подключения отправителя писем.');return}
   $('mailForm').hidden=false;
   $('verifyForm').hidden=Date.now()-mailTime>600000;
   mailText('Код придёт на указанный адрес. Логин останется прежним.');
 }catch{if(profile===p)mailText('Не удалось получить статус почты.')}
}
function mailError(e){
 return ({'bad-code':'Неверный код. Проверь шесть цифр.','mail-off':'Отправка пока не подключена.','mail-format':'Проверь адрес почты.',expired:'Код устарел или попытки закончились. Запроси новый.',already:'Этот адрес или профиль уже привязан.','mail-taken':'Этот адрес уже привязан к другому аккаунту.',wait:'Подожди перед повторной отправкой. Число запросов ограничено.','mail-failed':'Почтовый сервис не принял письмо. Попробуй позже.'})[e.message]||'Проверь подключение и повтори попытку.';
}
$('changeMail').onclick=()=>{
 if(busyAuth||!profile)return;
 mailChanging=true;$('mailForm').hidden=false;$('mailForm').reset();$('verifyForm').hidden=true;
 mailText('Введи новый адрес. Код придёт на него.');$('mailAddress').focus();
};
$('mailForm').onsubmit=async e=>{
 e.preventDefault();const p=profile;if(!p)return;
 if(Date.now()-mailTime<60000)return mailText('Повторная отправка через '+Math.ceil((60000-Date.now()+mailTime)/1000)+' с.');
 $('askCode').disabled=true;mailText('Отправляем письмо…');
 try{
   const fields={key:p.key,email:$('mailAddress').value.trim()};if(mailChanging)fields.change=true;
   const r=await request('sendCode',fields);if(p!==profile)return;
   if(r.sent){mailTime=Date.now();$('verifyForm').hidden=false;$('mailCode').value='';$('mailCode').focus();mailText('Письмо отправлено на '+r.masked+'. Код действует 10 минут.');$('askCode').textContent='Отправить ещё раз'}
 }catch(err){if(profile===p)mailText(mailError(err))}
 finally{$('askCode').disabled=false}
};
$('verifyForm').onsubmit=async e=>{
 e.preventDefault();const p=profile;if(!p)return;
 $('verifyBtn').disabled=true;
 try{const r=await request('verifyCode',{key:p.key,code:$('mailCode').value.trim()});if(p===profile&&r.verified){$('mailForm').reset();$('verifyForm').reset();await mailPanel()}}
 catch(err){if(profile===p)mailText(mailError(err))}finally{$('verifyBtn').disabled=false}
};
const norm=s=>lower(String(s||'')).normalize('NFKC').replace(/[^\p{L}\d]+/gu,' ').trim();
const canonical=t=>norm(t.artist)+'|'+norm(t.title);
function spotifyUri(s){return s.replace(/^spotify:(track|album|playlist):([A-Za-z0-9]{22})$/,'https://open.spotify.com/$1/$2')}
async function resolveLink(raw,signal){
 const input=spotifyUri(raw.trim()),addr=new URL(input);
 if(addr.protocol!=='https:'||addr.username||addr.password||addr.port)throw Error('link');
 if(!/^(?:(?:www\.|m\.)?soundcloud\.com|on\.soundcloud\.com|spotify\.link|open\.spotify\.com|(?:www\.)?audius\.co|(?:www\.|link\.)?deezer\.com|deezer\.page\.link|music\.apple\.com)$/.test(addr.hostname))throw Error('link');
 addr.hash='';
 for(const k of [...addr.searchParams.keys()])if(!(addr.hostname==='music.apple.com'&&k==='i'))addr.searchParams.delete(k);
 return getJSON('/api/import?link='+encodeURIComponent(addr.href),signal);
}
function csvRow(row,sep){
 const values=[];let str='',quoted=false;
 for(let i=0;i<row.length;i++){
   const ch=row[i];
   if(ch==='"'){if(quoted&&row[i+1]==='"'){str+='"';i++}else quoted=!quoted}
   else if(ch===sep&&!quoted){values.push(str.trim());str=''}else str+=ch;
 }
 values.push(str.trim());return values;
}
function importedRow(name,artist,url){
 const title=String(name||'').trim(),by=String(artist||'').trim(),ref=spotifyUri(String(url||'').trim());
 if(/^https:\/\/open.spotify.com\/track\/[a-zA-Z0-9]{22}(?:\?.*)?$/.test(ref)&&title&&by){
   return {t:song({...linkData(ref),title,artist:by}),label:title};
 }
 if(ref.startsWith('https://'))return {url:ref,label:title||ref};
 return {title,by,label:by?by+' — '+title:title};
}
function parseRows(input){
 const text=input.trim().replace(/^\uFEFF/,'');
 if(!text)return [];
 if(/^[\[{]/.test(text)){
   const raw=JSON.parse(text),data=Array.isArray(raw)?raw:raw.tracks?.items||raw.tracks||raw.items||raw.playlists?.[0]?.items;
   if(!Array.isArray(data))throw Error('format');
   return data.map(r=>{
     if(typeof r==='string')return rawLine(r);
     const t=r?.track||r||{},by=t.artistName||t.artist?.name||t.artists?.map?.(a=>a.name||a).join(', ')||t.artist||t.master_metadata_album_artist_name;
     return importedRow(t.trackName||t.name||t.title||t.master_metadata_track_name,by,t.external_urls?.spotify||t.uri||t.spotify_track_uri||t.url);
   }).filter(r=>r?.title||r?.url||r?.t);
 }
 const rows=text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 const header=rows[0];const sep=['\t',';',','].sort((a,b)=>header.split(b).length-header.split(a).length)[0];
 const fields=csvRow(header,sep).map(norm);
 const title=fields.findIndex(v=>/^(track name|track title|title|song|name|название|название трека|трек)$/.test(v));
 const artist=fields.findIndex(v=>/^(artist|artist name|artist names|artist name s|artists|исполнитель|исполнители|артист)$/.test(v));
 const url=fields.findIndex(v=>/^((spotify |track )?(uri|url)|link|ссылка)$/.test(v));
 if(fields.length>1&&(url>=0||title>=0&&artist>=0))return rows.slice(1).map(row=>{const v=csvRow(row,sep);return importedRow(v[title],v[artist],v[url])}).filter(r=>r.label);
 return rows.filter(x=>!x.startsWith('#')).map(rawLine).filter(Boolean);
}
function rawLine(line){
 if(/^(?:[a-z]:[\\/]|\/|file:|content:|\\\\)/i.test(line)||/\.(?:flac|mp3|wav|m4a|ogg|aac)$/i.test(line))return null;
 const link=line.match(/https:\/\/[^\s<>"\]]+|spotify:(?:track|album|playlist):[0-9a-zA-Z]{22}/)?.[0];
 if(link)return importedRow('','',link.replace(/[),.;]+$/,''));
 const s=line.replace(/^\d+[.)]\s+/,'').split(/\s+[—–-]\s+|\t/);
 return s.length>=2?importedRow(s.slice(1).join(' - '),s[0]):importedRow(line,'');
}
function pickMatch(target,items){
 const by=norm(target.by),title=norm(target.title);
 if(!title)return null;
 const matches=Discovery.rank(items,[target.by,target.title].filter(Boolean).join(' ')).map(t=>{
   const a=norm(t.artist),b=norm(t.title),sameTitle=b===title;
   const named=by&&a===by;
   const score=(sameTitle?60:0)+(named?40:by&&a.length>2&&(' '+by+' ').includes(' '+a+' ')?24:0);
   return {score,t};
 }).filter(x=>x.score>=60).sort((a,b)=>b.score-a.score);
 return matches[0]||null;
}
async function matchLine(r,signal){
 if(r.t)return {rows:[{t:r.t,checked:true}]};
 if(r.url){
   const data=await resolveLink(r.url,signal);
   const songs=[...collect(data.tracks).values()];
   if(!songs.length)throw Error('none');
   return {rows:songs.map(t=>({t,checked:true})),name:data.name,note:data.partial?'Первые 100 записей.':data.embed?'Ссылка добавляется как один встроенный плеер.':''};
 }
 const q=(r.by+' '+r.title).trim().slice(0,100);
 if(!q)throw Error('empty');
 let best=null;
 for(const src of ['audius','deezer']){
   try{
     const res=await lookup(src,q,0,signal);
     const candidate=pickMatch(r,[...collect(res.tracks).values()]);
     if(candidate&&(!best||candidate.score>best.score))best=candidate;
     if(best?.score===100)break;
   }catch{if(signal.aborted)throw Error('aborted')}
 }
 if(!best)throw Error('none');
 return {rows:[{t:best.t,checked:best.score===100,caution:best.score===100?'':'Сверь с «'+r.label+'»'}]};
}
function openImport(text){
 ++importEpoch;preview=[];$('incoming').value=text;$('mixName').value='';$('previewPart').hidden=true;$('parseList').disabled=false;
 $('choices').replaceChildren();tell('importStatus','');openBox('links');$('incoming').focus();
}
function updateChecks(){
 const n=preview.filter(x=>x.checked).length;
 $('saveList').disabled=!n;$('saveList').textContent=n?'Сохранить · '+n:'Выбери треки';
 $('selectTracks').textContent=n?'Снять выбор':'Выбрать все';
}
function showPreview(rows,name,detail=''){
 const ids=new Set(),names=new Set();
 preview=[];let misses=0,dupes=0,overflow=0,uncertain=0;
 for(const item of rows){
   const t=item.t;
   if(!t){misses++;continue}
   const identity=canonical(t);
   if(ids.has(t.id)||(t.source!=='spotify'&&names.has(identity))){dupes++;continue}
   if(preview.length===100){overflow++;continue}
   ids.add(t.id);names.add(identity);preview.push(item);if(!item.checked)uncertain++;
 }
 const frag=document.createDocumentFragment();
 for(const entry of preview){
   const t=entry.t,labelEl=tag('label','checkRow'),box=tag('input'),span=tag('span','checkText');box.type='checkbox';box.checked=entry.checked;
   box.onchange=()=>{entry.checked=box.checked;updateChecks()};
   span.append(tag('b','',t.title),tag('small','',t.artist+' · '+(providers[t.source]||'FEP Music')+(entry.caution?' · '+entry.caution:'')));
   labelEl.append(box,span);frag.append(labelEl);
 }
 for(const r of rows.filter(x=>!x.t).slice(0,15))frag.append(tag('small','unmatched','Не найдено · '+r.label.slice(0,120)));
 $('choices').replaceChildren(frag);
 $('previewPart').hidden=false;$('mixName').value=(name||'Моя подборка').slice(0,64);
 $('whereSaved').textContent=profile?'Плейлист сохранится в твоём профиле.':'Гостевой режим. Плейлист сохранится только здесь.';
 tell('importStatus',['Найдено '+preview.length,misses?'не найдено '+misses:'',dupes?'повторов '+dupes:'',uncertain?'на проверку '+uncertain:'',overflow?'лишних '+overflow:'',detail].filter(Boolean).join(' · '));
 updateChecks();
}
let importTask;
$('getLink').onclick=()=>openImport('');
window.fepReceive=text=>{if(typeof text==='string'&&text.trim()){if(!profile){sharedAfterLogin=text.slice(0,40000);return}if($('auth').open)$('auth').close();openImport(text.slice(0,40000))}};
$('links').onclose=()=>{importTask?.abort();++importEpoch;$('listFile').value=''};
$('uploadList').onclick=()=>$('listFile').click();
$('listFile').onchange=async e=>{
 const f=e.target.files[0];if(!f)return;
 if(f.size>1500000)return tell('importStatus','Выбери файл до 1,5 МБ.');
 try{
   const text=await f.text(),rows=parseRows(text);
   $('incoming').value=rows.slice(0,100).map(r=>r.t?r.t.url:r.url||r.label).join('\n');
   await inspectRows(rows,f.name.replace(/\.[^.]+$/,''));
 }catch{tell('importStatus','Не удалось прочитать список. Проверь формат файла.')}
};
$('incoming').oninput=()=>{++importEpoch;importTask?.abort();$('parseList').disabled=false;$('previewPart').hidden=true;tell('importStatus','')};
$('parseList').onclick=()=>{try{inspectRows(parseRows($('incoming').value))}catch{tell('importStatus','Проверь формат списка.')}};
async function inspectRows(entries,name){
 if(!entries.length)return tell('importStatus','Вставь ссылку или название и исполнителя.');
 if(entries.length>100)return tell('importStatus','В списке '+entries.length+' строк. Раздели его на части до 100 треков.');
 const epoch=++importEpoch;
 importTask?.abort();importTask=new AbortController();const signal=importTask.signal;
 let next=0,complete=0;const batches=[];
 $('parseList').disabled=true;$('previewPart').hidden=true;tell('importStatus','Проверяем треки…');
 async function worker(){
   while(next<entries.length&&epoch===importEpoch){
     const idx=next++,row=entries[idx];
     try{batches[idx]=await matchLine(row,signal)}
     catch{batches[idx]={rows:[{label:row.label||'Не распознано'}]}}
     if(epoch!==importEpoch)return;
     tell('importStatus','Проверено '+(++complete)+' из '+entries.length);
   }
 }
 await Promise.all([worker(),worker(),worker()]);
 if(epoch!==importEpoch)return;
 $('parseList').disabled=false;
 showPreview(batches.flatMap(b=>b.rows),name||(entries.length===1?batches[0].name:''),[...new Set(batches.map(b=>b.note).filter(Boolean))].join(' '));
}
$('selectTracks').onclick=()=>{
 const on=!preview.some(t=>t.checked);
 all('#choices input').forEach((el,i)=>{el.checked=on;preview[i].checked=on});updateChecks();
};
$('saveList').onclick=async()=>{
 const p=profile,gen=importEpoch,title=$('mixName').value.trim().slice(0,64)||'Моя подборка';
 const items=preview.filter(x=>x.checked).map(x=>compact(x.t));
 if(!items.length||items.length>100)return;
 $('saveList').disabled=true;
 try{
   let id;
   if(p){id=(await request('createList',{key:p.key,title,items})).id}
   else{
     if(lists.length>=30)throw Error('max-lists');
     id=crypto.randomUUID();putGuest('lists',[{id,name:title,count:items.length,items},...lists]);
   }
   if(profile!==p)return;
   if(gen===importEpoch){$('links').close();shelfId=id;setTab('lists');notify('Сохранено в «Плейлисты» · '+items.length)}
   else refreshLists(false);
 }catch(e){if(gen===importEpoch)tell('importStatus',e.message==='max-lists'?'Можно хранить до 30 плейлистов.':e.message==='long'?'Список слишком большой. Раздели его на части.':'Не удалось сохранить плейлист. Проверь соединение и свободное место.')}
 finally{$('saveList').disabled=false}
};
function counts(values){
 const m=new Map();
 for(const x of values)if(x)m.set(x,(m.get(x)||0)+1);
 return [...m].sort((a,b)=>b[1]-a[1]);
}
const words=t=>String(t.tags||'').split(/[,;#]/).map(norm).filter(x=>x.length>2);
function preferences(seeds){
 const source=seeds.filter(t=>remote(t));
 const artists=counts(source.map(t=>t.artist).filter(a=>a&&!Object.values(providers).includes(a)));
 const genres=counts(source.map(t=>t.genre));
 const bpms=source.map(t=>t.bpm).filter(n=>n>45&&n<230).sort((a,b)=>a-b);
 const moods=counts(source.map(t=>norm(t.mood)));
 const tags=counts(source.flatMap(words));
 return {artists,genres,tags,moods,bpm:bpms[Math.floor(bpms.length/2)]||0};
}
let preferredSeed='',waveCtrl,flowDirty=true,flowFailures=new Set(),stallTimer;
const flowKey=()=>profile?'fep-flow6:'+profile.settings:'';
const inFlow=()=>mode==='wave'&&!flowDirty&&wave.some(t=>t.id===cur.id);
function restoreFlow(){
 let v={};try{if(profile)v=JSON.parse(localStorage.getItem(flowKey()))||{}}catch{}
 preferredSeed=typeof v.seed==='string'?v.seed:'';
 flavor=['match','new','slow','fast'].includes(v.flavor)?v.flavor:'match';
 $('flowGenre').value=v.genre||'';if($('flowGenre').selectedIndex<0)$('flowGenre').selectedIndex=0;
 $('flowClips').checked=v.clips===true;
 recent=Array.isArray(v.recent)?v.recent.slice(0,55):[];
 flowDirty=true;flowFailures.clear();keepHome=false;
}
function saveFlow(){
 if(!profile)return;
 try{localStorage.setItem(flowKey(),JSON.stringify({seed:preferredSeed,flavor,genre:$('flowGenre').value,clips:$('flowClips').checked,recent}))}catch{}
}
function changeFlow(){
 waveCtrl?.abort();++waveEpoch;waveBusy=false;flowDirty=true;wave=[];keepHome=false;
 saveFlow();tell('waveNote','Нажми «Слушать поток», чтобы применить настройки.');render();
}
async function buildWave(start=false,extend=false){
 if(!profile||waveBusy)return;
 const id=++waveEpoch,p=profile,stamp=sel,fromHome=keepHome;
 waveCtrl?.abort();waveCtrl=new AbortController();
 const signal=waveCtrl.signal,stale=()=>id!==waveEpoch||p!==profile;
 waveBusy=true;if(!extend&&!fromHome){setTab('wave');$('query').value=''}
 tell('waveNote','Подбираю музыку по артистам, жанрам и темпу…');render();
 let timer;
 try{
   await Promise.all([librarySync,shelfSync]);if(stale())return;
   const seedId=preferredSeed,genre=$('flowGenre').value,clips=$('flowClips').checked;
   if(!seedId&&cloudMessage&&!cloud.size){await syncFavorites();if(stale())return;if(cloudMessage)throw Error('sync')}
   const seeds=await tracksOf(seedId,p);
   if(stale())return;
   if(seedId&&!seeds.length){wave=[];tell('waveNote','Плейлист пуст. Выбери другой в настройках потока.');return}
   const fallback=!seeds.length;
   if(fallback&&remote(cur)&&mode!=='wave')seeds.push(cur);
   const pref=preferences(seeds.filter(t=>t.source!=='upload')),n=round++%6,tasks=[];
   const names=pref.artists.map(a=>a[0]);
   const artists=names.length?[...new Set([names[0],names[(n+1)%names.length]])]:[];
   const fetchTracks=(src,q,offset=0)=>profile?.device?lookup(src,q,offset,signal):getJSON('/api/search?'+new URLSearchParams({src,q:q.slice(0,100),offset}),signal);
   for(const artist of artists){
     tasks.push(fetchTracks('audius',artist));
     if(!genre&&clips)tasks.push(fetchTracks('deezer',artist,n%2*18));
   }
   if(Vault.enabled())tasks.push(fetchTracks('upload',genre||'',0));
   const dzSeeds=seeds.filter(t=>t.source==='deezer');
   if(dzSeeds.length&&!genre&&clips){
     const key=dzSeeds[n%dzSeeds.length].id.slice(7);
     tasks.push(getJSON('/api/search?src=radio&id='+key+'&offset='+(n%2*12),signal)
       .then(r=>({tracks:(r.tracks||[]).map(t=>({...t,related:true}))})));
   }
   const genres=genre?[genre]:pref.genres.slice(0,2).map(([v])=>v);
   if(!genres.length)genres.push(flavor==='slow'?'Lo-Fi':flavor==='fast'?'Dance':'');
   for(const g of genres)tasks.push(getJSON('/api/import?'+new URLSearchParams({kind:'genre',g,n}),signal));
   if(!genre&&!homeSongs.length)tasks.push(fetchTracks('audius','',n%4*18));
   if(!genre&&clips&&!artists.length)tasks.push(fetchTracks('deezer','',n%3*18));
   timer=setTimeout(()=>waveCtrl?.signal===signal&&waveCtrl.abort(),8500);
   const results=await Promise.allSettled(tasks);
   if(stale())return;
   const pool=results.flatMap(r=>r.status==='fulfilled'?[...collect(r.value.tracks||[]).values()]:[]);
   const avoid=new Set([...blocked,...flowFailures]);
   if((extend||start)&&cur.id)avoid.add(cur.id);
   let next=Discovery.mix(seeds,[...pool,...homeSongs,...freshSongs,...seeds],{style:flavor,genre,clips,avoid,recent});
   if(!next.length&&!extend&&cur.id&&!blocked.has(cur.id)&&!flowFailures.has(cur.id)){
     avoid.delete(cur.id);next=Discovery.mix(seeds,[...pool,...homeSongs,...seeds],{style:flavor,genre,clips,avoid,recent})
   }
   wave=next;flowDirty=false;
   if(!wave.length){
     tell('waveNote',genre?'Нет доступных треков этого жанра. Выбери другой жанр.':!clips?'Полных треков не нашлось. Можно включить фрагменты Deezer.':'Каталог пока недоступен. Обнови поток чуть позже.');
     return;
   }
   const basis=seedId?$('seed').selectedOptions[0]?.textContent:!fallback?'Избранное':seeds.length?'По текущему треку':'Популярное';
   tell('waveNote',basis+' · '+plural(wave.length,['трек','трека','треков'])+(!seeds.length?' · Ставь сердечки для точного подбора':''));
   saveFlow();
   if(start&&sel===stamp&&(extend||tab==='wave'||keepHome))startSet('wave',wave);
 }catch(e){if(!stale()){wave=[];tell('waveNote','Не удалось получить музыку. Проверь интернет и обнови поток.')}}
 finally{clearTimeout(timer);if(!stale()){waveBusy=false;keepHome=false;render();if((fromHome||extend)&&!wave.length)notify($('waveNote').textContent)}}
}
function openWaveSettings(){
 if(!profile)return;
 if(!waveBusy)keepHome=false;setTab('wave');$('query').value='';render();
}
$('waveSetup').onclick=()=>$('seed').focus();
$('waveStart').onclick=()=>launchFlow(false);
$('refreshWave').onclick=()=>{flowFailures.clear();buildWave(mode==='wave'&&playing())};
$('seed').onchange=()=>{preferredSeed=$('seed').value;changeFlow()};
$('flowGenre').onchange=$('flowClips').onchange=changeFlow;
all('[data-flavor]').forEach(x=>x.onclick=()=>{if(flavor!==x.dataset.flavor){flavor=x.dataset.flavor;changeFlow()}});
async function reject(t){
 if(!t?.id||blocked.has(t.id))return;
 const p=profile;
 blocked.add(t.id);wave=wave.filter(a=>a.id!==t.id);
 if(mode==='wave'){
   const at=lineUp.indexOf(cur);
   lineUp=lineUp.filter(a=>a.id!==t.id);
   if(cur.id===t.id){
     audio.pause();if(lineUp.length)choose(lineUp[Math.max(0,at)%lineUp.length],true);else buildWave(true,true);
   }
 }
 render();
 try{
   if(p)await request('block',{key:p.key,id:t.id});
   else putGuest('blocked',[...blocked].slice(-300));
   if(profile===p)notify('Трек исключён из потока');
 }catch{if(profile===p){blocked.delete(t.id);notify('Не удалось сохранить исключение.')}}
}
$('rejectSong').onclick=()=>reject(cur);
streamAudio.addEventListener('playing',()=>{
 if(audio!==streamAudio)return;
 clearTimeout(stallTimer);flowFailures.clear();
 if(mode==='wave'){recent=[...new Set([cur.id,...recent])].slice(0,55);saveFlow()}
});
$('waveForList').onclick=()=>{if(shelfId){preferredSeed=$('seed').value=shelfId;changeFlow()}openWaveSettings()};

window.addEventListener('online',()=>{if(!profile)return;if(tab==='online'&&page==='results')search();syncFavorites();if(!homeSongs.length)loadHome()});

function progress(){
 const d=Number.isFinite(audio.duration)&&audio.duration>0?audio.duration:cur.duration||0;
 const t=audio.currentTime||0;
 if(ready04)$('miniLine').firstElementChild.style.width=(d?Math.min(100,t/d*100):0)+'%';
 $('length').textContent=secs(d||NaN);$('elapsed').textContent=secs(t);
 $('scrub').max=d||1;$('scrub').value=t;$('scrub').disabled=!d;bar($('scrub'));
 $('scrub').setAttribute('aria-valuetext',secs(t)+' из '+secs(d));
}
function updateMedia(){
 if('mediaSession' in navigator&&'MediaMetadata' in window)try{
   const md={title:cur.title,artist:cur.artist,album:'FEP Music'};
   const art=cur.cover&&!cur.cover.startsWith('data:image/svg')?cur.cover:fallbackArt(cur);
   if(art)md.artwork=[{src:art}];
   navigator.mediaSession.metadata=new MediaMetadata(md);
 }catch{}
}
function showTrack(){
 if(ready04&&cur.id)lyricScreen.sync();
 $('now').textContent=$('now').title=cur.title;$('who').textContent=$('who').title=cur.artist;
 $('miniName').textContent=cur.title;
 document.documentElement.style.setProperty('--accent',cur.accent);
 document.documentElement.style.setProperty('--halo',cur.halo);
 setCover($('cover'),cur);setCover($('mini').querySelector('.thumb'),cur);
 $('cover').classList.remove('pop');void $('cover').offsetWidth;$('cover').classList.add('pop');
 $('star').hidden=!!profile&&!!cur.local;heart($('star'),cur);updateMedia();refreshPlay();progress();
}
function clearPlayer(){
 connecting=false;requestedPlay=false;
 ++sel;clearTimeout(stallTimer);cur=EMPTY;mode='music';lineUp=[];bag=[];historyIds=[];
 for(const a of [deviceAudio,streamAudio]){a.pause();a.removeAttribute('src');a.load()}
 $('widget').replaceChildren();audio=deviceAudio;miniVisible();
 if('mediaSession' in navigator)navigator.mediaSession.metadata=null;
}
function unavailable(id){
 if(id!==sel)return;
 connecting=false;
 clearTimeout(stallTimer);
 tell('playInfo',cur.source==='upload'?'Запись недоступна. Обнови список загрузок.':'Трек сейчас недоступен. Открой его на сайте сервиса или выбери другой.');
 if(mode==='wave'&&requestedPlay&&profile){
   if(flowFailures.has(cur.id))return;
   flowFailures.add(cur.id);
   const pos=lineUp.indexOf(cur);
   const ahead=lineUp.slice(pos+1).filter(t=>!flowFailures.has(t.id)&&!blocked.has(t.id));
   const next=flowFailures.size===1?ahead[0]:ahead.find(t=>t.source!==cur.source)||ahead[0];
   if(next&&flowFailures.size<5){choose(next,true);return}
   tell('waveNote','Сервисы не отдают аудио. Проверь сеть и обнови поток.');
   notify('Не удалось запустить поток. Проверь сеть и нажми «Обновить».');
 }else notify('Не удалось запустить трек.');
 refreshPlay();
}
function choose(t,autoplay){
 if(!t?.id)return;
 connecting=false;
 clearTimeout(stallTimer);audio.pause();cur=t;const id=++sel;
 $('play').removeAttribute('aria-busy');
 if(switchAudio(t,autoplay))return;
 if(remote(t)){
   if(mode==='wave'&&autoplay)stallTimer=setTimeout(()=>{if(sel===id&&audio.readyState<2)unavailable(id)},13000);
   startOnline(t,autoplay,id);return
 }
 audio.src=t.src;audio.load();audio.playbackRate=rate;
 showTrack();if(autoplay)play();
}
function play(){
 if(!profile||connecting)return;
 if(!cur.id){launchFlow();return}
 if(widget(cur)){toDeck();return}
 if(remote(cur)&&(audio.error||!audio.getAttribute('src'))){choose(cur,true);return}
 const id=sel;
 if(!audio.paused&&!audio.ended)return;
 if(audio.ended)audio.currentTime=0;
 ensureAudio();
 const p=audio.play();if(p)p.catch(e=>{if(id===sel&&e.name!=='AbortError'){
   if(!audio.error)notify(e.name==='NotAllowedError'?'Нажми на кнопку воспроизведения.':'Не удалось включить трек. Проверь файл и формат.');
   refreshPlay();
 }});
}
function pausePlayback(){
 requestedPlay=false;clearTimeout(stallTimer);
 if(connecting){
   // Invalidate the outstanding URL lookup before it can start playback.
   ++sel;connecting=false;tell('playInfo','');refreshPlay();
 }
 audio.pause();
}
function toggle(){playing()||connecting?pausePlayback():play()}
// The queue preview and Next use the same draw order. The last ID is next.
function prepareShuffle(q){
 const available=new Set(q.map(t=>t.id));
 available.delete(cur.id);
 bag=bag.filter(id=>available.has(id));
 if(bag.length||!cycle&&historyIds.length>=available.size)return;
 bag=[...available];
 for(let i=bag.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[bag[i],bag[j]]=[bag[j],bag[i]]}
}
function step(dir,end=false){
 if(mode==='wave'&&dir===1&&!cycle&&!mix&&lineUp.at(-1)===cur){buildWave(true,true);return}
 if(dir<0&&audio.currentTime>3.5&&!end){audio.currentTime=0;progress();return}
 const q=queue(),idx=q.indexOf(cur);
 if(end&&cycle===2){audio.currentTime=0;play();return}
 let t;
 if(mix&&q.length>1){
   if(dir<0){
     while(historyIds.length&&!t){const id=historyIds.pop();t=q.find(a=>a.id===id)}
     if(!t){audio.currentTime=0;progress();return}
   }
   if(!t){
     prepareShuffle(q);
     if(!bag.length){
       if(end){audio.currentTime=0;audio.pause();progress();refreshPlay();return}
       historyIds=[];prepareShuffle(q);
     }
     const nextId=bag.pop();
     t=q.find(a=>a.id===nextId);
     if(t&&dir>0)historyIds.push(cur.id);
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
$('shuffle').onclick=()=>{mix=!mix;historyIds=[];bag=[];press($('shuffle'),mix);if(page==='turn')drawTurn();notify(mix?'Случайный порядок':'По порядку')};
$('loop').onclick=()=>{cycle=(cycle+1)%3;const v=['Повтор выключен','Повтор очереди','Повтор трека'][cycle];press($('loop'),cycle);$('loop').innerHTML=ic(cycle===2?'one':'loop');label($('loop'),v);if(page==='turn')drawTurn();notify(v)};
$('scrub').oninput=e=>jump(+e.target.value);
audio.ontimeupdate=progress;audio.ondurationchange=progress;
audio.onloadedmetadata=()=>{
 audio.playbackRate=rate;
 if(Number.isFinite(audio.duration)){
   if(cur.id&&cur.source!=='deezer')cur.duration=audio.duration;
   for(const node of $('list').querySelectorAll('.row'))if(node.dataset.id===cur.id)node.querySelector('.durationValue').textContent=secs(cur.duration);
 }
 progress();
};
audio.onplay=audio.onpause=refreshPlay;
audio.onended=()=>step(1,true);
audio.onerror=()=>{if(audio.error){notify('Не удалось прочитать аудио. Выбери другой файл или формат.');refreshPlay()}};
let playInSight=false,requestedPlay=false,connecting=false;
const deck=document.querySelector('.deck');
function miniVisible(){$('mini').hidden=!cur.id||!profile}
function toDeck(){if(profile&&cur.id)openBox('player04')}
function switchAudio(t,autoplay){
 $('nowTools').hidden=!remote(t)||t.source!=='upload'&&mode!=='wave';$('rejectSong').hidden=mode!=='wave';
 if(audio===streamAudio){streamAudio.removeAttribute('src');streamAudio.load()}
 audio=remote(t)?streamAudio:deviceAudio;
 const isWidget=widget(t);
 $('widget').replaceChildren();$('widget').hidden=!isWidget;
 deck.classList.toggle('embedded',isWidget);
 $('sourceLine').hidden=!remote(t);
 $('format').textContent=({apple:'Плеер Apple Music',audius:'Полный трек',deezer:'Фрагмент трека',spotify:'Плеер Spotify',soundcloud:'Плеер SoundCloud'})[t.source]||'';
 $('origin').hidden=$('copySong').hidden=!t.url||t.source==='upload';
 $('cloudAction').hidden=t.source!=='upload';
 if(t.source==='upload')$('format').textContent='FEP Music · Полная запись';
 $('origin').textContent=remote(t)?'Открыть в '+providers[t.source]+' ↗':'';
 if(remote(t)&&t.url)$('origin').href=t.url;else $('origin').removeAttribute('href');
 tell('playInfo','');
 $('onlineEQ').hidden=!remote(t);
 for(const id of ['eqTitle','bands','presets'])$(id).hidden=remote(t)||(id==='presets'&&!eqSupported);
 requestedPlay=autoplay;miniVisible();volume();
 if(isWidget){
   const f=tag('iframe');f.title=t.title+' · '+providers[t.source];
   f.src=t.source==='apple'?t.url.replace('https://music.apple.com/','https://embed.music.apple.com/'):t.source==='spotify'?t.url.replace('open.spotify.com/','open.spotify.com/embed/'):'https://w.soundcloud.com/player/?url='+encodeURIComponent(t.url)+'&auto_play=false&color=%23ff944e&visual=true';
   f.allow='autoplay; encrypted-media; fullscreen; picture-in-picture';f.referrerPolicy='strict-origin-when-cross-origin';
   $('widget').append(f);showTrack();if(!$('lyricView').open)toDeck();return true;
 }
 return false;
}
function startOnline(t,start,id){
 const attach=src=>{
   if(id!==sel)return;
   connecting=false;
   audio.src=src;audio.load();audio.playbackRate=rate;
   if(start)play();else refreshPlay();
 };
 connecting=start&&t.source!=='audius';
 showTrack();
 if(t.source==='upload'){
   tell('playInfo','Подключаем запись…');
   Vault.stream(t).then(attach).catch(e=>{if(id===sel){if(e.message==='credentials')handleLibraryError(e);else unavailable(id)}});
   return;
 }
 if(t.source==='audius'){
   attach('https://api.audius.co/v1/tracks/'+t.id.slice(7)+'/stream?app_name=FEPMusic');
   return;
 }
 const expire=Number(t.sample?.match(/exp=(\d+)/)?.[1]||0);
 if(t.sample&&(!expire||expire*1000>Date.now()+60000)){attach(t.sample);return}
 tell('playInfo','Загружаем фрагмент…');
 getJSON('/api/search?id='+t.id.slice(7)).then(data=>{
   if(id!==sel)return;
   const source=song(data.tracks[0]);
   if(!source?.sample)throw Error('preview');
   t.sample=source.sample;tell('playInfo','');attach(t.sample);
 }).catch(()=>{unavailable(id)});
}
for(const name of ['play','pause','timeupdate','durationchange','loadedmetadata','ended','error','playing','waiting']){
 const local=deviceAudio['on'+name];
 function handle(){
   if(this!==audio)return;
   if(name==='play'){requestedPlay=true;miniVisible()}
   if(this===streamAudio){
     if(name==='error'){
       if(!this.error)return;
       if(cur.source==='deezer')cur.sample='';
       tell('playInfo','Музыка недоступна. Повтори попытку или открой на сайте сервиса.');
       unavailable(sel);return;
     }
     if(name==='waiting'){tell('playInfo','Загружаем музыку…');return}
     if(name==='playing'){tell('playInfo','');return}
     if(name==='loadedmetadata'){audio.playbackRate=rate;progress();return}
   }
   if(local)local.call(this);
 }
 streamAudio['on'+name]=deviceAudio['on'+name]=handle;
}
$('back').onclick=toDeck;
if('IntersectionObserver' in window)new IntersectionObserver(items=>{playInSight=items[0].isIntersecting;miniVisible()}).observe($('play'));

if('mediaSession' in navigator){
 const handlers={play,pause:pausePlayback,nexttrack:()=>step(1),previoustrack:()=>step(-1),seekto:e=>jump(e.seekTime),seekforward:e=>jump(audio.currentTime+(e.seekOffset||10)),seekbackward:e=>jump(audio.currentTime-(e.seekOffset||10))};
 for(const [a,f] of Object.entries(handlers))try{navigator.mediaSession.setActionHandler(a,f)}catch{}
}
document.addEventListener('keydown',e=>{
 if(document.querySelector('dialog[open]'))return;
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();setTab('online');$('query').focus();$('query').select();return}
 if(e.ctrlKey||e.metaKey||e.altKey||['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName))return;
 if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();toggle()}
 if(e.code==='ArrowRight'||e.code==='ArrowLeft'){e.preventDefault();jump(audio.currentTime+(e.code==='ArrowRight'?5:-5))}
});

let rate=[.75,1,1.15,1.25,1.5].includes(st.rate)?st.rate:1;
let gain=Array.isArray(st.eq)&&st.eq.length===5?st.eq.map(x=>Math.round(clamp(x,-8,8))):[0,0,0,0,0];
const presets={'Ровно':[0,0,0,0,0],'Бас':[6,3,-1,0,1],'Вокал':[-3,-1,3,3,1],'Детали':[2,0,-1,2,4]},freq=[80,250,1000,4000,12000];
let ctx,filters=[],pre,output,feed;
const eqSupported=window.AudioContext||window.webkitAudioContext;
function ensureAudio(force=false){
 if(audio===streamAudio)return;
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
 if(output&&ctx&&audio===deviceAudio){audio.volume=1;output.gain.setTargetAtTime(v,ctx.currentTime,.008)}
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
 if(t===cur){const alt=tracks.find(o=>o!==t&&o.kind==='music');mode='music';alt?choose(alt,false):clearPlayer()}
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
   if(id==='TALB'||id==='TAL')r.album=tagText(val);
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
     if(data.artist)t.artist=data.artist;if(data.album)t.album=data.album;
     if(data.img)t.cover=URL.createObjectURL(data.img);
     if(cur===t)showTrack();repaint();if(ready04&&page==="mine"&&mineFilter==="albums")drawMine();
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
   tracks.push(...newTracks);metaQueue.push(...newTracks);scan();
   bag=[];historyIds=[];
   if(!restore){
     setTab('music');
     if(!playing()&&!widget(cur)){mode='music';choose(newTracks[0],false)}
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

// FEP Music 0.4 • navigation and shared playback
let ready04=false,page='start',keepHome=false,homeSongs=[],freshSongs=[],history04=[],recent04=[],mineFilter='all',turnFilter='next',oldArt='',lastSeen04='',showAll=false;
const count04=n=>plural(n,['трек','трека','треков']);
const makeBtn=(txt,fn,cl='pill04',ico='')=>{const el=tag('button',cl);if(ico)el.innerHTML=ic(ico);if(txt)el.append(document.createTextNode(txt));el.onclick=fn;return el};
const roundBtn=(icon,txt,fn)=>{const b=makeBtn('',fn,'circle',icon);label(b,txt);return b};
const owned=()=>[...fav().values(),...(!profile?tracks.filter(t=>t.local&&liked(t)):[])];
function dismiss04(){for(const d of all('dialog[open]'))if(profile||d.id!=='auth')d.close()}
function page04(name,what=''){
 const previous=page;
 if(previous!==name){history04.push([page,tab]);if(history04.length>18)history04.shift()}
 if((previous==='start'||previous==='turn')&&name!=='start')keepHome=false;
 page=name;paintRoom();
 for(const p of all('main>.pane'))p.hidden=p.id!==name+'Page';
 document.body.dataset.page=name;paintRoom();
 const active=name==='results'?(what==='online'?'search':what==='wave'?'turn':'mine'):name;
 all('[data-go]').forEach(x=>{const hit=x.dataset.go===active;press(x,hit);if(hit)x.setAttribute('aria-current','page');else x.removeAttribute('aria-current')});
 if(name==='mine'){drawMine();if(Vault.enabled())Vault.refresh();if(profile){refreshLists(false);syncFavorites()}}
 if(name==='club')reloadClub();
 if(name==='turn')drawTurn();
 if(name==='start'){paintHero()}
 if(name!==previous||name==='results')window.scrollTo(0,0);
}
function visit(name){
 dismiss04();
 if(name==='search'){setTab('online');$('query').focus();return}
 page04(name);
 if(name==='start')history04=[];
}
window.fepBack=()=>{
 const d=all('dialog[open]').filter(d=>profile||d.id!=='auth').at(-1);if(!profile&&!d)return false;if(d){d.close();return true}
 if(page==='start')return false;
 const [target,sub]=history04.pop()||['start'];
 if(target==='results')setTab(sub);else page04(target);
 history04.pop();return true;
};
function playGroup(t,arr,source='online'){
 mode=source;historyIds=[];bag=[];mix=false;press($('shuffle'),false);
 lineUp=arr.filter(x=>!widget(x)||widget(t)).map(x=>x.id===cur.id?cur:x);
 if(t.id===cur.id)toggle();else choose(t,true);
}
function basicRow(t,items,source='online'){
 const row=tag('div','row row04'),pick=makeBtn('',()=>playGroup(t,items,source),'pick'),thumb=tag('span','thumb'),names=tag('span','names');
 row.dataset.song=t.id;setCover(thumb,t);names.append(tag('strong','',t.title),tag('small','',t.artist));
 pick.title=t.title+' — '+t.artist;
 pick.append(thumb,names,tag('span','dur',t.duration?secs(t.duration):''));
 const like=makeBtn('',()=>toggleStar(t),'heart','heart');heart(like,t);like.hidden=!!profile&&t.local;
 row.append(pick,like);row._record=t;markPlaying(row,t.id===cur.id,playing());return row
}
function showSongs(box,items,source,empty='Здесь пока нет треков.'){
 box.replaceChildren(...items.map(t=>basicRow(t,items,source)));
 if(!items.length)box.append(typeof empty==='string'?tag('p','muted empty04',empty):empty());
}
function drawSignal(el){
 const uid='tones-'+el.id;
 let svg='<svg aria-hidden="true" viewBox="0 0 640 205" preserveAspectRatio="none"><defs><linearGradient id="'+uid+'"><stop stop-color="#92ebff"/><stop offset=".37" stop-color="#64ffd0"/><stop offset=".74" stop-color="#889aff"/><stop offset="1" stop-color="#e594ff"/></linearGradient></defs><g stroke="url(#'+uid+')" fill="none">';
 for(let k=0;k<37;k++){
   const y=k/36,amp=Math.sin(y*Math.PI);
   svg+='<path stroke-width="'+(k%7===0?1.8:1)+'" opacity="'+(.25+amp*.51)+'" d="M-20 '+(116+65*y)+' C 115 '+(152-190*y)+' 138 '+(241-192*y)+' 270 '+(74+44*y)+' S 409 '+(6+237*y)+' 511 '+(111-67*y)+' S 649 '+(66+137*y)+' 680 '+(14+115*y)+'"/>';
 }
 el.innerHTML=svg+'</g></svg>';
}
function paintHero(){
 const on=inFlow()&&(playing()||connecting),b=$('heroPlay'),state=waveBusy?'loading':on?'pause':'play';
 if(b.dataset.state!==state){
   b.dataset.state=state;
   b.innerHTML=(waveBusy?'<span class="loading04"></span>':ic(state))+(waveBusy?'Подбираю…':on?'Пауза':inFlow()?'Продолжить':'Слушать');
 }
 b.disabled=$('renewFlow').disabled=waveBusy;$('radio6').classList.toggle('flowing',on);
 const basis=preferredSeed?lists.find(x=>x.id===preferredSeed)?.name:fav().size?'Избранное':'';
 const style={match:'Похожие',fast:'Бодрее',slow:'Спокойнее',new:'Открытия'}[flavor];
 $('heroText').textContent=waveBusy?'Собираю очередь…':on?cur.artist+' · '+cur.title:
   [basis||($('flowGenre').value?'По жанру':'Подборка дня'),$('flowGenre').value,style].filter(Boolean).join(' · ');
 $('flowHint').textContent=on?'В эфире':basis?'На твоей волне':'Персональное радио';
 $('playingArt').hidden=!on;
 if(on)setCover($('playingArt'),cur);
}
function paintMini(){
 miniVisible();$('miniArtist').textContent=cur.artist+(cur.source==='deezer'?' · Фрагмент':'');
 $('miniHeart').hidden=!!profile&&cur.local;heart($('miniHeart'),cur);
 $('mini').classList.toggle('widgetMini',widget(cur));
 if(widget(cur)){$('miniPlay').innerHTML=ic('grid');label($('miniPlay'),'Открыть плеер сервиса')}
 paintHero();
 if(page==='mine')drawMine();
 if(page==='turn')drawTurn();
 for(const r of all('.row04')){markPlaying(r,r.dataset.song===cur.id,playing());heart(r.querySelector('.heart'),r._record)}
}
let homeTask,homeLoading=false;
function drawHome(){
 const items=freshSongs.length?freshSongs:homeSongs.slice(6);
 $('newTitle').textContent=freshSongs.length?'Новые релизы':'Ещё в тренде';
 $('releases').hidden=!items.length;
 $('newRail').replaceChildren(...items.slice(0,showAll?20:10).map(t=>{
  const b=makeBtn('',()=>playGroup(t,items),'coverItem');
  const cover=tag('span','art');setCover(cover,t);const play=tag('span','coverPlay');play.innerHTML=ic('play');cover.append(play);
  b.append(cover,tag('strong','',t.title),tag('small','',t.artist));return b
 }));
 $('allReleases').hidden=items.length<=2;
 showSongs($('hotTracks'),homeSongs.slice(0,6),'online',homeLoading||!profile?'Загружаю каталог…':'Не удалось получить треки.');
 if(!homeLoading&&profile&&!homeSongs.length)$('hotTracks').append(makeBtn('Обновить',loadHome,'pill04','update'),makeBtn('Открыть файл',()=>$('files').click(),'pill04','add'));
 $('onAir').querySelector('h2').textContent=homeSongs[0]?.source==='upload'?'От слушателей':'Сейчас слушают';
 paintHero();
}
async function loadHome(){
 homeTask?.abort();const controller=homeTask=new AbortController(),signal=controller.signal;
 if(navigator.onLine===false){homeLoading=false;drawHome();return}
 homeLoading=true;drawHome();
 const trending=async()=>{
   for(const src of (Vault.enabled()?['audius','upload']:['audius'])){
     try{
       const r=src==='audius'&&profile?.device?await lookup(src,'',0,signal):await getJSON('/api/search?src='+src,signal);
       if(signal.aborted)return;
       const data=[...collect(r.tracks).values()].filter(t=>t.duration>20&&!widget(t));
       if(!data.length)continue;
       homeSongs=data;
       if(!Vault.enabled()&&scope==='all'&&tab==='online'&&!resultsBusy&&!errorNote&&!textQuery()&&!lastQuery&&!found.length){
         found=homeSongs;more=!!r.more;nextPages.clear();failedPages.clear();
         if(more)nextPages.set(src,18);
         render();
       }
       drawHome();break;
     }catch{if(signal.aborted)return}
   }
 };
 const fresh=getJSON('/api/search?src=fresh',signal).then(r=>{if(!signal.aborted){freshSongs=[...collect(r.tracks).values()];drawHome()}});
 await Promise.allSettled([trending(),fresh]);if(!signal.aborted){homeLoading=false;drawHome()}
}
function launchFlow(refresh=false){
 if(waveBusy||!profile)return;
 if(!refresh&&inFlow()&&!flowFailures.size){toggle();return}
 flowFailures.clear();
 if(!refresh&&!flowDirty&&wave.length){startSet('wave',wave);return}
 keepHome=page==='start'||page==='turn';buildWave(true);
}
function drawTurn(){
 const last=turnFilter==='last',q=queue();
 let list=last?recent04:q.slice(q.indexOf(cur));
 if(!last&&mix&&q.length>1){
   prepareShuffle(q);
   const byId=new Map(q.map(t=>[t.id,t]));
   list=[cur,...bag.slice().reverse().map(id=>byId.get(id))];
 }else if(!last&&cycle===1)list.push(...q.slice(0,q.indexOf(cur)));
 $('turnTitle').textContent=last?'Недавние':'Очередь';
 press($('upNext'),!last);press($('turnLast'),last);
 showSongs($('queue04'),list,!last&&mode==='wave'?'wave':'online',()=>last
   ?emptyState('queue','История пока пуста','Здесь появятся треки, которые ты слушал за этот сеанс.')
   :emptyState('queue','Очередь пуста','Включи трек или запусти «Мой поток».'));
 if(!last)for(const row of $('queue04').children){
   const t=row._record;
   if(!t)continue;
   row.querySelector('.pick').onclick=()=>{
     if(t.id===cur.id){toggle();return}
     if(mix){bag=bag.filter(id=>id!==t.id);historyIds.push(cur.id)}
     choose(t,true);
   };
 }
}
function drawMine(){
 const holder=$('mineGrid'),content=$('mySongs'),term=norm($('mineQuery').value);
 const fits=s=>norm(s).includes(term),local=tracks.filter(t=>t.local),likedAll=owned();
 const music=uniqueById([...likedAll,...local,...Vault.rows,...shelfTracks]);
 holder.replaceChildren();content.replaceChildren();
 const add=(name,summary,cls,icon,fn,t)=>{
  if(term&&!fits(name))return;
  const item=makeBtn('',fn,'coverItem'),tile=tag('span','mineTile '+cls);
  if(icon)tile.innerHTML=ic(icon);if(t){tile.classList.add('art');setCover(tile,t)}
  item.append(tile,tag('strong','',name),tag('small','',summary));holder.append(item)
 };
 all('[data-filter]').forEach(el=>press(el,el.dataset.filter===mineFilter));
 if(mineFilter==='uploads'&&Vault.enabled()){Vault.draw(content,term);return}
 if(mineFilter==='all'){
  add('Любимое',count04(likedAll.length),'likeTile','heart',()=>setTab('favorites'));
  if(Vault.enabled())add('Мои загрузки',Vault.rows.length?count04(Vault.rows.length):'Добавить трек','cloudTile','send7',Vault.browse);
  add('На устройстве',count04(local.length),'downTile','store',()=>setTab('music'));
  if(Vault.enabled())add('От слушателей','Общий каталог','catalogTile','headset',()=>{cancelSearch();scope='upload';lastQuery='';found=[];$('query').value='';setTab('online')});
 }
 if(['all','lists'].includes(mineFilter)){
  for(const l of lists)add(l.name,count04(l.count),'listTile','music',()=>{shelfId=l.id;setTab('lists')},l.items?.[0]);
  if(!lists.length&&mineFilter==='lists')add('Перенести','По ссылке или из файла','listTile','plus',()=>openImport(''));
 }
 if(mineFilter==='albums'){
   const albums=new Map();
   for(const t of local)if(t.album){const k=t.artist+' — '+t.album;if(!albums.has(k))albums.set(k,[]);albums.get(k).push(t)}
   for(const [album,ts] of albums)add(album,count04(ts.length),'','',()=>{const el=section04(album);showSongs(el,ts,'online')},ts[0]);
   for(const t of likedAll)if(t.source==='spotify'&&t.id.startsWith('spotify:album:'))add(t.title,t.artist,'','',()=>playGroup(t,[t]),t);
 }
 if(mineFilter==='artists'){
   const byArtist=new Map();for(const t of music)if(!byArtist.has(t.artist))byArtist.set(t.artist,t);
   for(const [a,t] of byArtist)add(a,count04(music.filter(v=>v.artist===a).length),'artistTile','',()=>{setTab('online');$('query').value=a;search()},t);
 }
 if(mineFilter==='tracks'||mineFilter==='offline'||term&&mineFilter==='all'){
   const list=(mineFilter==='offline'?local:music).filter(t=>fits(t.artist+' '+t.title));
   if(list.length)showSongs(content,list,'online')
 }
 if(!holder.childElementCount&&!content.childElementCount){
   content.append(term?emptyState('search','Ничего не нашлось','Попробуй другое название или имя исполнителя.'):tag('p','empty04','Добавь любимые песни или файлы с устройства.'),makeBtn('Добавить музыку',addMusic,'pill04 light','plus'))
 }
}
function addMusic(){
 const el=section04('Добавить музыку');
 if(Vault.enabled())el.append(option04('Загрузить на сервер','send7',()=>{dismiss04();Vault.openForm()}));
 el.append(option04('По ссылке или из файла','chain',()=>{dismiss04();openImport('')}),option04('Музыка с устройства','store',()=>{dismiss04();$('add').click()}),option04('Из любимых треков','heart',()=>{dismiss04();if(fav().size)$('fromLikes').click();else setTab('favorites')}),option04('Найти в каталоге','search',()=>visit('search')));
}
function start04(){
 ready04=true;
 document.body.classList.toggle('still',!!st.still||matchMedia('(prefers-reduced-motion: reduce)').matches&&st.still!==false);
 document.body.classList.toggle('mono',!!st.mono);document.body.classList.toggle('withLabels',!!st.captions);
 all('[data-go]').forEach(b=>b.onclick=()=>visit(b.dataset.go));
 all('[data-filter]').forEach(b=>b.onclick=()=>{if(b.dataset.filter==='uploads')return Vault.browse();mineFilter=b.dataset.filter;drawMine()});
 $('miniHeart').onclick=()=>toggleStar(cur);$('miniPrev').onclick=()=>step(-1);
 $('backResults').onclick=()=>window.fepBack();
 $('heroPlay').onclick=()=>launchFlow(false);$('renewFlow').onclick=()=>launchFlow(true);
 $('turnFlow').onclick=$('mixSetup').onclick=openWaveSettings;
 $('goSearch6').onclick=()=>visit('search');
 $('together').onclick=()=>{visit('club');$('rooms04').scrollIntoView({block:'start'})};
 $('allReleases').onclick=()=>{showAll=!showAll;$('newRail').classList.toggle('allTitles',showAll);press($('allReleases'),showAll);drawHome()};
 $('seeTracks').onclick=()=>visit('search');
 $('mineBack').onclick=()=>visit('start');$('mineQuery').oninput=drawMine;$('mineAdd').onclick=addMusic;
 $('upNext').onclick=()=>{turnFilter='next';drawTurn()};$('turnLast').onclick=()=>{turnFilter='last';drawTurn()};
 $('wordsBtn').onclick=lyrics04;$('playQueue').onclick=()=>{turnFilter='next';visit('turn')};
 $('playbackPrefs').onclick=()=>$('tune').click();
 $('mobileGear').onclick=$('deskGear').onclick=showPrefs;$('lookPref').oninput=filterPrefs;
 for(const el of all('.signal6'))drawSignal(el);
 for(const el of [deviceAudio,streamAudio]){
   el.addEventListener('playing',()=>{if(el!==audio)return;recent04=uniqueById([cur,...recent04]).slice(0,50);paintMini()});
   el.addEventListener('ended',()=>{if(el===audio)playTime=0});
 }
 for(const d of all('dialog')){
   if(d.id==='auth')continue;
   if(!d.onclick)d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close()}});
   let point=null;
   const hdr=d.querySelector('.sheetHead,.head');if(hdr){
     hdr.addEventListener('touchstart',e=>{point=e.touches[0]?.clientY},{passive:true});
     hdr.addEventListener('touchend',e=>{if(point!=null&&(e.changedTouches[0]?.clientY||0)-point>70)d.close();point=null},{passive:true})
   }
 }
 initClub();paintProfile();drawHome();visit('start');paintMini();progress();

}

const lyricScreen = initLyrics();
function lyrics04(){if(cur.id)lyricScreen.open();else notify('Сначала выбери трек.')}

let playTime=0,listenSec=0,sessionPlays=0,sincePlay=0,recentBeat=Date.now();
const colorway=['#8c72ef','#e16747','#4b9e8d','#496fdf','#d66cab','#86858a'];
function avatar04(p){const a=tag('span','avatar04',(p?.nickname||p?.handle||'F')[0].toUpperCase());a.style.setProperty('--av',colorway[p?.hue||0]);return a}
function section04(title){
 const el=$('subContent');el.replaceChildren();$('subTitle').textContent=title;tell('subInfo','');openBox('sub04');$('sub04').scrollTop=0;return el;
}
function option04(title,icon,fn,value=''){
 const el=makeBtn('',fn,'option04');const symbol=tag('span');symbol.innerHTML=ic(icon);const mark=tag('span','end04');mark.innerHTML=ic('right');el.append(symbol,tag('b','',title),tag('small','',value),mark);return el
}
function paintProfile(){
 const wrap=$('profile04'),copy=tag('div');
 const name=profile?.device?'Профиль на устройстве':me04?.nickname||(profile?'Мой профиль':'Гость');
 copy.append(tag('strong','',name),tag('small','muted',profile?.device?'Без синхронизации':me04?'@'+me04.handle:profile?'FEP Music':'На этом устройстве'));
 copy.append(makeBtn(profile?.device?'Мой аккаунт':!profile?'Войти или создать аккаунт':me04?'Редактировать профиль':'Создать профиль в сообществе',()=>{if(profile&&!profile.device)editProfile();else{dismiss04();$('account').click()}},'pill04 light'));
 wrap.replaceChildren(avatar04(me04),copy);
 const p=$('editMe');p.replaceChildren(avatar04(me04));
}
const settingData=[
 ['Интерфейс',[
  ['Внешний вид','palette',()=>lookSettings(false),()=>st.mono?'Графит':'Тёмная'],
  ['Меню','grid',()=>lookSettings(true),()=>st.captions?'С подписями':'Значки']
 ]],
 ['Музыка',[
  ['Воспроизведение','wave',()=>$('tune').click()],
  ['Текст песен','mic',lyrics04],
  ['Мой поток','sliders',()=>{dismiss04();$('mixSetup').click()}],
  ['Библиотека','disc',()=>visit('mine')],
  ['Память','store',memory04],
  ['Перенос плейлистов','chain',addMusic]
 ]],
 ['Аккаунт',[
  ['Аккаунт и почта','person',()=>{dismiss04();$('account').click()},()=>profile?.device?'На устройстве':profile?'В сети':'Войти'],
  ['Сообщество','people',()=>visit('club')],
  ['Конфиденциальность','lock',()=>openBox('notice')]
 ]],
 ['Приложение',[
  ['Обновления','update',()=>updates.open(),()=>updates.badge()],
  ...mobileApp?[]:[['Скачать приложение','store',showDownload]],
  ['О программе','info',()=>{const el=section04('О программе');el.append(tag('h3','','FEP Music · 0.7.0'),tag('p','muted','Музыкальный плеер от FEP mods. При использовании материалов проекта просим сохранить упоминание автора.'));if(Vault.enabled())el.append(tag('p','muted','ID профиля для назначения модератора'),tag('code','cloudId',profile.settings));const link=tag('a','link04','Исходный код на GitHub');link.href='https://github.com/segatop123top-sys/FEP-Music';link.rel='noopener noreferrer';link.target='_blank';el.append(link)}]
 ]]
];
function lookSettings(menu){
 const el=section04(menu?'Меню':'Внешний вид');
 function toggleOption(title,icon,k,cl,yes,no){
   const b=option04(title,icon,()=>{st[k]=!document.body.classList.contains(cl);document.body.classList.toggle(cl,st[k]);savePrefs();lookSettings(menu);filterPrefs()},document.body.classList.contains(cl)?yes:no);
   el.append(b);
 }
 if(menu)toggleOption('Подписи кнопок','lines','captions','withLabels','Вкл.','Выкл.');
 else {toggleOption('Оформление','palette','mono','mono','Графит','Тёмная');toggleOption('Движение фона','wave','still','still','Выкл.','Вкл.')}
}
function memory04(){
 const el=section04('Память'),files=tracks.filter(t=>t.local);
 el.append(tag('p','',count04(files.length)+' · '+(files.reduce((s,t)=>s+(t.file?.size||0),0)/1048576).toFixed(1)+' МБ'),
 tag('p','muted',$('saveHint').textContent),makeBtn('Управлять файлами',()=>{dismiss04();setTab('music');document.querySelector('.foot').scrollIntoView({block:'center'})},'pill04 light'));
 if(recent04.length)el.append(makeBtn('Очистить недавние',()=>{recent04=[];if(page==='turn')drawTurn();memory04()}))
}
function filterPrefs(){
 const query=norm($('lookPref').value),container=$('prefRows');container.replaceChildren();
 for(const [group,rows] of settingData){
  const card=tag('div','settingsBlock');
  for(const [name,icon,fn,value] of rows)if(norm(group+' '+name).includes(query)){
    const row=option04(name,icon,fn,value?.()||'');
    if(name==='Обновления'){row.dataset.updates='';row.querySelector('small').classList.toggle('isNew',document.body.classList.contains('hasUpgrade'))}
    card.append(row);
  }
  if(card.childElementCount)container.append(tag('h3','',group),card)
 }
 if(!container.childElementCount)container.append(tag('p','muted','Настройка не найдена.'));
}
function showPrefs(){paintProfile();$('lookPref').value='';filterPrefs();openBox('prefs04');$('prefs04').scrollTop=0}
function trackClock(){
 const now=Date.now(),dt=Math.max(0,Math.min(3,(now-recentBeat)/1000));recentBeat=now;
 if(cur.id!==lastSeen04){playTime=0;lastSeen04=cur.id}
 if(playing()&&audio.readyState>=2&&!audio.seeking&&audio.currentTime>0&&cur.kind==='music'&&!widget(cur)){
   const before=playTime;playTime+=dt;
   if(me04)listenSec+=dt;
   if(before<30&&playTime>=30){
     if(me04)sessionPlays++;
   }
 }
}


let me04=null,feed04=null,room=null,feedEpoch=0,appRoomBusy=false,following=false,carryJoin=false,roomClock=0,lastSent=0;
const clubError=e=>({nick:'Укажи ник из 3–22 букв, цифр или знаков _. Имя не должно содержать адрес.',occupied:'Этот ник уже занят.',missing:'Пользователь не найден.',pending:'Заявка уже есть или этот пользователь недоступен.',message:'До 320 символов без ссылок.',room:'Комната закрыта, заполнена или код неверен.',roomtitle:'Укажи название без ссылок.',wait:'Слишком часто. Подожди немного.',join:'Создай профиль сообщества.',cancel:''})[e.message]??authError(e);
function clubWarn(e){
 if(e.message==='cancel')return;
 if(e.message==='credentials'){dismiss04();clearProfile();notify('Войди снова.');return}
 if($('sub04').open)tell('subInfo',clubError(e));else if(page==='club')tell('clubStatus',clubError(e));else notify(clubError(e))
}
async function rpc(action,fields={}){
 const p=profile;if(!p)throw Error('join');
 const r=await request('social',{action,key:p.key,...fields});
 if(p!==profile)throw Error('cancel');return r
}
function clearSocial(){
 feedEpoch++;me04=feed04=room=null;listenSec=sessionPlays=0;recent04=[];following=false;lastSent=Date.now();
 $('quickRoom').hidden=true;$('roomActive').hidden=true;
 $('sub04').close();$('subContent').replaceChildren();paintProfile();showClub();if(page==='club'&&!profile)reloadClub()
}
async function getMe(after=false){
 if(profile?.device)return;
 try{const res=await rpc('me');me04=res.me;paintProfile();
 if(after&&carryJoin){carryJoin=false;visit('club');if(!me04)editProfile()}
 }catch(e){if(after&&carryJoin)clubWarn(e)}
}
function guard(fn){
 if(profile?.device){notify('Для сообщества войди в облачный аккаунт.');return}
 if(!profile){carryJoin=true;dismiss04();$('account').click();return}
 if(!me04){editProfile();return}fn();
}
function field04(title,placeholder,max,value=''){
 const e=tag('input','field04');e.placeholder=placeholder;e.maxLength=max;e.value=value;e.autocomplete='off';e.setAttribute('aria-label',title);return e
}
function form04(wrap,fields,text,fn){
 const f=tag('form','form04'),b=tag('button','pill04 light',text);
 f.append(...fields,b);wrap.append(f);
 f.onsubmit=async ev=>{ev.preventDefault();if(b.disabled)return;tell('subInfo','');b.disabled=true;try{await fn()}catch(e){clubWarn(e)}finally{b.disabled=false}}
}
function editProfile(){
 if(profile?.device)return notify(authError(Error('cloudOnly')));
 if(!profile){guard(()=>{});return}
 const el=section04(me04?'Мой профиль':'Вступить в сообщество');
 const name=field04('Имя','Имя',30,me04?.nickname),handle=field04('Ник','@ник',23,me04?.handle);
 let hue=me04?.hue||0;
 const colors=tag('div','palette04');colorway.forEach((v,i)=>{const a=makeBtn('',()=>{hue=i;[...colors.children].forEach((b,j)=>press(b,i===j))},'color04','check');a.type='button';a.style.backgroundColor=v;label(a,['Лиловый','Апельсин','Мята','Синий','Роза','Графит'][i]);press(a,i===hue);colors.append(a)});
 el.append(tag('p','muted','Другие участники увидят имя, ник и сообщения. В статистику войдут время, число прослушиваний и активность. Логин и адрес почты остаются личными.'));
 form04(el,[name,handle,colors],me04?'Сохранить':'Создать публичный профиль',async()=>{
   const r=await rpc('save',{nickname:name.value,handle:handle.value,hue});me04=r.me;paintProfile();dismiss04();visit('club')
 });
 if(me04)el.append(makeBtn('Удалить профиль сообщества',()=>{
    const page=section04('Выход из сообщества');page.append(tag('p','muted','Сообщения, связи с друзьями, комната и статистика удалятся. Аккаунт, избранное и плейлисты сохранятся.'));
    form04(page,[],'Удалить профиль сообщества',async()=>{await rpc('leaveCommunity');dismiss04();clearSocial();visit('club')})
 },'danger04'))
}
function compactNumber(v){return v==null?'—':Number(v).toLocaleString('ru-RU',{maximumFractionDigits:1})}
function paintStats(stats){
 $('stA').textContent=compactNumber(stats?.active);$('stP').textContent=compactNumber(stats?.plays);
 $('stH').textContent=stats?.seconds>0&&stats.seconds<360?'< 0,1':compactNumber(stats?stats.seconds/3600:null);
}
async function reloadClub(){
 if(profile?.device){tell('clubStatus','Сообщество доступно в облачном аккаунте.');showClub();return}
 const token=++feedEpoch,p=profile;
 try{
   if(p&&!me04)await getMe();
   if(token!==feedEpoch||p!==profile)return;
   const data=me04?await rpc('feed'):await request('socialStats');
   if(token!==feedEpoch||p!==profile)return;
   if(data.me)me04=data.me;feed04=data;tell('clubStatus','');paintStats(data.stats);showClub();paintProfile()
 }catch(e){if(token===feedEpoch)clubWarn(e)}
}
function showClub(){
 const last=feed04?.chat?.at(-1),pals=feed04?.pals||[];
 $('lastPost').textContent=last?'@'+last.handle+'   '+last.body:me04?'Сообщений пока нет':'Войти в сообщество';
 const req=pals.filter(v=>!v.ok&&v.incoming);
 $('inviteGo').querySelector('span').textContent='Заявки'+(req.length?' · '+req.length:'');
 const add=makeBtn('',()=>guard(()=>palScreen()),'friendTile');const plus=tag('span','friendPlus');plus.innerHTML=ic('plus');
 add.append(plus,tag('b','','Добавить друга'),tag('small','muted','По @нику'));
 const friends=$('friends04');friends.replaceChildren(add);
 for(const p of pals.filter(x=>x.ok)){
  const el=makeBtn('',()=>userActions(p),'friendTile');el.append(avatar04(p),tag('b','',p.nickname),tag('small','muted',p.active?'В сети':'@'+p.handle));friends.append(el)
 }
 const list=$('roomList');list.replaceChildren();
 for(const r of feed04?.rooms||[]){
   if(r.code===room?.code)continue;
   const b=makeBtn('',()=>joinRoom(r.code),'roomCard');
   const icon=tag('span','roomIcon');icon.innerHTML=ic('wave');
   const text=tag('span','names');text.append(tag('strong','',r.title),tag('small','',r.snapshot?r.snapshot.title+' · '+r.snapshot.artist:'@'+r.handle));
   b.append(icon,text,tag('span','muted',r.total+' / 25'));list.append(b)
 }
 if(!list.childElementCount)list.append(tag('p','muted',me04?'Открытых комнат пока нет.':'Создай профиль, чтобы слушать вместе.'));
 paintRoom()
}
async function palAction(action,handle){
 try{await rpc(action,{handle});await reloadClub();palScreen()}catch(e){clubWarn(e)}
}
function userActions(user){
 const el=section04('@'+user.handle),friend=feed04.pals?.some(x=>x.handle===user.handle&&x.ok);
 el.append(avatar04(user),tag('h3','',user.nickname),
 option04(friend?'Убрать из друзей':'Добавить в друзья','people',()=>palAction(friend?'remove':'ask',user.handle)),
 option04('Скрыть пользователя','close',()=>palAction('mute',user.handle)));
}
function palScreen(){
 const el=section04('Друзья'),field=field04('Ник друга','@ник',23);
 form04(el,[field],'Отправить заявку',async()=>{await rpc('ask',{handle:field.value});await reloadClub();palScreen()});
 el.append(tag('h3','','Заявки'));
 const list=(feed04?.pals||[]).filter(v=>!v.ok);
 if(!list.length)el.append(tag('p','muted','Заявок пока нет.'));
 for(const p of list){
   const line=tag('div','pair04');line.append(tag('span','','@'+p.handle));
   if(p.incoming)line.append(makeBtn('Принять',()=>palAction('accept',p.handle),'pill04 light'));
   line.append(makeBtn(p.incoming?'Отклонить':'Отменить',()=>palAction('remove',p.handle)));el.append(line)
 }
 for(const v of feed04?.muted||[])el.append(option04('Показать @'+v.handle,'person',()=>palAction('unmute',v.handle)))
}
function chatScreen(){
 const el=section04('Чат сообщества'),messages=tag('div','posts04'),field=field04('Сообщение','Сообщение',320);
 el.append(messages);
 const draw=()=>{
   messages.replaceChildren();
   for(const p of feed04?.chat||[]){
     const row=tag('div','note04'),text=tag('div');
     const title=makeBtn('@'+p.handle+'  ·  '+new Date(p.stamp).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}),()=>p.own?editProfile():userActions(p),'postTitle');
     text.append(title,tag('p','',p.body));row.append(avatar04(p),text);
     if(p.own)row.append(roundBtn('close','Удалить сообщение',async()=>{try{await rpc('unsay',{seq:p.seq});await reloadClub();draw()}catch(e){clubWarn(e)}}));
     messages.append(row)
   }
   if(!messages.children.length)messages.append(tag('p','muted','Сообщений пока нет.'));
   messages.scrollTop=messages.scrollHeight
 };
 draw();
 form04(el,[field],'Отправить',async()=>{if(!field.value.trim())return;await rpc('say',{text:field.value});field.value='';await reloadClub();draw()});
 el.append(makeBtn('Обновить',async()=>{await reloadClub();draw()},'link04','update'));
 const timer=setInterval(async()=>{if(!messages.isConnected||!$('sub04').open){clearInterval(timer);return}if(!document.hidden){const last=feed04?.chat?.at(-1)?.seq;await reloadClub();if(last!==feed04?.chat?.at(-1)?.seq)draw()}},12000)
}
function makeRoom(){
 const el=section04('Создать комнату'),field=field04('Название комнаты','Название комнаты',38);
 const listed=tag('label','check04','Открытая комната'),box=tag('input');box.type='checkbox';listed.prepend(box);
 el.append(tag('p','muted','По умолчанию вход по коду. Участники услышат треки Audius, которые ты включишь в плеере. Личные файлы не передаются.'));
 form04(el,[field,listed],'Создать',async()=>{
   const result=await rpc('create',{title:field.value,listed:box.checked});room={...result,title:field.value};following=false;dismiss04();paintRoom();await syncRoom();reloadClub()
 })
}
function joinForm(){
 const el=section04('Войти по коду'),field=field04('Код комнаты','Код из 10 знаков',10);
 form04(el,[field],'Войти',()=>joinRoom(field.value.trim().toUpperCase()))
}
async function joinRoom(code){
 try{const result=await rpc('enter',{code});room=result;following=false;dismiss04();paintRoom();reloadClub()}catch(e){clubWarn(e)}
}
function paintRoom(){
 const target=$('roomActive');target.hidden=!room;$('quickRoom').hidden=!room||page==='club';
 target.replaceChildren();if(!room)return;
 $('quickRoom').textContent=(room.host?'Веду · ':'Комната · ')+room.title;
 target.append(tag('h3','',room.title+' · '+(room.total||1)+'/25'),tag('p','muted',room.snapshot?room.snapshot.artist+' — '+room.snapshot.title:'Ждём трек Audius или FEP'));
 const line=tag('div','pair04');
 if(room.host)line.append(makeBtn(room.code,()=>copyText(room.code),'pill04 light','key'));
 else line.append(makeBtn(following?'Остановить':'Слушать вместе',()=>{following=!following;if(following)alignRoom(true);else pausePlayback();paintRoom()},'pill04 light','headset'));
 line.append(makeBtn(room.host?'Закрыть':'Выйти',async()=>{try{await rpc('exit',{code:room.code});if(following)pausePlayback();following=false;room=null;paintRoom();reloadClub()}catch(e){clubWarn(e)}}));target.append(line)
}
function alignRoom(force=false){
 if(!room||room.host||!following)return;
 const t=song(room.snapshot);
 if(!t){if(playing()||connecting)pausePlayback();return}
 const pos=Math.max(0,room.position||0);
 if(cur.id!==t.id){
   mode='online';lineUp=[t];choose(t,!!room.live);
   const id=sel;audio.addEventListener('loadedmetadata',()=>{if(room&&following&&id===sel)jump(pos)},{once:true})
 }else{
   if((force||Math.abs((audio.currentTime||0)-pos)>3)&&audio.readyState>0)jump(pos);
   if(room.live&&!playing())play();else if(!room.live&&(playing()||connecting))pausePlayback()
 }
}
async function syncRoom(){
 const target=room;
 if(!target||appRoomBusy)return;appRoomBusy=true;
 try{
  const host=target.host&&cur.source==='audius'&&cur.kind==='music';
  const data=await rpc(target.host?'host':'sync',{code:target.code,...(host?{track:compact(cur),position:audio.currentTime,live:playing()}:{})});
  if(room===target){room=data;paintRoom();alignRoom()}
 }catch(e){
  if(e.message==='room'&&room===target){if(following)pausePlayback();room=null;following=false;paintRoom();notify('Комната закрыта.')}
  else if(e.message==='credentials')clubWarn(e)
 }finally{appRoomBusy=false}
}
function initClub(){
 $('editMe').onclick=()=>guard(editProfile);$('inviteGo').onclick=()=>guard(palScreen);
 $('chatGo').onclick=()=>guard(chatScreen);$('roomJoin').onclick=()=>guard(joinForm);
 $('roomMake').onclick=()=>guard(makeRoom);$('quickRoom').onclick=()=>visit('club');
 $('auth').addEventListener('close',()=>{if(!profile)carryJoin=false});
 setInterval(()=>{
   trackClock();const now=Date.now();
   if(!me04||!profile)return;
   if(room&&now-roomClock>5300){roomClock=now;syncRoom()}
   if(now-lastSent>42000&&(!document.hidden||listenSec>0)){
     lastSent=now;
     const seconds=Math.floor(listenSec),plays=sessionPlays;
     listenSec-=seconds;sessionPlays=0;
     rpc('beat',{seconds,plays}).catch(e=>{if(e.message==='credentials')clubWarn(e)});
     if(page==='club'&&!document.hidden&&!$('sub04').open)reloadClub()
   }
 },1000)
}


updateProfileUI();resetExtras();setSeeds();
volume();
const libraryReady=restoreDB().finally(()=>{if(eqSupported)syncSound();if(page==='mine')drawMine()});

const sheet=$('downloads');
const updates=initUpdates();
$('checkFromApps').onclick=()=>updates.open();
function showDownload(){if(mobileApp)return updates.open();if(sheet.showModal)sheet.showModal();else sheet.setAttribute('open','')}
$('apps').onclick=showDownload;
$('downloadText').onclick=showDownload;
$('dismiss').onclick=()=>sheet.close?sheet.close():sheet.removeAttribute('open');
sheet.onclick=e=>{if(e.target===sheet){const r=sheet.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$('dismiss').click()}};

if(mobileApp){$('getAndroid').hidden=true;$('install').hidden=true}
Vault.mount();Endpoint.mount(mobileApp,apiOrigin);
start04();
$('loginApps').onclick=showDownload;
$('loginCheck').onclick=()=>updates.open();
$('loginPrivacy').onclick=()=>openBox('notice');
enter();
if(location.hash==='#download')showDownload();
if(location.hash==='#updates')updates.open();
const sharedParams=new URLSearchParams(location.search);
if(sharedParams.get('shared')||sharedParams.get('link')){
 window.fepReceive(sharedParams.get('link')||sharedParams.get('shared'));
 history.replaceState(null,'',location.pathname);
}
if(!mobileApp&&'serviceWorker' in navigator&&location.protocol==='https:'){
  const hadController=!!navigator.serviceWorker.controller;let reloading=false;
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(hadController&&!reloading){reloading=true;location.reload()}});
  navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'}).then(reg=>{reg.update().catch(()=>{});return navigator.serviceWorker.ready}).then(()=>{
    const span=document.querySelector('.mode');
    if(span)span.title='Интерфейс сохранён на устройстве';
  }).catch(()=>{});
}
