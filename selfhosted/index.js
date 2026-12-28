import http from 'node:http';
import {createInterface} from 'node:readline';
import {appendFileSync,existsSync,readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
process.umask(0o077);
const local=process.argv.includes('--local');
const cfg=local?{}:JSON.parse(readFileSync('play2go.json','utf8'));
if(existsSync('.env')&&typeof process.loadEnvFile==='function')process.loadEnvFile('.env');
const env={...cfg,...process.env};
if(local){
  env.PORT=process.env.PORT||'3000';env.HOST='127.0.0.1';env.PUBLIC_ORIGIN='';env.TLS_CERT=env.TLS_KEY='';
  env.TRUST_CADDY='0';env.DATA_DIR=process.env.DATA_DIR||'data-local';
}else env.PORT=process.env.SERVER_PORT||process.env.PORT||cfg.PORT;
const [major,minor]=process.versions.node.split('.').map(Number);
const supported=major>=21;
if(!supported)console.error('Выберите Node.js 21 или новее в настройках запуска и перезапустите сервер.');
let server;
const tunnelMode=!local&&env.TUNNEL==='cloudflared';
if(!supported||(!local&&!env.PUBLIC_ORIGIN&&!tunnelMode)){
  // Unconfigured installations expose only readiness, never the player or authentication.
  server=http.createServer({maxHeaderSize:4096,headersTimeout:8000,requestTimeout:10000},(req,res)=>{
    const health=req.method==='GET'&&req.url==='/api/health';
    res.writeHead(health?200:503,{'Content-Type':'application/json','Cache-Control':'no-store','Connection':'close','X-Content-Type-Options':'nosniff'});
    res.end(JSON.stringify({service:'fep-music',uploads:0,setup:supported?'https-required':'node-21-or-newer-required'}));
  });
  server.maxConnections=16;
  server.listen(Number(env.PORT),env.HOST,()=>{
    console.log('Started · FEP Music 0.7.0 · Node '+process.version+' · порт '+env.PORT+' · только диагностика');
    if(supported)console.log('HTTPS не настроен. Вход и загрузки закрыты. См. START-RU.md');
  });
  const input=createInterface({input:process.stdin,terminal:false});
  input.on('line',s=>{if(s.trim().toLowerCase()==='stop'){input.close();server.close()}});
  server.on('close',()=>input.close());
}else{
  const {application,settings}=await import('./server/server.js');
  const {moderators,attachConsole}=await import('./server/operator.js');
  if(tunnelMode)env.HOST='127.0.0.1';
  const config=settings(env);
  const instance=application(config);
  server=instance.server;
  const count=moderators(instance.db,env.MODERATOR_IDS||'',config.bootstrapModerator);
  attachConsole(instance.db,server);
    let stopping=false,tunnelChild=null;
    const logTunnel=line=>{try{appendFileSync(join(config.folder,'tunnel.log'),new Date().toISOString()+' '+line+'\n',{mode:0o600})}catch{}};
  server.listen(config.port,config.host,async()=>{
    console.log('Started · FEP Music 0.7.0 · '+(tunnelMode?'локальный порт '+config.port:config.origin)+' · Node '+process.version);
    console.log('Файлы '+(config.limits.extended?'MP3, M4A, FLAC, WAV, Ogg':'MP3')+' · модераторов '+count);
    if(!count)console.log('Очередь публикаций ждёт назначения модератора. См. START-RU.md');
    if(!tunnelMode)return;
    const {ensureCloudflared,startCloudflared}=await import('./server/tunnel.js');
    async function openTunnel(){
      try{
        const binary=await ensureCloudflared({download:env.TUNNEL_DOWNLOAD==='1'});
        const tunnel=startCloudflared({port:config.port,binary,logFile:join(config.folder,'tunnel.log')});
        const address=await tunnel.ready;
        if(stopping){tunnel.stop();return}
        tunnelChild=tunnel;
        config.origin=address;
        try{writeFileSync(join(config.folder,'tunnel-url.txt'),address+'\n',{mode:0o600})}catch{}
        console.log('HTTPS-туннель готов: '+address);
        logTunnel('tunnel ready '+address);
        console.log('Вход, почта и загрузки доступны по этому адресу. Ссылка живёт, пока работает процесс.');
        tunnel.child.once('exit',()=>{
          if(tunnelChild===tunnel)tunnelChild=null;
          if(stopping)return;
          console.log('Переподключаю HTTPS-туннель через 4 секунды…');
          setTimeout(openTunnel,4000);
        });
      }catch(error){
        logTunnel('tunnel start failed: '+(error?.message||'ошибка'));
        console.error('HTTPS-туннель не запущен: '+(error?.message||'ошибка'));
        if(env.TUNNEL_DOWNLOAD!=='1')console.error('Установите cloudflared в bin/ или включите TUNNEL_DOWNLOAD=1.');
        if(!stopping)setTimeout(openTunnel,15000);
      }
    }
    openTunnel();
  });
  server.on('close',()=>{stopping=true;tunnelChild?.stop?.()});
}
server.once('close',()=>{process.stdin.destroy();process.stdin.unref?.()});
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{process.stdin.pause();server.close()});
