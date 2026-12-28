import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));
const VERSION='2026.12.2';
const SHA256={
  x64:'758796d8fdea3c095a6899865e50a7a80b99d12d63a6e0e881ac14dcb1da51c2'
};
const url=arch=>'https://github.com/cloudflare/cloudflared/releases/download/'+VERSION+'/cloudflared-linux-'+arch;
const localName=arch=>'cloudflared-linux-'+arch;

export function cloudflaredPath(env=process.env){
  const arch=process.arch==='arm64'?'arm64':'amd64';
  const candidates=[env.TUNNEL_BINARY,join(root,'bin',localName(arch)),join(root,'bin','cloudflared-linux-amd64')].filter(Boolean);
  return candidates.find(path=>existsSync(path))||'';
}

export async function ensureCloudflared({download=false,log=console}={}){
  const existing=cloudflaredPath();
  if(existing){try{chmodSync(existing,0o755)}catch{};return existing}
  const arch=process.arch==='x64'?'amd64':process.arch==='arm64'?'arm64':'';
  const expected=SHA256[arch];
  if(!download||!arch||!expected)throw Error('Файл cloudflared не найден. Установите его в bin/ или включите TUNNEL_DOWNLOAD=1 для x64.');
  const folder=join(root,'bin');mkdirSync(folder,{recursive:true,mode:0o700});
  const target=join(folder,localName(arch)),tmp=target+'.download';
  log.log('Скачиваю cloudflared '+VERSION+' для '+arch+'…');
  const response=await fetch(url(arch),{redirect:'follow',signal:AbortSignal.timeout(180000)});
  if(!response.ok)throw Error('Не удалось скачать cloudflared: HTTP '+response.status);
  const bytes=Buffer.from(await response.arrayBuffer());
  const actual=createHash('sha256').update(bytes).digest('hex');
  if(bytes.length<2000000||actual!==expected)throw Error('Контрольная сумма cloudflared не совпала');
  writeFileSync(tmp,bytes,{mode:0o700});
  chmodSync(tmp,0o755);renameSync(tmp,target);
  log.log('cloudflared установлен: '+target);
  return target;
}

export function startCloudflared({port,binary,log=console,logFile=''}){
  let child,settled=false,stopped=false;
  const write=line=>{if(!logFile)return;try{appendFileSync(logFile,new Date().toISOString()+' '+line+'\n',{mode:0o600})}catch{}};
  let resolveReady,rejectReady;
  const ready=new Promise((resolve,reject)=>{resolveReady=resolve;rejectReady=reject});
  let last='';
  const timer=setTimeout(()=>{
    if(settled)return;
    settled=true;rejectReady(Error('HTTPS-туннель не запустился за 45 секунд'+(last?': '+last.slice(-400):'')));
    try{child?.kill('SIGTERM')}catch{}
  },45000);
  const protocol=process.env.TUNNEL_PROTOCOL||'auto';
  child=spawn(binary,['tunnel','--url','http://127.0.0.1:'+port,'--no-autoupdate','--protocol',protocol],
    {stdio:['ignore','pipe','pipe'],env:{...process.env,HOME:join(root,'.cloudflared'),TUNNEL_TRANSPORT_PROTOCOL:protocol}});
  const onData=chunk=>{
    for(const line of String(chunk).split(/\r?\n/)){
      if(!line.trim())continue;
      last=line;
      write(line);
      log.log('cloudflared: '+line.replace(/^.*?\b(?:INF|WRN|ERR)\b\s*/,''));
      const match=line.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
      if(match&&!settled){
        settled=true;clearTimeout(timer);resolveReady(match[0]);
      }
    }
  };
  child.stdout.on('data',onData);child.stderr.on('data',onData);
  child.on('error',error=>{
    write('spawn error: '+error.message);
    if(settled)return;settled=true;clearTimeout(timer);rejectReady(Error('cloudflared: '+error.message));
  });
  child.on('exit',(code,signal)=>{
    write('exit code='+code+' signal='+signal);
    if(!settled){settled=true;clearTimeout(timer);rejectReady(Error('cloudflared завершился до подключения'+(last?': '+last.slice(-400):'')))}
    if(stopped)return;
    log.error('HTTPS-туннель закрыт'+(signal?' ('+signal+')':' (код '+code+')'));
  });
  return {ready,stop(){stopped=true;try{child?.kill('SIGTERM')}catch{}},child};
}

// Useful for small diagnostics and for tests that do not start the real process.
export function cloudflaredVersionKnown(){return VERSION}
