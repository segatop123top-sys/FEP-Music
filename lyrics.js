/* FEP Music · Lyrics. Only song metadata goes to the lyric search service. */
const FepText = (() => {
  const clean = s => String(s || '').replace(/[\x00-\x1f\x7f]/g, ' ').replace(/\s+/gu,' ').trim();
  const tokens = s => clean(s).normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const shortTitle = s => clean(s).replace(/\s*[([](?:feat\.?|ft\.?|prod\.?|official\b|remaster(?:ed)?\b)[^)\]]*[)\]]/ig,'').replace(/\s+(?:feat\.|ft\.|prod\.)\s+.*$/i,'').trim();
  const lead = s => clean(s).split(/\s+(?:feat\.?|ft\.?|x|&|и)\s+|,\s+/i)[0];
  const clock = (m,s) => 60*Number(m)+Number(s.replace(',','.'));
  const clampNum=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
  function parse(raw){
    const src = String(raw||'').replace(/^\uFEFF/,'').slice(0,175000);
    const shift = clampNum(Number(src.match(/\[offset\s*:\s*([+-]?\d+)\s*\]/i)?.[1])||0,-300000,300000)/1000;
    const rows=[], plain=[];
    for (const ln of src.split(/\r\n?|\n/).slice(0,2200)) {
      if(rows.length>=2400) break;
      const text=ln.trim().slice(0,1800);
      if(!text || /^\[(?:ar|al|ti|au|by|length|offset|re|ve|la|tool|id|encoding|kana)\s*:/i.test(text))continue;
      const stamp=/\[(\d{1,3}):([0-5]?\d(?:[.,]\d+)?)\]/g;
      const marks=Array.from(text.matchAll(stamp), m=>clock(m[1],m[2])).slice(0,20);
      const content=text.replace(stamp,'').trim();
      const enhanced=/<(\d{1,3}):([0-5]?\d(?:[.,]\d+)?)>/g;
      const bare=clean(content.replace(enhanced,''));
      if(!marks.length){if(bare)plain.push({text:bare});continue}
      const starts=[];
      for(const token of content.matchAll(enhanced)){
        const before=content.slice(0,token.index).replace(/<\d{1,3}:[\d.,]+>/g,'');
        starts.push({at:clock(token[1],token[2])-shift,from:clean(before).length});
      }
      for(const time of marks) {
        const at=Math.max(0,time-shift);
        rows.push({at,text:bare,points:starts.map(p=>({from:p.from,at:p.at+time-marks[0]}))});
      }
    }
    rows.sort((a,b)=>a.at-b.at);
    const lines=[];
    for(const row of rows){
      const last=lines.at(-1);
      if(!row.text){if(last&&!last.end&&row.at>last.at)last.end=row.at;continue}
      if(last&&row.at===last.at){if(row.text!==last.text&&last.text.length<1400)last.text+=' / '+row.text;continue}
      lines.push(row);
    }
    return lines.length ? lines : plain;
  }
  // Accept only the timestamps and simple scalar fields of a Lyricsfile. No arbitrary YAML evaluation.
  function wordTimes(lines, yaml){
    if(!yaml||yaml.length>650000||!lines.length||lines[0].at==null)return;
    const synced=[];
    function scalar(s){
      if(s[0]==='"'){try{return JSON.parse(s)}catch{return ''}}
      if(s[0]==="'")return s.slice(1,-1).replace(/''/g,"'");
      return s;
    }
    let row=null,part=null,inWords=false,indent=0,offset=0;
    for(const line of yaml.split('\n').slice(0,23000)){
      const match=line.match(/^( *)(- )?(text|start_ms|end_ms|words):\s*(.*?)\s*$/);
      if(!match)continue;
      const [,space,dash,k,v]=match;
      if(dash&&k==='text'&&(!inWords||space.length<=indent)){
        const text=clean(scalar(v));
        if(!text||text==='>'||text==='|'||text.length>1800||synced.length>=2200)return;
        row={at:null,text,points:[]};synced.push(row);
        indent=space.length;part=null;inWords=false;offset=0;continue;
      }
      if(k==='words'){inWords=true;continue}
      if(!inWords && k==='start_ms' && /^\d+$/.test(v)){
        if(row)row.at=+v/1000;continue;
      }
      if(!row)continue;
      if(!inWords && k==='end_ms' && +v/1000>row.at)row.end=+v/1000;
      if(inWords && dash && k==='text')part=clean(scalar(v));
      if(inWords && part && k==='start_ms' && /^\d+$/.test(v)){
        const idx=row.text.indexOf(part,offset);
        const at=+v/1000;
        if(idx>=0&&at>=row.at-.35&&at>=(row.points.at(-1)?.at??0)){
          row.points.push({from:idx,at});offset=idx+part.length;
        }
        part=null;
      }
    }
    // Timed words can come from a different segmentation than the LRC view.
    if(!synced.some(r=>r.points.length>1)||synced.some(r=>r.at==null||r.at>86400))return;
    if(synced.reduce((n,r)=>n+r.text.length,0)<lines.reduce((n,r)=>n+r.text.length,0)*.62)return;
    synced.sort((a,b)=>a.at-b.at);
    lines.splice(0,lines.length,...synced);
  }
  function rank(records,track){
    const title=tokens(track.title),base=tokens(shortTitle(track.title)),artist=tokens(track.artist);
    const key=tokens(lead(track.artist)),duration=Number(track.duration)||0;
    const variants=s=>tokens(s).split(' ').filter(k=>['live','remix','instrumental','cover','sped','slowed','karaoke','remake','кавер','ремикс','концерт','acoustic','acapella'].includes(k)).sort().join(' ');
    return records.map(r=>{
      const t=tokens(r.title),a=tokens(r.artist),same=t===title;
      const okTitle=same||tokens(shortTitle(r.title))===base;
      const okArtist=a===artist||!!key&&tokens(lead(r.artist))===key;
      const diff=duration&&r.duration?Math.abs(duration-r.duration):null;
      const compatible=!!title&&!!artist&&okTitle&&okArtist&&variants(track.title)===variants(r.title);
      const accurate=compatible&&(diff==null||diff<=Math.max(6,duration*.035));
      const score=(accurate?500:0)+(same?54:okTitle?43:0)+(a===artist?48:okArtist?38:0)
        +(r.sync?20:r.instrumental?1:6)+(r.words?5:0)-(diff==null?7:Math.min(40,diff*1.6));
      return {...r,score,accurate};
    }).sort((a,b)=>b.score-a.score);
  }
  function readRecord(o){
    if(!o || !Number.isSafeInteger(o.id) || !clean(o.trackName))return null;
    const sync=typeof o.syncedLyrics==='string' && /\[\d+:\d+/.test(o.syncedLyrics);
    const text=sync?o.syncedLyrics:o.plainLyrics;
    if(!o.instrumental&&(typeof text!=='string'||!text.trim()||text.length>175000))return null;
    return {id:o.id,title:clean(o.trackName).slice(0,200),artist:clean(o.artistName).slice(0,180),album:/^(?:null|undefined)$/i.test(clean(o.albumName))?'':clean(o.albumName).slice(0,150),
      duration:Number(o.duration)||0,instrumental:!!o.instrumental,sync,words:!!o.hasWordSync,raw:typeof text==='string'?text:'',
      timing:o.hasWordSync&&typeof o.lyricsfile==='string'&&o.lyricsfile.length<650000?o.lyricsfile:''};
  }
  const memory=new Map();
  let hold=0,previous=Promise.resolve();
  function find(title,artist,signal) {
    const params=new URLSearchParams({track_name:clean(title).slice(0,180)});
    if(clean(artist))params.set('artist_name',clean(artist).slice(0,150));
    const key=params.toString();
    const start=previous.then(async()=>{
      if(signal.aborted)throw Error('cancel');
      const cached=memory.get(key);
      if(cached && cached.until>Date.now())return cached.items;
      if(hold>Date.now())throw Error('rate');
      const ctrl=new AbortController(),cancel=()=>ctrl.abort();
      signal.addEventListener('abort',cancel,{once:true});
      const timer=setTimeout(cancel,14500);
      try{
        const res=await fetch('https://lrclib.net/api/search?'+key,{signal:ctrl.signal,credentials:'omit',
          headers:{'X-User-Agent':'FEP Music/0.4.1 (https://github.com/segatop123top-sys/FEP-Music)'},referrerPolicy:'no-referrer'});
        if(res.status===429){
          const h=res.headers.get('Retry-After');
          const ms=h&&/^\d+$/.test(h)?Number(h)*1000:h?Date.parse(h)-Date.now():60000;
          hold=Date.now()+Math.max(1000,ms||60000)*(1+Math.random()*.18);
          throw Error('rate');
        }
        if(!res.ok||!(res.headers.get('Content-Type')||'').includes('json')||Number(res.headers.get('Content-Length'))>6000000)throw Error('offline');
        const result=await res.json();
        if(!Array.isArray(result))throw Error('offline');
        const items=result.slice(0,20).map(readRecord).filter(Boolean);
        memory.set(key,{items,until:Date.now()+(items.length?1200000:75000)});
        while(memory.size>7)memory.delete(memory.keys().next().value);
        return items;
      }finally{clearTimeout(timer);signal.removeEventListener('abort',cancel)}
    });
    previous=start.catch(()=>{}).then(()=>new Promise(r=>setTimeout(r,270)));
    return start;
  }
  return {parse,wordTimes,rank,find,shortTitle,lead,clean,readRecord};
})();

// Optional sing-along verses written for the two instrumental demos.
const lyricDemos = {
 sun: `[00:00.00]Тёплый свет на окнах,
[00:04.80]Город сбавил ход.
[00:07.20]В стёклах остановки
[00:09.60]Небо расцветёт.
[00:12.00]Мы с тобой без карты
[00:14.40]Выйдем наугад.
[00:16.80]Всё, что было завтра,
[00:19.20]Пусть зовёт назад.
[00:21.60]После заката
[00:24.00]Тише звучат города.
[00:28.80]Если ты рядом,
[00:31.20]Я не спешу никуда.
[00:36.00]Редкие такси
[00:38.40]Разрезают синий дым.
[00:40.80]Свет не гаси,
[00:43.20]Давай ещё постоим.
[00:45.60]После заката
[00:48.00]Тише звучат города.
[00:52.80]Если ты рядом,
[00:55.20]Я не спешу никуда.`,
 orbit: `[00:00.00]Слышишь, как дышит Земля?
[00:04.10]Тонкая нить голубая.
[00:08.20]Тысячи окон горят,
[00:12.30]Одно из них я узнаю.
[00:16.40]Там, где кончается ночь,
[00:20.50]Гаснут огни на причалах.
[00:24.60]Я пролетаю над домом,
[00:28.70]Чтобы начать всё сначала.
[00:32.80]Низкая орбита,
[00:36.90]Серебро на проводах.
[00:41.00]Всё ещё открыто
[00:45.10]То окно в моих снах.`
};

function initLyrics(){
  const view=$('lyricView'),sheet=$('lySheet'),menu=$('lyContent'),box=$('lyScroller'),
    list=$('lyLines'),state=$('lyState'),seek=$('lySeek'),file=$('lyFile'),ret=$('lyReturn');
  const selections=new Map(), previews=new Map();
  let track=null, lines=[],active=-1,timed=false,manual=false,source='',positionShift=0,suggestions=[];
  let stamp='',load=null,searchTask=null,frame=0,lastPaint=0,returnTimer,dragging=false,byWord=false;
  let pieces=[],anchor=0,lastOn=false,waitingAlign=false,seekBeforeLoad=null;
  const still=()=>document.body.classList.contains('still');
  const once=(s,t)=>{if(s.textContent!==t)s.textContent=t};
  function read(k){try{return localStorage.getItem(k)||''}catch{return ''}}
  function storeLocal(k,v){try{if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v);return true}catch{return false}}
  const fileKey=()=> 'fep-lrc-04:'+track.id;
  const shiftKey=()=> 'fep-lrc-shift:'+track.id;
  const localArtist=()=>track.artist==='С устройства'?'':track.artist;
  const modeName=r=>r.instrumental?'Без слов':r.words?'По словам':r.sync?'По строкам':'Текст';
  const hasTime=()=>Number.isFinite(audio.duration)&&audio.duration>0;
  const total=()=>hasTime()?audio.duration:track.duration||0;
  const auto=()=>timed&&!widget(track)&&!waitingAlign;
  function cancelTasks(){load?.abort();searchTask?.abort();load=searchTask=null}
  function hint(s){$('lyHint').hidden=!s;once($('lyHint'),s)}
  function showState(title,desc,kind='normal'){
    lines=[];active=-1;timed=false;pieces=[];byWord=false;returnToSong(false);
    list.replaceChildren();box.hidden=true;state.hidden=false;state.replaceChildren();
    hint('');once($('lyBy'),'Выбрать текст');source='';
    if(kind==='busy'){const v=tag('div');v.innerHTML=meter;state.append(v)}
    state.append(tag('h3','',title));
    if(desc)state.append(tag('p','',desc));
    const actions=tag('div','lyActions');
    if(kind==='busy')actions.append(makeBtn('Уточнить поиск',()=>searchMenu(),'','search'));
    else{
      if(kind==='error')actions.append(makeBtn('Повторить',()=>lookup(),'','retry'));
      actions.append(makeBtn(suggestions.length?'Выбрать версию':'Найти текст',()=>searchMenu(),'','search'));
      if(kind!=='error')actions.append(makeBtn('Открыть файл',chooseFile,'','file'));
    }
    state.append(actions);
  }
  function dimensions(instant=true){
    if(!view.open)return;
    view.style.setProperty('--scale',String([.85,1,1.16][Number(st.lySize??1)]||1));
    view.style.setProperty('--lyFade',st.lySharp?'0px':'1.8px');
    const height=box.clientHeight;
    anchor=height*(view.clientWidth>=840&&view.clientHeight>=525 ? .38 : .255);
    list.style.setProperty('--above',auto()?Math.round(anchor)+'px':Math.max(14,height*.048)+'px');
    list.style.setProperty('--below',auto()?Math.round(height-anchor)+'px':Math.max(35,height*.13)+'px');
    if(lines.length&&!manual&&auto())center(instant);
  }
  function center(instant=false){
    const row=lines[Math.max(active,0)]?.node;
    if(!row)return;
    const top=Math.max(0,row.offsetTop-Math.min(anchor,Math.max(8,box.clientHeight-row.offsetHeight-20)));
    box.scrollTo({top,behavior:instant||still()?'auto':'smooth'});
  }
  function returnToSong(centerIt=true){
    clearTimeout(returnTimer);manual=false;list.classList.remove('free');ret.hidden=true;
    if(centerIt&&auto())center();
  }
  function browse(){
    if(!auto())return;
    if(!manual)box.scrollTo({top:box.scrollTop,behavior:'auto'});
    manual=true;ret.hidden=false;list.classList.add('free');clearTimeout(returnTimer);
    if(playing())returnTimer=setTimeout(()=>returnToSong(),6500);
  }
  function breakLine(row,i){
    const text=row.text;
    const limit=lines[i+1]?.at??(total()>row.at?total():row.at+4);
    const end=Math.min(limit,row.end||row.at+6.6);
    const span=Math.max(.15,end-row.at);
    const parts=Array.from(text.matchAll(/\S+\s*/gu));
    const exact=row.points?.length>0;
    const startFor=p=>{
      if(!exact)return row.at+span*.92*p.index/text.length;
      const mark=row.points.find(x=>x.from>=p.index-1&&x.from<p.index+p[0].trimEnd().length);
      return mark?.at??(row.at+span*.92*p.index/text.length);
    };
    const arr=parts.map(p=>({node:tag('span','lyInk',p[0]),at:startFor(p)}));
    for(let n=1;n<arr.length;n++)arr[n].at=Math.max(arr[n].at,arr[n-1].at);
    for(let n=0;n<arr.length;n++)arr[n].end=Math.max(arr[n].at+.04,Math.min(arr[n+1]?.at??end,arr[n].at+1.9));
    row.node.replaceChildren(...arr.map(x=>x.node));
    return arr;
  }
  function highlight(force=false){
    if(!auto()||!lines.length)return;
    const t=(audio.currentTime||0)+positionShift+(previews.get(track.id)||0);
    let lo=0,hi=lines.length;
    while(lo<hi){const mid=(lo+hi)>>1;if(lines[mid].at<=t+.025)lo=mid+1;else hi=mid}
    const index=lo-1;
    if(active!==index||force){
      const old=lines[active];
      if(old){old.node.classList.remove('lit');old.node.removeAttribute('aria-current');old.node.textContent=old.text}
      const prev=active;active=index;pieces=[];
      list.classList.toggle('intro',index<0);
      if(prev!==index||force)for(let k=Math.max(0,Math.min(prev,index));k<=Math.max(prev,index);k++)lines[k]?.node.classList.toggle('past',k<index);
      const row=lines[index];
      if(row){
        row.node.classList.add('lit');row.node.setAttribute('aria-current','true');
        if(!still())pieces=breakLine(row,index);
      }
      if(!manual)center(force||Math.abs(index-prev)>3);
    }
    if(auto()&&lines[0].at>2){
      if(index<0)hint('До первой строки · '+secs(Math.max(0,Math.ceil(lines[0].at-t))));
      else if($('lyHint').textContent.startsWith('До первой строки'))hint('');
    }
    for(const word of pieces){
      const fill=clamp((t-word.at)/(word.end-word.at),0,1);
      const cls=fill===1?'lyInk done':fill>0?'lyInk filling':'lyInk';
      if(cls!==word.node.className)word.node.className=cls;
      if(fill>0&&fill<1)word.node.style.setProperty('--fill',Math.round(fill*100)+'%');
    }
  }
  function pickLine(line){
    if(widget(track)||!timed||track!==cur)return;
    if(waitingAlign){
      previews.set(track.id,line.at-(audio.currentTime||0)-positionShift);
      waitingAlign=false;list.classList.remove('plain');hint('');dimensions();
      returnToSong(false);highlight(true);return;
    }
    const t=Math.max(0,line.at-positionShift-(previews.get(track.id)||0));
    if(track.source==='deezer'&&t>total()+.1){
      hint('Эта строка за пределами фрагмента. В меню можно изменить привязку.');return;
    }
    returnToSong(false);
    if(hasTime())jump(t);
    else{seekBeforeLoad={track,t};play()}
    highlight(true);
  }
  function draw(raw,labelText,timing=''){
    const parsed=FepText.parse(raw);
    if(!parsed.length)return false;
    FepText.wordTimes(parsed,timing);
    lines=parsed;source=labelText;timed=lines[0].at!=null;
    byWord=timed&&lines.some(l=>l.points?.length>1);
    waitingAlign=timed&&track.source==='deezer'&&!previews.has(track.id);
    active=-1;pieces=[];state.hidden=true;state.replaceChildren();box.hidden=false;
    list.className=auto()?'':'plain';
    const frag=document.createDocumentFragment();
    for(const line of lines){
      const btn=timed&&!widget(track);
      const node=tag(btn?'button':'p','lyLine',line.text);
      node.dir='auto';line.node=node;
      if(btn){node.onclick=()=>pickLine(line);node.type='button';node.title=secs(line.at)}
      frag.append(node);
    }
    list.replaceChildren(frag);box.scrollTop=0;returnToSong(false);
    once($('lyBy'),labelText);
    hint(waitingAlign?'Фрагмент Deezer. Нажми на строку, которую слышишь сейчас.':widget(track)?'Текст без синхронизации с плеером '+providers[track.source]+'.':'');
    dimensions();highlight(true);return true;
  }
  function chooseRecord(record){
    if(!record)return;
    load?.abort();searchTask?.abort();
    if(record.instrumental){
      showState('Без вокала','В LRCLIB эта версия отмечена как инструментальная. Можно поискать другую запись.');return;
    }
    if(!draw(record.raw,'LRCLIB',record.timing)){
      showState('В этой версии нет текста','Попробуй другую запись или файл LRC.');return;
    }
    selections.set(track.id,record);
    if(selections.size>24)selections.delete(selections.keys().next().value);
  }
  async function lookup(){
    load?.abort();searchTask?.abort();
    const controller=load=new AbortController(),signal=controller.signal;
    const title=FepText.clean(track.title),artist=localArtist();
    showState('Ищем текст…',artist+' · '+title,'busy');
    try{
      const names=[[title,artist]];
      const short=FepText.shortTitle(title),main=FepText.lead(artist);
      if(short&&main&&(title!==short||artist!==main))names.push([short,main]);
      if(artist)names.push([short||title,'']);
      const found=new Map();
      for(const [q,a] of names){
        if(signal.aborted)return;if(!q)continue;
        const matches=await FepText.find(q,a,signal);
        if(signal.aborted||cur!==track||!view.open)return;
        for(const row of matches)found.set(row.id,row);
        suggestions=FepText.rank([...found.values()],track).slice(0,20);
        const first=suggestions[0];
        if(first?.accurate){chooseRecord(first);return}
      }
      if(suggestions.length)showState('Выбери запись','Нашлись похожие версии. Проверь исполнителя и длительность.');
      else showState('Текст не найден','Уточни название или добавь свой файл LRC или TXT.');
    }catch(error){
      if(!signal.aborted)showState('Поиск недоступен',error.message==='rate'?'Сервис просит немного подождать.':'Проверь подключение или открой файл с устройства.','error');
    }
  }
  function sync(){
    if(!view.open)return;
    const currentStamp=JSON.stringify([cur.id,cur.title,cur.artist,cur.cover]);
    if(stamp===currentStamp&&cur===track){heart($('lyHeart'),track);$('lyHeart').hidden=!!profile&&!!track.local;return}
    const same=track?.id===cur.id&&track.title===cur.title&&track.artist===cur.artist;
    stamp=currentStamp;track=cur;seekBeforeLoad=null;
    setCover($('lyCover'),track);setCover($('lyAura'),track);once($('lyTitle'),track.title);once($('lyArtist'),track.artist);
    heart($('lyHeart'),track);$('lyHeart').hidden=!!profile&&!!track.local;
    $('lyTrack').hidden=widget(track);$('lySpeed').hidden=widget(track);dragging=false;
    if(same)return;
    cancelTasks();sheet.close();suggestions=[];source='';returnToSong(false);
    positionShift=clamp(+read(shiftKey()),-20,20);
    const own=read(fileKey());
    if(own&&draw(own,'Мой файл'))return;
    if(selections.has(track.id)){chooseRecord(selections.get(track.id));return}
    if(track.source==='fep'&&lyricDemos[track.id]){
      draw(lyricDemos[track.id],'Караоке · FEP mods');return;
    }
    if(track.local)showState('Текст с устройства','Открой TXT или LRC. Для поиска в LRCLIB можно отправить только исполнителя и название.');
    else if(track.kind!=='music'||track.source==='fep')showState('Голосовая запись','Для неё можно открыть свой текст.');
    else if(st.lyOffline)showState('Автопоиск выключен','Найди слова вручную или добавь файл с устройства.');
    else lookup();
  }
  function present(){
    const t=dragging?+seek.value:audio.currentTime||0,d=total(),on=playing();
    if(!dragging){
      seek.max=d||1;seek.value=t;seek.disabled=!hasTime();bar(seek);
    }
    const time=secs(t),len=secs(d||NaN);
    if($('lyAt').textContent!==time||$('lyLength').textContent!==len){
      once($('lyAt'),time);once($('lyLength'),len);seek.setAttribute('aria-valuetext',time+' из '+len);
    }
    const action=widget(track)?'grid':on?'pause':'play';
    if(lastOn!==action){
      lastOn=action;$('lyPlay').innerHTML=ic(action);
      label($('lyPlay'),widget(track)?'К плееру сервиса':on?'Пауза':'Воспроизвести');
    }
    once($('lySpeed'),String(rate).replace('.',',')+'×');
    highlight();
  }
  function tick(now){
    if(!view.open)return;
    if(now-lastPaint>=(playing()?30:130)){
      if(cur!==track)sync();present();lastPaint=now;
    }
    frame=requestAnimationFrame(tick);
  }
  function open(){
    if(view.open)return;
    cancelAnimationFrame(frame);view.showModal();sync();present();frame=requestAnimationFrame(tick);
  }
  function begin(title){
    load?.abort();searchTask?.abort();
    once($('lySheetTitle'),title);once($('lyNote'),'');menu.replaceChildren();
    if(!sheet.open)sheet.showModal();sheet.scrollTop=0;
  }
  function searchMenu(){
    begin('Найти текст');
    const f=tag('form'),title=tag('input'),artist=tag('input'),send=tag('button','primary','Искать в LRCLIB'),result=tag('div','lyFound'),desc=tag('p','lyDesc');
    title.id='lyInputTitle';artist.id='lyInputArtist';title.required=true;
    title.maxLength=180;artist.maxLength=150;title.value=track.title;artist.value=localArtist();
    const t=tag('label','','Песня'),a=tag('label','','Исполнитель');t.htmlFor=title.id;a.htmlFor=artist.id;
    artist.placeholder='Можно оставить пустым';send.type='submit';f.append(t,title,a,artist,send);
    menu.append(f,desc,result,makeBtn('Открыть LRC или TXT',chooseFile,'','file'));
    const show=items=>{
      result.replaceChildren();
      for(const item of items){
        const pick=makeBtn('',()=>{sheet.close();previews.delete(track.id);chooseRecord(item)},''),name=tag('span');
        name.append(tag('b','',item.title),tag('small','',item.artist),tag('small','',item.album));
        const type=tag('em','',modeName(item));
        if(item.duration)type.append(tag('small','',secs(item.duration)));
        pick.append(name,type);result.append(pick);
      }
      desc.textContent=items.length?'Сравни исполнителя и длительность записи.':'Совпадений нет. Попробуй убрать исполнителя или название ремикса.';
    };
    if(suggestions.length)show(suggestions);else desc.textContent='В LRCLIB уйдут только эти два поля. Аудиофайл остаётся на устройстве.';
    f.onsubmit=async e=>{
      e.preventDefault();if(!title.value.trim()){title.focus();return}
      const c=searchTask=new AbortController();send.disabled=true;result.replaceChildren();desc.textContent='Ищем…';
      try{
        const items=await FepText.find(title.value,artist.value,c.signal);
        if(c.signal.aborted)return;
        suggestions=FepText.rank(items,{title:title.value,artist:artist.value,duration:track.duration});
        show(suggestions);
      }catch(err){
        if(!c.signal.aborted)desc.textContent=err.message==='rate'?'Слишком много запросов. Попробуй позже.':'Не удалось связаться с LRCLIB. Попробуй ещё раз.';
      }finally{send.disabled=false}
    };
  }
  function prefs(){
    begin('Параметры текста');
    const note=tag('p','lyDesc',source?source+' · '+(auto()?byWord?'Подсветка по словам':'Подсветка по строкам':'Чтение без подсветки'):'Подбери версию или добавь текст с устройства.');
    if(source==='LRCLIB'){
      const r=selections.get(track.id);
      if(r)note.textContent+='\n'+r.artist+' — '+r.title;
    }
    menu.append(note,makeBtn('Найти другую версию',searchMenu,'','search'),makeBtn('Открыть LRC или TXT',chooseFile,'','file'));
    if(read(fileKey()))menu.append(makeBtn('Убрать свой файл',()=>{
      if(!storeLocal(fileKey(),null)){once($('lyNote'),'Не удалось изменить хранилище.');return}
      sheet.close();track=null;sync();
    },'','close'));
    function config(title){
      const g=tag('div','lyConfig'),btns=tag('div');g.append(tag('span','',title),btns);menu.append(g);return btns;
    }
    const sizes=config('Размер текста');
    ['A−','A','A+'].forEach((size,i)=>{
      const b=makeBtn(size,()=>{
        st.lySize=i;savePrefs();for(const el of sizes.children)press(el,el===b);dimensions();
      },'');press(b,i===(st.lySize??1));label(b,['Компактный','Обычный','Крупный'][i]);sizes.append(b);
    });
    if(auto()){
      const shift=config('Сдвиг текста');
      function adjust(n){
        positionShift=clamp(n,-20,20);storeLocal(shiftKey(),String(positionShift));
        once(reset,(positionShift>0?'+':'')+String(positionShift).replace('.',',')+' с');highlight(true);
      }
      const reset=makeBtn('0 с',()=>adjust(0),'resetShift');label(reset,'Сбросить сдвиг');
      const earlier=makeBtn('−',()=>adjust(positionShift-.5),''),later=makeBtn('+',()=>adjust(positionShift+.5),'');
      label(earlier,'Показывать на полсекунды позже');label(later,'Показывать на полсекунды раньше');
      shift.append(earlier,reset,later);once(reset,(positionShift>0?'+':'')+String(positionShift).replace('.',',')+' с');
    }
    if(track.source==='deezer'&&timed&&!waitingAlign)menu.append(makeBtn('Заново привязать фрагмент',()=>{
      previews.delete(track.id);sheet.close();track=null;sync();
    },'','clock'));
    function setting(title,key){
      const g=config(title),b=makeBtn('',()=>{st[key]=!st[key];savePrefs();paint();dimensions()},'');
      function paint(){press(b,!st[key]);once(b,st[key]?'Выкл.':'Вкл.');label(b,title)}
      paint();g.append(b);
    }
    setting('Размытие строк','lySharp');setting('Автопоиск онлайн','lyOffline');
    const credit=tag('a','lyCredit','Тексты и синхронизация · LRCLIB');credit.href='https://lrclib.net/';credit.target=mobileApp?'_self':'_blank';credit.rel='noopener noreferrer';
    menu.append(credit);
  }
  function chooseFile(){file.value='';file.click()}
  file.onchange=async()=>{
    const f=file.files?.[0],target=track;
    if(!f)return;
    try{
      if(f.size>175000)throw Error('big');
      const bytes=await f.arrayBuffer();
      if(target!==cur||!view.open)return;
      let text;
      try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{text=new TextDecoder('windows-1251').decode(bytes)}
      if(!text.trim()||text.includes('\0')||!FepText.parse(text).length)throw Error('bad');
      cancelTasks();
      const ok=storeLocal(fileKey(),text);
      sheet.close();previews.delete(track.id);draw(text,'Мой файл');
      if(!ok)hint('Файл открыт на этот раз. Не хватило места для сохранения.');
    }catch{const s='Нужен TXT или LRC до 175 КБ в UTF-8 или Windows-1251.';if(sheet.open)once($('lyNote'),s);else hint(s)}
  };
  $('lyHeart').onclick=async()=>{const t=track;await toggleStar(t);if(track===t)heart($('lyHeart'),t)};
  $('lyDots').onclick=prefs;$('lyBy').onclick=()=>lines.length?prefs():searchMenu();
  $('lyPlay').onclick=()=>{if(widget(cur)){view.close();toDeck();return}toggle();present()};
  $('lySpeed').onclick=()=>{const speeds=[1,1.15,1.25,1.5,.75];rate=speeds[(speeds.indexOf(rate)+1)%speeds.length];syncSound();present()};
  ret.onclick=()=>returnToSong();
  const doSeek=()=>{dragging=false;returnToSong(false);jump(+seek.value);present()};
  seek.oninput=()=>{dragging=true;bar(seek);once($('lyAt'),secs(+seek.value))};
  seek.onchange=doSeek;seek.onpointercancel=()=>{dragging=false};
  box.addEventListener('touchmove',browse,{passive:true});box.addEventListener('wheel',browse,{passive:true});
  box.onkeydown=e=>{if(['PageUp','PageDown','ArrowUp','ArrowDown','Home','End'].includes(e.key))browse()};
  view.addEventListener('keydown',e=>{
    if(e.code==='Space'&&e.target.tagName!=='BUTTON'&&e.target!==seek&&!widget(track)){e.preventDefault();toggle()}
  });
  for(const a of [streamAudio,deviceAudio]){
    a.addEventListener('loadedmetadata',()=>{
      if(a!==audio||!view.open)return;
      if(seekBeforeLoad?.track===cur){jump(seekBeforeLoad.t);seekBeforeLoad=null}
      present();
    });
    for(const event of ['play','pause','seeking','ratechange'])a.addEventListener(event,()=>{if(a===audio&&view.open&&track===cur)present()});
  }
  sheet.addEventListener('close',()=>{
    if(sheet.open)return;
    searchTask?.abort();
    if(view.open&&load?.signal.aborted&&state.querySelector('.bars'))showState('Поиск остановлен','Выбери другую запись или повтори поиск.','error');
  });
  view.addEventListener('close',()=>{
    if(view.open)return;
    cancelAnimationFrame(frame);cancelTasks();clearTimeout(returnTimer);sheet.close();lastOn=false;
    stamp='';track=null;lines=[];pieces=[];suggestions=[];list.replaceChildren();menu.replaceChildren();
  });
  if('ResizeObserver' in window)new ResizeObserver(()=>dimensions()).observe(box);
  window.addEventListener('resize',()=>dimensions());
  return {open,sync};
}
