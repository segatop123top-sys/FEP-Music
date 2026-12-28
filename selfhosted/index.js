import http from 'node:http';
import {createInterface} from 'node:readline';
import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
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
if(!supported||(!local&&!env.PUBLIC_ORIGIN)){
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
  const config=settings(env);
  const instance=application(config);
  server=instance.server;
  const count=moderators(instance.db,env.MODERATOR_IDS||'');
  attachConsole(instance.db,server);
  server.listen(config.port,config.host,()=>{
    console.log('Started · FEP Music 0.7.0 · '+config.origin+' · Node '+process.version);
    console.log('Файлы '+(config.limits.extended?'MP3, M4A, FLAC, WAV, Ogg':'MP3')+' · модераторов '+count);
    if(!count)console.log('Очередь публикаций ждёт назначения модератора. См. START-RU.md');
  });
}
server.once('close',()=>{process.stdin.destroy();process.stdin.unref?.()});
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{process.stdin.pause();server.close()});
