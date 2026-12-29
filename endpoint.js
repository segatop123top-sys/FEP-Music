'use strict';
// Resolve once per session, before the first cloud request. Never move a signed-in session between hosts.
const Endpoint=(()=>{
  const saved='fep-server-070';
  const autoKey='fep-server-070-auto';
  const pages=location.hostname==='segatop123top-sys.github.io';
  const site='https://fep-music-online.woodsypansy256.chatgpt.site';
  const hosted=location.hostname===new URL(site).hostname||globalThis.document?.documentElement?.dataset.fepSite==='classic';
  const web=(pages||hosted)&&!location.pathname?.startsWith('/android-app-');
  const accountStore='fep-web-profile';
  // The original site and 0.6.1 Pages shared a database. Keep returning listeners there.
  function useClassic(){
    if(!web)return false;
    try{
      const selected=localStorage.getItem(accountStore);
      if(selected==='classic'||selected==='cloud')return selected==='classic';
      return localStorage.getItem('fep-used6')==='yes'||localStorage.getItem('fep-remember6')==='yes'||hosted&&location.hostname==='127.0.0.1';
    }catch{return hosted}
  }
  const classic=useClassic();
  function rememberStore(){
    if(web)try{localStorage.setItem(accountStore,classic?'classic':'cloud')}catch{}
  }
  const discoverURL='https://segatop123top-sys.github.io/FEP-Music/server.json';
  const suggested='https://visited-characters-salvation-machine.trycloudflare.com';
  function valid(raw){
    try{
      const u=new URL(raw);
      if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.hash||u.search||
        !/^[a-z0-9][a-z0-9.-]+\.[a-z]{2,}$/.test(u.hostname)||u.hostname.endsWith('.local'))return '';
      return u.origin;
    }catch{return ''}
  }
  function stored(key){
    try{return valid(localStorage.getItem(key))}catch{return ''}
  }
  async function resolve(app){
    if(!app&&!web)return '';
    if(!app&&classic)return pages?site:'';
    const manual=app&&stored(saved);
    if(manual)return manual;
    const fallback=(app&&stored(autoKey))||suggested;
    if(navigator.onLine===false)return fallback;
    try{
      const r=await fetch(app||hosted?discoverURL:'./server.json',{
        cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(5000)
      });
      if(!r.ok)return fallback;
      const origin=valid((await r.json())?.url);
      if(!origin)return fallback;
      // The Pages CSP only permits the project's published cloud origins.
      if(!app&&!origin.endsWith('.trycloudflare.com'))return fallback;
      if(app)try{localStorage.setItem(autoKey,origin)}catch{}
      return origin;
    }catch{return fallback}
  }
  function mount(app,apiOrigin){
    if(web&&!app){
      $('cloudHint').textContent=classic?'Загрузки и коды по почте':'Аккаунт из старой версии?';
      $('switchCloud').textContent=classic?'Открыть 0.7.0':'Войти в 0.6.1';
      $('switchCloud').onclick=()=>{
        if(profile||busyAuth||pendingSignup||resetStage)return;
        try{
          localStorage.setItem(accountStore,classic?'cloud':'classic');
          if(useClassic()===classic)throw Error('storage');
          $('accountForm').reset();
          location.reload();
        }catch{tell('loginStatus','Разреши хранение данных сайта, чтобы сменить сервер.')}
      };
    }
    if(!app)return;
    const d=$('pairSheet'),field=$('pairURL'),apply=$('pairConfirm');
    const button=$('pairCloud');
    let current=stored(saved)||stored(autoKey)||suggested;
    button.textContent='Сервер';
    apiOrigin.then(origin=>{
      if(d.open&&field.value===current)field.value=origin;
      current=origin;
      button.textContent='Сервер · '+new URL(origin).host;
    });
    button.onclick=()=>{
      if(profile||busyAuth)return;
      $('secret').value='';$('confirm').value='';$('username').value='';
      $('pairReset').hidden=!stored(saved);field.value=current;tell('pairInfo','');d.showModal();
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
  return {mount,resolve,pages,web,classic,rememberStore};
})();
