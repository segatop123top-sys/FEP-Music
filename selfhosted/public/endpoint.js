'use strict';
// Web deployments are same-origin. A tester must explicitly select a server in the Android app.
const Endpoint=(()=>{
  const saved='fep-server-070';
  const autoKey='fep-server-070-auto';
  const fallback='https://fep-music-online.woodsypansy256.chatgpt.site';
  const discoverURL='https://segatop123top-sys.github.io/FEP-Music/server.json';
  let suggested='https://visited-characters-salvation-machine.trycloudflare.com',discovered='';
  function valid(raw){
    try{
      const u=new URL(raw);
      if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.hash||u.search||
        !/^[a-z0-9][a-z0-9.-]+\.[a-z]{2,}$/.test(u.hostname)||u.hostname.endsWith('.local'))return '';
      return u.origin;
    }catch{return ''}
  }
  function value(app){
    if(!app)return location.hostname==='segatop123top-sys.github.io'?fallback:'';
    try{const stored=valid(localStorage.getItem(saved));if(stored)return stored;const auto=valid(localStorage.getItem(autoKey));if(auto)return auto}catch{}
    return valid(suggested);
  }
  async function discover(auto=false){
    try{
      const r=await fetch(discoverURL,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(7000)});
      if(!r.ok)return;
      const v=valid((await r.json())?.url);
      if(!v)return;
      discovered=v;
      let user='';try{user=valid(localStorage.getItem(saved))||''}catch{}
      if(auto&&!user){
        let old='';try{old=valid(localStorage.getItem(autoKey))||''}catch{}
        if(old!==v){
          try{localStorage.setItem(autoKey,v)}catch{}
          if(API!==v){location.reload();return}
        }
      }
      const d=$('pairSheet'),field=$('pairURL');
      if(d?.open&&field&&(!field.value.trim()||valid(field.value.trim())===suggested))field.value=v;
    }catch{}
  }
  function mount(app){
    if(!app)return;
    discover(true);
    const d=$('pairSheet'),field=$('pairURL'),apply=$('pairConfirm');
    $('pairCloud').textContent=API?'Сервер · '+new URL(API).host:'Сервер · прежнее облако';
    $('pairCloud').onclick=()=>{
      if(profile||busyAuth)return;
      $('secret').value='';$('confirm').value='';$('username').value='';
      if(!discovered)discover();
      let stored='';try{stored=localStorage.getItem(saved)||''}catch{}
      $('pairReset').hidden=!stored;field.value=API||discovered||suggested;tell('pairInfo','');d.showModal();
    };
    $('pairClose').onclick=()=>d.close();
    const set=v=>{
      if(profile||busyAuth||!d.open)return;
      try{
        if(v)localStorage.setItem(saved,v);else{localStorage.removeItem(saved);localStorage.removeItem(autoKey)}
        localStorage.removeItem('fep-remember6');localStorage.removeItem('fep-used6');
        location.reload();
      }catch{tell('pairInfo','Не удалось сохранить адрес.')};
    };
    $('pairReset').onclick=()=>set('');
    apply.onclick=async()=>{
      const endpoint=valid(field.value.trim());
      if(!endpoint)return tell('pairInfo','Укажи полный HTTPS-адрес без пути.');
      apply.disabled=true;field.disabled=true;tell('pairInfo','Проверяем соединение без передачи данных входа…');
      try{
        const r=await fetch(endpoint+'/api/health',{cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(9000)});
        if(!r.ok)throw Error();
        const data=await r.json();
        if(data.service!=='fep-music'||data.uploads!==1)throw Error();
        if(d.open&&valid(field.value.trim())===endpoint)set(endpoint);
      }catch{tell('pairInfo','Сервер FEP Music не ответил по HTTPS. Проверь адрес и запуск сервера.')}
      finally{apply.disabled=false;field.disabled=false}
    };
  }
  return {mount,value,discover};
})();
