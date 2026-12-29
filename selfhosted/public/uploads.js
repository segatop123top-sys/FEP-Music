'use strict';
// FEP Music 0.7.0. Tokens stay in memory and never enter a track or a saved playlist.
const Vault=(()=>{
  let info=null,rows=[],reviews=null,loading=false,error='',seq=0,job=null,taskId=0,review=false;
  const enabled=()=>!!profile?.uploads&&!profile?.device;
  const sizes=n=>n>0&&n<104858?Math.max(1,Math.round(n/1024))+' КБ':(n/1048576).toLocaleString('ru-RU',{maximumFractionDigits:1})+' МБ';
  const states={private:'Только я',pending:'На проверке',public:'В каталоге',declined:'Отклонено',blocked:'Снято'};
  const msg=e=>({
    format:'Не получилось прочитать аудио. Проверь формат и целостность файла.',
    length:'Длина трека должна быть от 2 секунд до 15 минут.',duplicate:'Эта запись уже добавлена.',
    published:'Такая запись уже есть в общем каталоге.',quota:'Личное хранилище заполнено. Освободи место в загрузках.',
    space:'На сервере заканчивается место. Повтори попытку позже.',size:'Файл превышает лимит загрузки.',
    rights:'Подтверди разрешение на публикацию.',reason:'Напиши причину подробнее.',suspended:'Загрузка для этого профиля приостановлена.',
    fields:'Проверь название, исполнителя и отметку о правах.',missing:'Запись больше недоступна. Обнови список.',
    credentials:'Вход истёк. Войди снова.',ticket:'Время загрузки истекло. Выбери файл ещё раз.',
    denied:'Недостаточно прав.',busy:'Сервер обрабатывает другой трек. Попробуй через минуту.',
    wait:'Слишком много запросов. Сделай небольшую паузу.',long:'В плейлисте нет места.',
    network:'Связь прервалась. Обнови список перед повторной загрузкой.',
    'mail-required':'Для загрузки сначала подтверди почту в настройках аккаунта.',
    cancelled:'Загрузка отменена.',timeout:'Время ожидания истекло. Обнови список.'
  })[e.message]||'Не удалось выполнить действие. Обнови список и попробуй снова.';
  const op=(action,args={})=>enabled()?request('media',{key:profile.key,action,...args}):Promise.reject(Error('denied'));
  const btn=(name,action,cl='pill04',ico='')=>{const b=makeBtn(name,action,cl,ico);b.type='button';return b};
  function track(t){
    if(!/^upload:[a-f0-9]{32}$/.test(t.id))return null;
    const h=parseInt(t.id.slice(-4),16)%360;
    return {...t,kind:'music',cover:'',url:'',accent:'#7cf1c9',halo:'76,202,166',
      paint:'repeating-radial-gradient(circle at 65% 85%,transparent 0 5%,#ffffff22 6% 6.7%),linear-gradient(143deg,hsl('+h+' 55% 26%),hsl('+((h+69)%360)+' 65% 47%))'};
  }
  function reset(){
    seq++;taskId++;job?.abort();job=null;info=null;reviews=null;review=false;rows=[];error='';loading=false;
    if(mineFilter==='uploads')mineFilter='all';
    if(scope==='upload')scope='all';
    $('uploadFilter').hidden=$('communityScope').hidden=!enabled();
    $('vaultSheet').close();$('vaultBody').replaceChildren();$('vaultStatus').textContent='';
    if(enabled())refresh();
  }
  function repaint(){if(page==='mine')drawMine()}
  async function refresh(){
    if(!enabled())return;
    const id=++seq,p=profile;
    error='';loading=true;repaint();
    try{
      const data=await op('mine');
      if(p!==profile||seq!==id)return;
      info=data;rows=data.tracks.map(t=>({...song(t),state:t.state,notice:t.notice,size:t.size}));
      if(!data.moderator)review=false;
      if(review){
        const q=await op('review');
        if(p!==profile||seq!==id)return;
        reviews=q.tracks.map(t=>({...song(t),state:t.state,reports:t.reports}));
      }
    }catch(e){if(id===seq){error=msg(e);if(e.message==='credentials')handleLibraryError(e)}}
    finally{if(seq===id){loading=false;repaint()}}
  }
  function browse(){
    dismiss04();mineFilter='uploads';$('mineQuery').value='';review=false;
    page04('mine');
  }
  function more(t,forReview=false){
    const button=btn('•••',()=>actions(t,forReview),'cloudMenu');
    label(button,'Действия с треком «'+t.title+'»');return button;
  }
  function draw(holder,term){
    const header=tag('div','cloudHeader'),intro=tag('div','cloudIntro'),bar=tag('div','cloudActions');
    intro.append(tag('h2','',review?'На проверке':'Мои загрузки'));
    if(info&&!review){
      const size=tag('div','cloudSize');
      size.append(tag('span','',sizes(info.used)+' из '+sizes(info.limit)),tag('span','',rows.length+' / '+info.maxTracks));
      const meter=tag('progress');meter.value=info.used;meter.max=info.limit;label(meter,'Занято в хранилище');intro.append(size,meter);
    }
    const add=btn('Загрузить',()=>openForm(),'pill04 mint7','add');
    add.disabled=!info||!!job||!!info.suspended||!!info.needMail||rows.length>=info.maxTracks||info.used>=info.limit;
    if(!review)bar.append(add);
    if(info?.moderator)bar.append(btn(review?'Мои треки':'Проверка',()=>{review=!review;reviews=null;refresh()}));
    const sync=btn('',refresh,'circle','update');label(sync,'Обновить загрузки');sync.disabled=loading;bar.append(sync);
    header.append(intro,bar);holder.append(header);
    if(error)holder.append(tag('p','cloudHint error7',error));
    if(info?.needMail||info?.suspended)holder.append(tag('p','cloudHint',msg(Error(info.suspended?'suspended':'mail-required'))));
    if(loading&&!info){holder.append(tag('p','cloudHint','Получаем загрузки…'));return}
    const items=(review?reviews||[]:rows).filter(t=>norm(t.artist+' '+t.title).includes(term));
    if(!items.length&&!error){
      const blank=tag('div','cloudBlank');
      const icon=tag('span');icon.innerHTML=ic(review?'check':'send7');
      blank.append(icon,tag('h3','',term?'Ничего не найдено':review?loading?'Загружаем…':'Заявок пока нет':'Здесь будут твои треки'));
      if(!term&&!review)blank.append(tag('p','','Загружай музыку, которой нет в каталоге. Сначала она доступна только тебе.'));
      holder.append(blank);
    }
    for(const t of items){
      const r=basicRow(t,items);r.classList.add('cloudRow');
      const by=r.querySelector('.names small');
      by.textContent=t.artist+' · '+(review&&t.state==='public'?'Есть жалоба':states[t.state]);
      r.querySelector('.heart').hidden=review;r.append(more(t,review));holder.append(r);
    }

  }
  function sheet(title){
    const d=$('vaultSheet');$('vaultTitle').textContent=title;
    $('vaultBody').replaceChildren();tell('vaultStatus','');
    if(!d.open)d.showModal();
    d.scrollTop=0;return $('vaultBody');
  }
  function mount(){
    const d=$('vaultSheet');
    $('vaultClose').onclick=()=>d.close();
    d.addEventListener('close',()=>{taskId++;job?.abort();job=null;$('vaultBody').replaceChildren();repaint()});
    $('cloudAction').onclick=()=>actions(cur);
  }
  function field(form,title,key,limit,hint,required=true){
    const lbl=tag('label','field7',title),i=tag('input');
    i.type='text';i.maxLength=limit;i.id='cloud-'+key;i.placeholder=hint;i.required=required;i.autocomplete='off';
    lbl.append(i);form.append(lbl);return i;
  }
  function tick(form,txt){
    const l=tag('label','check7'),i=tag('input');i.type='checkbox';i.required=true;l.append(i,tag('span','',txt));form.append(l);return i;
  }
  async function uploadFile(file,token,progress,status,signal){
    const origin=await apiOrigin;
    return new Promise((ok,no)=>{
      const x=new XMLHttpRequest();
      if(signal.aborted)return no(Error('cancelled'));
      x.open('PUT',origin+'/api/audio');
      x.timeout=255000;x.setRequestHeader('Authorization','Bearer '+token);
      x.setRequestHeader('Content-Type','application/octet-stream');
      signal.addEventListener('abort',()=>x.abort(),{once:true});
      x.upload.onprogress=e=>{
        if(e.lengthComputable){progress.value=Math.floor(100*e.loaded/e.total);status.textContent='Загружено '+progress.value+'%'}
      };
      x.upload.onload=()=>{progress.removeAttribute('value');status.textContent='Проверяем аудио…'};
      x.onerror=()=>no(Error('network'));x.ontimeout=()=>no(Error('timeout'));x.onabort=()=>no(Error('cancelled'));
      x.onload=()=>{
        let data;try{data=JSON.parse(x.responseText)}catch{}
        if(x.status===200&&data?.track?.id)return ok(data.track);
        no(Error(data?.error||'network'));
      };x.send(file);
    });
  }
  async function openForm(){
    if(!enabled())return;
    if(!info)await refresh();
    if(!info||!enabled())return notify(error||'Не удалось открыть хранилище.');
    if(info.suspended||info.needMail)return notify(msg(Error(info.suspended?'suspended':'mail-required')));
    const p=profile,options=info;
    const form=tag('form','send7'),body=sheet('Загрузить трек');
    const control=tag('input');control.type='file';control.id='cloudFile';control.hidden=true;
    control.accept=options.extended?'audio/mpeg,audio/wav,audio/flac,audio/mp4,audio/ogg,.mp3,.flac,.wav,.m4a,.ogg':'audio/mpeg,.mp3';
    const choose=btn('',()=>control.click(),'pick7');
    const symbol=tag('span','symbol7');symbol.innerHTML=ic('send7');
    const desc=tag('span'),fname=tag('b','','Выбрать файл');
    desc.append(fname,tag('small','',(options.extended?'MP3, WAV, FLAC, M4A, Ogg':'MP3')+' · до '+sizes(options.maxBytes)+' · 15 мин'));
    choose.append(symbol,desc);form.append(control,choose);
    const title=field(form,'Название','title',110,'Название трека');
    const artist=field(form,'Исполнитель','artist',90,'Имя или псевдоним');
    const genre=field(form,'Жанр · необязательно','genre',40,'Например, инди',false);
    const visibility=tag('div','private7');
    visibility.innerHTML=ic('lock');visibility.append(tag('span','','Только для тебя. После загрузки можно подать заявку в общий каталог.'));form.append(visibility);
    const rights=tick(form,'У меня есть право хранить эту запись на сервере.');
    const status=tag('span','sendStatus'),progress=tag('progress');progress.max=100;progress.hidden=true;
    const save=btn('Загрузить',null,'pill04 mint7','send7');save.type='submit';save.disabled=true;
    const stop=btn('Отменить загрузку',()=>job?.abort(),'pill04');stop.hidden=true;
    form.append(status,progress,save,stop);body.append(form);
    let file;
    const valid=()=>{save.disabled=!!job||!file||!rights.checked||!title.value.trim()||!artist.value.trim()};
    form.addEventListener('input',valid);
    control.onchange=async()=>{
      const item=control.files[0];file=null;valid();tell('vaultStatus','');
      if(!item)return;
      fname.textContent=item.name;
      if(item.size>options.maxBytes||item.size<256)return tell('vaultStatus',msg(Error('size')));
      if(!(options.extended?/\.(mp3|wav|flac|m4a|ogg)$/i:/\.mp3$/i).test(item.name))return tell('vaultStatus',msg(Error('format')));
      file=item;
      const parts=item.name.replace(/\.[^.]+$/,'').split(/\s+[—–-]\s+/);
      artist.value=parts.length>1?parts.shift().slice(0,90):'';
      title.value=parts.join(' — ').slice(0,110);
      const old=[title.value,artist.value];valid();
      try{
        const data=await tags(item);
        if(file!==item||job)return;
        if(data.title&&title.value===old[0])title.value=data.title.slice(0,110);
        if(data.artist&&artist.value===old[1])artist.value=data.artist.slice(0,90);
        valid();
      }catch{}
    };
    form.onsubmit=async e=>{
      e.preventDefault();if(!file||p!==profile||job||save.disabled)return;
      const id=++taskId,ctrl=job=new AbortController();
      const freeze=flag=>{for(const elem of [choose,control,title,artist,genre,rights])elem.disabled=flag;save.hidden=flag;progress.hidden=stop.hidden=!flag};
      freeze(true);tell('vaultStatus','');progress.value=0;status.textContent='Готовим загрузку…';
      try{
        const {token}=await op('init',{title:title.value.trim(),artist:artist.value.trim(),genre:genre.value.trim(),rights:rights.checked,size:file.size});
        if(id!==taskId||p!==profile)return;
        const t=await uploadFile(file,token,progress,status,ctrl.signal);
        if(id!==taskId||p!==profile)return;
        job=null;$('vaultSheet').close();browse();notify('«'+t.title+'» сохранён. Сейчас трек слышишь только ты.');
      }catch(err){
        if(p!==profile||id!==taskId)return;
        job=null;freeze(false);status.textContent='';tell('vaultStatus',msg(err));valid();
        if(err.message==='credentials')handleLibraryError(err);
      }
    };
  }
  function purge(id){
    if(cur.id===id)clearPlayer();
    const rest=list=>list.filter(t=>t.id!==id);
    cloud.delete(id);shelfTracks=rest(shelfTracks);lineUp=rest(lineUp);recent04=rest(recent04);
    found=rest(found);wave=rest(wave);flowDirty=true;bag=[];homeSongs=rest(homeSongs);freshSongs=rest(freshSongs);
    drawHome();render();refreshLists(false);syncFavorites();
  }
  function actions(t,checking=false){
    if(!enabled()||t?.source!=='upload')return;
    const own=rows.find(x=>x.id===t.id);
    const el=sheet(checking?'Проверить запись':'О треке'),p=profile;
    const header=tag('div','summary7'),thumb=tag('span','thumb'),title=tag('div');setCover(thumb,t);
    title.append(tag('b','',t.title),tag('span','',t.artist+' · '+secs(t.duration)));header.append(thumb,title);el.append(header);
    if(own)el.append(tag('p','muted',states[own.state]+' · '+sizes(own.size)+(own.notice?' · '+own.notice:'')));
    if(checking)for(const reason of t.reports||[])el.append(tag('p','flag7','Жалоба · '+reason));
    let doing=false;
    async function perform(action,extra,success){
      if(doing||p!==profile)return;
      doing=true;const id=++taskId;
      try{
        await op(action,{id:t.id,...extra});if(profile!==p)return;
        if(id===taskId){$('vaultSheet').close();notify(success)}
        if(['delete','hide'].includes(action))purge(t.id);
        if(action==='append')await refreshLists(tab==='lists');
        if(action==='withdraw'){found=found.filter(x=>x.id!==t.id);render()}
        refresh();
      }catch(e){if(p===profile&&id===taskId)tell('vaultStatus',msg(e))}
      finally{doing=false}
    }
    function confirmAction(action,name,copy,kind=''){
      const box=sheet(name);box.append(tag('p','muted',copy));
      const input=kind==='rights'?tick(box,'У меня есть разрешение на публикацию этой записи.'):kind==='reason'?field(box,'Причина','reason',220,'Не менее 4 символов'):null;
      const go=btn(name,()=>perform(action,kind==='rights'?{rights:input.checked}:kind==='reason'?{reason:input.value.trim()}:{},
        ({publish:'Заявка на проверке',withdraw:'Трек снят',delete:'Запись удалена с сервера',report:'Жалоба отправлена',approve:'Трек опубликован',hide:'Запись снята',decline:'Заявка отклонена',dismiss:'Жалоба закрыта'})[action]),'pill04 mint7');
      if(input){go.disabled=true;input.oninput=()=>{go.disabled=kind==='rights'?!input.checked:input.value.trim().length<4}}
      box.append(go,btn('Назад',()=>actions(t,checking)));
    }
    const action=(a,name,copy,kind,icon='info')=>el.append(option04(name,icon,()=>confirmAction(a,name,copy,kind)));
    if(checking){
      el.append(option04('Прослушать','headset',()=>{if(cur.id!==t.id||!playing())playGroup(t,[t]);$('vaultSheet').close()}));
      if(t.state==='pending'){
        action('approve','Опубликовать','Подтверждаю проверку записи и права на её публикацию.','','check');
        action('decline','Отклонить заявку','Автор увидит причину.','reason','close');
      }else{
        action('hide','Снять с публикации','Трек исчезнет из каталога. Автор увидит причину.','reason','close');
        action('dismiss','Закрыть жалобы','Запись останется в каталоге.','','check');
      }
      return;
    }
    el.append(option04('Добавить в плейлист','plus',()=>{
      const box=sheet('В плейлист');
      box.append(option04('Новый плейлист','plus',()=>{dismiss04();openImport('');showPreview([{t,checked:true}],'Моя музыка')}));
      for(const l of lists)box.append(option04(l.name,'music',()=>perform('append',{list:l.id},'Трек добавлен в плейлист'),l.count+' / 100'));
    }));
    if(own){
      if(['private','declined'].includes(own.state))action('publish','Отправить на проверку','Модератор сможет прослушать запись. После одобрения все слушатели увидят название, исполнителя и жанр и смогут включить трек.','rights','world');
      if(['pending','public'].includes(own.state))action('withdraw',own.state==='public'?'Снять с публикации':'Отозвать заявку','Трек останется только у тебя. Он исчезнет из чужих плейлистов.','','lock');
      action('delete','Удалить с сервера','«'+t.title+'» исчезнет из всех плейлистов и избранного. Исходный файл на устройстве сохранится.','','close');
    }else action('report','Пожаловаться','Сообщи о нарушении прав или другой проблеме. Личные данные указывать не нужно.','reason');
  }
  async function stream(t){
    const {token}=await op('play',{id:t.id});
    if(!/^[a-f0-9]{64}$/.test(token))throw Error('network');
    return (await apiOrigin)+'/api/stream/'+token;
  }
  return {mount,reset,enabled,browse,actions,track,draw,refresh,openForm,stream,more,get rows(){return rows},get active(){return !!job}};
})();
