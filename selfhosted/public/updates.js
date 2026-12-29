'use strict';
// A single screen for the native package and the installed web player.
// Only Android's bundled top-level document gets a private message port.
function initUpdates() {
  const VERSION='0.7.0', CODE=9;
  const dialog=$('updates'), main=$('upMain'), secondary=$('upSecondary');
  const storageKey='fep-update-position';
  let data={version:VERSION,code:CODE,phase:'idle'},port=null;
  let timer=0,deadline=0,installing=false,lastIdle=false,manualAction=null,secondaryAction=null;
  let localWorker=false;
  const mb=bytes=>(Math.max(0,bytes||0)/1048576).toFixed(1).replace('.',',')+' МБ';
  const date=value=>value?new Date(value).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'';
  const busy=()=>['download','verify','install','checking'].includes(data.phase);
  const known=()=>data.nextCode>data.code;
  const say=cmd=>{if(port)port.postMessage(cmd)};
  const options={checks:$('upChecks'),auto:$('upAuto'),wifi:$('upWifi')};
  const errors={
    network:'Проверь подключение к интернету и попробуй ещё раз.',
    invalid:'Файл не прошёл проверку подписи или целостности. Установленная версия сохранена.',
    incompatible:'Эта версия не подходит для твоего устройства. Обнови Android или продолжай пользоваться плеером.',
    storage:'Освободи место на устройстве и повтори установку.',
    blocked:'Android заблокировал установку. Проверь разрешение для FEP Music в настройках телефона.',
    permission:'Открой настройки Android и разреши установку приложений из FEP Music.',
    stale:'На GitHub ещё загружаются файлы выпуска. Повтори проверку через несколько минут.',
    download:'Загрузка прервалась. Проверь сеть и свободное место.',
    install:'Установка не завершена. Закрой системное окно и повтори попытку.'
  };
  function action(el,text,symbol,run){
    if(el===main)manualAction=run;else secondaryAction=run;
    const key=text+'|'+symbol;
    if(el.dataset.caption!==key){
      el.dataset.caption=key;el.innerHTML=symbol?ic(symbol):'';
      if(text)el.append(document.createTextNode(text));
    }
    el.disabled=!run;el.hidden=!text;
  }
  main.onclick=()=>manualAction?.();
  secondary.onclick=()=>secondaryAction?.();
  $('upBar').onclick=open;
  for(const [cmd,el] of Object.entries(options))el.onclick=()=>say(cmd);
  function badge(){
    if(data.phase==='download')return Math.floor(data.received*100/data.size)+'%';
    if(data.phase==='ready')return 'Готово';
    if(known())return data.next;
    if(data.phase==='checking')return 'Проверка…';
    return data.version;
  }
  function paint(){
    const s=data, phase=s.phase, fresh=known(), busyNow=busy(), active=!!deadline;
    const pct=s.size?Math.max(0,Math.min(100,Math.floor(s.received*100/s.size))):0;
    const stamp=s.checked?'Проверено '+date(s.checked):'';
    const current='Версия '+s.version;
    const wait=Math.max(0,Math.ceil((deadline-Date.now())/1000));
    let title='FEP Music',info=current,mark='update',hint='';
    let button=['Проверить обновления','update',check],other=[];
    switch(phase){
    case 'idle':
      info=current+' · '+(mobileApp?'Android':'Веб-плеер');
      if(mobileApp&&!port)button=['Подключение…','update',null];
      break;
    case 'checking':
      title='Проверяем версию';info='Ищем обновления на GitHub';button=['Проверка…','',null];break;
    case 'current':
      title='Всё обновлено';info=current+(stamp?'  ·  '+stamp:'');mark='check';break;
    case 'available':case 'wifi':
      title='Доступна '+s.next;info='Установлена '+s.version+(mobileApp?'  ·  '+mb(s.size):'');mark='store';
      if(mobileApp){
        button=['Скачать обновление','store',()=>say('download')];
        if(phase==='wifi')hint='Ждём безлимитную сеть Wi-Fi. Кнопка загрузки использует текущую сеть.';
        other=['Проверить снова','update',check];
      }else{
        button=['Обновить и открыть','update',refreshWeb];
        hint='Страница перезагрузится. Прослушивание остановится.';
      }
      break;
    case 'download':
      title='Загружаем '+s.next;info='Можно продолжать слушать музыку';mark='';
      button=['Отменить загрузку','close',()=>say('stop')];break;
    case 'verify':
      title='Проверяем файл';info='Подпись и контрольная сумма';mark='lock';button=['Проверка…','',null];break;
    case 'ready':
      title=active?'Перезапуск через '+wait+' с':'Можно обновить';mark='check';
      info='FEP Music '+s.next+'  ·  Подпись проверена';
      hint=active?'Нажми «Позже», чтобы отложить установку на сутки.':
        !s.allowed?'Android откроет настройки. Разреши установку из FEP Music и вернись в приложение.':
        s.error==='cancelled'?'Установка отменена. Файл сохранён для повторной попытки.':
        playing()?'После установки музыка остановится. Можно обновить после прослушивания.':
        'Плеер попробует открыться снова после установки.';
      if(profile&&!localFlag('fep-remember6'))hint+='\nПосле обновления потребуется снова войти в аккаунт.';
      button=[s.allowed?'Установить и открыть':'Разрешить установку','update',()=>install(false)];
      other=['Позже','',snooze];
      break;
    case 'install':
      title='Устанавливаем обновление';info='Если появится запрос Android, подтверди установку.';
      button=['Установка…','',null];hint='Если плеер не откроется сам, нажми на его значок.';break;
    case 'error':
      title=s.error==='invalid'?'Установка остановлена':s.error==='network'?'Нет связи':s.error==='storage'?'Не хватает места':'Не удалось обновить';
      info=errors[s.error]||errors.network;mark='info';button=['Повторить проверку','retry',check];break;
    }
    if(s.error==='denied')hint='Установка пока не разрешена. Текущая версия продолжит работать.';
    $('upHero').dataset.phase=phase;
    $('upPlatform').textContent=mobileApp?'Android':'Веб';
    $('upHeading').textContent=title;$('upInfo').textContent=info;
    const glyph=$('upGlyph');
    if(mark){if(glyph.dataset.icon!==mark)glyph.innerHTML=ic(mark)}
    else glyph.textContent=pct+'%';
    glyph.dataset.icon=mark;
    $('upArc').style.strokeDashoffset=String(active?100-wait*10:phase==='download'?100-pct:busyNow?71:0);
    $('upProgress').hidden=phase!=='download';
    if(phase==='download'){
      $('upMeter').setAttribute('aria-valuenow',String(pct));
      $('upMeter').firstElementChild.style.width=pct+'%';
      $('upBytes').textContent=mb(s.received)+' из '+mb(s.size);
    }
    $('upChanges').hidden=!fresh||!s.notes||!['ready','available','wifi'].includes(phase);
    $('upWhats').textContent='Что нового в '+(s.next||'');$('upNotes').textContent=s.notes||'';
    tell('upHint',hint);
    action(main,...button);action(secondary,...other);
    $('upSet').hidden=!mobileApp||!port||active;
    for(const [cmd,el] of Object.entries(options)){
      el.setAttribute('aria-checked',String(!!s[cmd]));el.disabled=busyNow;
    }
    $('upWifi').hidden=!s.auto;
    $('upAutoHint').textContent=s.auto&&!s.allowed?'Для установки понадобится разрешение Android':
      s.silent?'Во время паузы, с отсчётом 10 секунд':'Загрузка и запрос подтверждения Android';
    $('upAndroid').hidden=mobileApp;
    $('upSource').textContent=mobileApp?'GitHub · Проверка подписи FEP mods':'FEP mods · GitHub';
    const alert=fresh&&!s.later&&phase!=='install'&&phase!=='checking';
    document.body.classList.toggle('hasUpgrade',alert);
    $('upBar').hidden=!alert;
    $('upBarName').textContent=phase==='download'?'Загрузка · '+pct+'%':phase==='ready'?'Обновление готово':'Новая версия '+(s.next||'');
    $('upBarDesc').textContent=phase==='wifi'?'Ожидаем Wi-Fi':'Открыть обновления';
    const value=document.querySelector('#prefRows [data-updates] small');
    if(value){value.textContent=badge();value.classList.toggle('isNew',alert)}
  }
  function open(){
    paint();openBox('updates');dialog.scrollTop=0;
    if(!mobileApp&&data.phase==='idle')check();
  }
  function noteWeb(m){
    if(m.schema!==1||m.packageName!=='com.fepmods.music.online'||!Number.isSafeInteger(m.versionCode)||
       !/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(m.versionName)||m.versionCode<CODE)throw Error('stale');
    return {version:VERSION,code:CODE,phase:m.versionCode>CODE?'available':'current',checked:Date.now(),
      next:m.versionName,nextCode:m.versionCode,notes:String(m.notes||'').slice(0,400)};
  }
  async function check(){
    if(mobileApp){say('check');return}
    if(busy())return;
    data.phase='checking';paint();
    try{
      const response=await fetch('./web-update.json',{cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(14000)});
      if(!response.ok)throw Error('network');
      data=noteWeb(await response.json());
      if(data.phase==='available')navigator.serviceWorker?.getRegistration().then(r=>r?.update()).catch(()=>{});
    }catch(e){data.phase='error';data.error=e.message==='stale'?'stale':'network'}
    paint();
  }
  async function refreshWeb(){
    if(mobileApp)return;
    main.disabled=true;
    try{
      const reg=await navigator.serviceWorker?.getRegistration();
      if(reg&&!localWorker){
        await reg.update();
        if(reg.installing||reg.waiting){
          await new Promise(resolve=>{
            const done=()=>{clearTimeout(timer);navigator.serviceWorker.removeEventListener('controllerchange',done);resolve()};
            const timer=setTimeout(done,15000);
            navigator.serviceWorker.addEventListener('controllerchange',done);
          });
        }
      }
      location.reload();
    }catch{data.phase='error';data.error='network';paint()}
  }
  function clearTimer(){
    if(timer)clearInterval(timer);
    timer=0;deadline=0;
  }
  function snooze(){
    clearTimer();data.later=true;say('later');paint();dialog.close();
  }
  function canRestart(){
    return !document.hidden&&!playing()&&!widget(cur)&&!room&&!busyAuth&&!Vault.active&&!waiting.size&&
      !all('dialog[open]').some(el=>el!==dialog)&&
      !document.querySelector('input:focus,textarea:focus,[contenteditable=true]:focus')&&
      !tracks.some(t=>t.local&&!$('keep').checked);
  }
  function savePosition(){
    try{
      localStorage.removeItem(storageKey);
      if(cur.id&&cur.local&&$('keep').checked){
        localStorage.setItem(storageKey,JSON.stringify({id:cur.id,time:audio.currentTime,until:Date.now()+600000,build:data.nextCode}));
      }
    }catch{}
  }
  async function restorePosition(){
    try{
      const raw=localStorage.getItem(storageKey);localStorage.removeItem(storageKey);
      if(!raw)return;
      const pos=JSON.parse(raw);
      if(pos.build!==CODE||pos.until<Date.now()||!Number.isFinite(pos.time))return;
      await libraryReady;
      const song=tracks.find(t=>t.id===pos.id);
      if(!song||remote(song)||playing()||sel>1)return;
      const seek=()=>{if(cur===song&&!playing()&&Number.isFinite(audio.duration))audio.currentTime=Math.max(0,Math.min(pos.time,audio.duration))};
      if(cur!==song)choose(song,false);
      if(audio.readyState>=1)seek();else audio.addEventListener('loadedmetadata',seek,{once:true});
    }catch{}
  }
  function install(automatic){
    if(data.phase!=='ready'||installing)return;
    if(automatic&&(!canRestart()||!dialog.open||!data.auto||!data.allowed||data.later)){snooze();return;}
    savePosition();clearTimer();installing=true;
    say(automatic?'idle':'busy');say(automatic?'automatic':'install');
    main.disabled=true;
    setTimeout(()=>{if(data.phase==='ready'&&installing){installing=false;paint()}},2000);
  }
  function tick(){
    if(!deadline)return;
    if(!canRestart()||!dialog.open||data.phase!=='ready'){snooze();return;}
    if(Date.now()>=deadline){install(true);return;}
    paint();
  }
  function watch(){
    if(!port)return;
    const idle=canRestart();
    if(idle!==lastIdle){lastIdle=idle;say(idle?'idle':'busy')}
    if(deadline&&!idle){snooze();return;}
    if(!idle||deadline||installing||data.phase!=='ready'||!data.auto||!data.checks||data.later||!data.allowed||dialog.open||page!=='start')return;
    deadline=Date.now()+10000;timer=setInterval(tick,250);
    open();secondary.focus({preventScroll:true});
  }
  function receive(next){
    const was=data.phase;
    data=next;installing=next.phase==='install';
    if(next.phase!=='ready'||!next.auto||next.later||!next.allowed)clearTimer();
    paint();
    if(next.updated)notify('FEP Music обновлён до '+next.version);
    if(was==='download'&&next.phase==='error'&&!dialog.open)notify('Не удалось загрузить обновление. Повтори в настройках.');
    if(next.phase==='ready'||(next.phase==='error'&&was==='install')){
      if(!dialog.open&&next.phase==='error')open();
      watch();
    }
  }
  if(mobileApp){
    $('apps').setAttribute('aria-label','Обновления');$('apps').title='Обновления';
    $('apps').innerHTML=ic('update')+'<span>Обновления</span>';
    $('downloadText').textContent='Обновления';
    restorePosition();
    addEventListener('message',evt=>{
      if(port||window!==window.top||evt.data!=='fep.update/1'||evt.ports.length!==1||
          (evt.source&&evt.source!==window))return;
      port=evt.ports[0];
      port.onmessage=e=>{let value;try{value=JSON.parse(e.data)}catch{return}receive(value)};
      say('hello');watch();
    });
    dialog.addEventListener('close',()=>{if(deadline)snooze()});
    document.addEventListener('visibilitychange',()=>{lastIdle=false;watch()});
    for(const el of [deviceAudio,streamAudio])for(const event of ['play','pause'])el.addEventListener(event,watch);
    setInterval(watch,1200);
  }else if('serviceWorker' in navigator){
    let controlled=!!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange',()=>{
      if(controlled){localWorker=true;check()}controlled=true;
    });
  }
  return {open,badge};
}
