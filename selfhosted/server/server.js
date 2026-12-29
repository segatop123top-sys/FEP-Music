import http from 'node:http';
import https from 'node:https';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {X509Certificate,randomBytes} from 'node:crypto';
import {isIP} from 'node:net';
import {fileURLToPath} from 'node:url';
import {statSync,readdirSync,createReadStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {join,resolve,extname} from 'node:path';
import {execFileSync} from 'node:child_process';
import {storage} from './storage.js';
import {mediaStore} from './media.js';
import {bad,mib} from './encoding.js';
import {originGit,reply} from './catalog.js';
import {ensureBootstrapModerator,library} from './library.js';
import {cleanupMail,validEmail} from './confirm.js';
import {GET as search} from './search.js';
import {GET as embed} from './embed.js';
import {GET as transfer} from './import.js';
const appRoot=fileURLToPath(new URL('../public/',import.meta.url));
const appOrigin='https://fep-music-online.woodsypansy256.chatgpt.site';
const apis=new Map([['/api/search',search],['/api/embed',embed],['/api/import',transfer]]);
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
 '.webmanifest':'application/manifest+json','.json':'application/json','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.ttf':'font/ttf','.txt':'text/plain; charset=utf-8','.apk':'application/vnd.android.package-archive'};
const assets=new Map();
for(const sub of ['','assets/'])for(const name of readdirSync(join(appRoot,sub))){
  if(!mime[extname(name)]||name.startsWith('.'))continue;
  const path=join(appRoot,sub,name);
  if(statSync(path).isFile())assets.set('/'+sub+name,path);
}
assets.set('/',assets.get('/index.html'));
export function settings(env=process.env){
  function int(key,value,min=1,max=1000000000){
    const n=Number(env[key]||value);
    if(!Number.isSafeInteger(n)||n<min||n>max)throw Error('Проверьте '+key);
    return n;
  }
  const port=int('PORT',env.SERVER_PORT||3000,1,65535);
  const tunnel=env.TUNNEL==='cloudflared';
  const local='http://127.0.0.1:'+port,origin=env.PUBLIC_ORIGIN||local;
  if(origin!==local&&(!/^https:\/\/[a-z\d][a-z\d.-]*\.[a-z]{2,}(?::[0-9]{2,5})?$/.test(origin)||new URL(origin).origin!==origin))throw Error('PUBLIC_ORIGIN должен быть полным HTTPS-адресом без пути');
  const host=tunnel?'127.0.0.1':env.HOST||'127.0.0.1';
  if(origin===local&&host!=='127.0.0.1')throw Error('Для внешнего доступа нужен PUBLIC_ORIGIN');
  const folder=resolve(env.DATA_DIR||'data');
  if((folder+'/').startsWith(appRoot))throw Error('Храните базу вне public');
  const directMail=env.FEP_GMAIL_URL||env.BREVO_API_KEY;
  const smtpMail=!!(env.SMTP_HOST&&env.SMTP_USER&&env.SMTP_PASS);
  if(directMail&&(!env.FEP_MAIL_FROM||!env.FEP_OTP_SECRET||env.FEP_OTP_SECRET.length<32))throw Error('Проверьте FEP_MAIL_FROM и FEP_OTP_SECRET');
  if(smtpMail&&!validEmail(env.FEP_MAIL_FROM||''))throw Error('Проверьте FEP_MAIL_FROM для SMTP');
  if(smtpMail&&!validEmail(env.SMTP_USER||''))throw Error('Проверьте SMTP_USER');
  const relayMail=String(env.MAIL_RELAY_ENABLED)==='1'&&/^https:\/\/[a-z\d][a-z\d.-]*\.[a-z]{2,}$/.test(String(env.MAIL_RELAY_ORIGIN||''));
  let otp=env.FEP_OTP_SECRET||'';
  if(!otp&&(relayMail||smtpMail)){
    const secretFile=join(folder,'mail-secret');
    if(existsSync(secretFile))otp=readFileSync(secretFile,'utf8').trim();
    if(otp.length<32){otp=randomBytes(32).toString('hex');writeFileSync(secretFile,otp+'\n',{mode:0o600});}
  }
  if(env.REQUIRE_MAIL==='1'&&!directMail&&!smtpMail&&!relayMail)throw Error('Сначала настройте почту');
  const proxy=env.TRUST_CADDY==='1'||tunnel;
  const tls=env.TLS_CERT&&env.TLS_KEY?{cert:readFileSync(env.TLS_CERT),key:readFileSync(env.TLS_KEY),minVersion:'TLSv1.2'}:undefined;
  if(tls){
    const x=new X509Certificate(tls.cert);
    if(!x.checkHost(new URL(origin).hostname)||Date.parse(x.validTo)<=Date.now()||Date.parse(x.validFrom)>Date.now())throw Error('Сертификат не соответствует домену или дате');
  }
  if(host!=='127.0.0.1'&&!tls&&!proxy)throw Error('Включите TLS или настройте защищённый прокси');
  if(proxy&&!tunnel&&host!=='127.0.0.1'&&!/^[a-f0-9]{64}$/.test(env.PROXY_KEY||''))throw Error('Для внешнего прокси нужен PROXY_KEY');
  return {port,host,origin,folder,tls,proxy,tunnel,proxyKey:env.PROXY_KEY||'',google:env.GOOGLE_CLIENT_ID||'',bootstrapModerator:env.BOOTSTRAP_MODERATOR==='1',
    mail:{FEP_MAIL_FROM:env.FEP_MAIL_FROM,FEP_OTP_SECRET:otp,FEP_GMAIL_URL:env.FEP_GMAIL_URL,BREVO_API_KEY:env.BREVO_API_KEY,
      SMTP_HOST:env.SMTP_HOST||'',SMTP_PORT:env.SMTP_PORT||'465',SMTP_SECURE:env.SMTP_SECURE||'1',SMTP_USER:env.SMTP_USER||'',SMTP_PASS:env.SMTP_PASS||'',
      MAIL_RELAY_ORIGIN:env.MAIL_RELAY_ORIGIN||'',MAIL_RELAY_ENABLED:env.MAIL_RELAY_ENABLED==='1'},
    limits:{extended:env.EXTENDED_AUDIO==='1',maxBytes:int('FILE_MIB',15,1,150)*mib,userBytes:int('USER_MIB',100)*mib,totalBytes:int('CAPACITY_MIB',4096)*mib,
      freeBytes:int('FREE_MIB',1024)*mib,maxTracks:int('TRACKS',40,1,150),parallel:int('CONVERSIONS',1,1,8),verifyForUploads:env.REQUIRE_MAIL==='1'}};
}
export function application(config=settings()){
  if(config.limits.extended){
  for(const tool of ['ffmpeg','ffprobe'])execFileSync('prlimit',['--nofile=64','--',tool,'-version'],{stdio:'ignore'});
  if(!execFileSync('ffmpeg',['-hide_banner','-encoders'],{encoding:'utf8'}).includes('libmp3lame'))throw Error('Требуется libmp3lame');
  }
  const db=storage(config.folder,{recover:true});
  if(config.bootstrapModerator)ensureBootstrapModerator(db);
  const media=db.media=mediaStore(db,config.limits);
  const rates=new Map();
  function limit(ip){
    const n=Date.now();
    let row=rates.get(ip);
    if(!row||row.until<=n){
      if(rates.size>2500)throw bad('wait',429);
      rates.set(ip,row={count:0,until:n+60000});
    }
    if(++row.count>300)throw bad('wait',429);
  }
  const timer=setInterval(()=>{
    try{
      const now=Date.now();
      for(const [ip,r] of rates)if(r.until<=now)rates.delete(ip);
      for(const table of ['library_limits','library_keys','google_once'])db.sql.prepare('DELETE FROM '+table+' WHERE expires_ms<=?').run(now);
      db.sql.prepare('DELETE FROM music_rooms WHERE stamp<?').run(now-120000);
      db.sql.prepare('DELETE FROM actions WHERE stamp<?').run(now-90*86400000);
      media.prune();db.reap();
      cleanupMail(db,config.mail).catch(()=>console.error('Не удалось очистить почтовые запросы'));
    }catch{console.error('Не удалось выполнить обслуживание хранилища')}
  },60000).unref();
  let catalogs=0,authPending=0;
  const allowOrigin=value=>value===appOrigin||value===originGit||value===config.origin;
  async function send(res,r){
    for(const [k,v] of r.headers)if(k!=='access-control-allow-origin')res.setHeader(k,v);
    res.statusCode=r.status;res.end(Buffer.from(await r.arrayBuffer()));
  }
  async function handle(req,res){
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Frame-Options','DENY');
    res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
    res.setHeader('Cache-Control','no-store');
    if(config.proxy&&req.url!=='/api/health'&&(req.headers['x-forwarded-proto']!=='https'||(config.proxyKey&&req.headers['x-fep-proxy']!==config.proxyKey)))throw bad('proxy',403);
    if(!req.url.startsWith('/')||req.url.startsWith('//')||req.url.includes('\\')||req.url.length>4096)throw bad('request');
    const url=new URL(req.url,config.origin),path=url.pathname,method=req.method;
    const origin=req.headers.origin;
    if(path.startsWith('/api/')){
      let ip=config.proxy?req.headers['x-fep-client']:req.socket.remoteAddress;
      if(config.tunnel&&!ip)ip=String(req.headers['x-forwarded-for']||'').split(',')[0].trim();
      if(config.tunnel&&!ip)ip=req.socket.remoteAddress;
      if(!isIP(ip))throw bad('proxy',503);
      limit(ip);
      res.setHeader('Vary','Origin');
      if(origin){
        if(!allowOrigin(origin))throw bad('origin',403);
        res.setHeader('Access-Control-Allow-Origin',origin);
      }
      if(method==='OPTIONS'){
        res.writeHead(204,{'Access-Control-Allow-Methods':'GET, HEAD, PUT, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type, Authorization, Range','Access-Control-Max-Age':'600'});
        return res.end();
      }
      if(path==='/api/health'&&method==='GET')return send(res,reply({service:'fep-music',uploads:1,version:'0.7.0'}));
      if(path==='/api/library'&&method==='POST'){
        if(authPending>=8)throw bad('wait',429);
        const headers=new Headers({'CF-Connecting-IP':ip});
        for(const k of ['content-type','content-length','origin','cookie'])if(req.headers[k])headers.set(k,req.headers[k]);
        const request=new Request(url,{headers,method,body:req,duplex:'half'});
        authPending++;try{return await send(res,await library(request,db,config.google,config.mail,config.bootstrapModerator))}finally{authPending--}
      }
      if(path==='/api/audio'&&method==='PUT')return send(res,await media.receive(req,res));
      const play=path.match(/^\/api\/stream\/([0-9a-f]{64})$/);
      if(play&&['GET','HEAD'].includes(method))return media.stream(req,res,play[1]);
      if(method==='GET'&&apis.has(path)){
        if(path==='/api/search'&&url.searchParams.get('src')==='upload'){
          const start=Math.min(100000,Math.max(0,parseInt(url.searchParams.get('offset'))||0));
          return send(res,media.catalog(url.searchParams.get('q'),start));
        }
        if(catalogs>=5)throw bad('wait',429);
        catalogs++;try{return await send(res,await apis.get(path)(new Request(url)))}finally{catalogs--}
      }
      throw bad('missing',404);
    }
    const asset=assets.get(path);
    if(!asset||!['GET','HEAD'].includes(method))throw bad('missing',404);
    res.writeHead(200,{'Content-Type':mime[extname(asset)],'Content-Length':statSync(asset).size,
      'Cache-Control':/\.(?:png|ttf|webp|svg)$/.test(asset)?'public,max-age=86400':'no-cache'});
    if(method==='HEAD')return res.end();
    return pipeline(createReadStream(asset),res);
  }
  const opts={requestTimeout:240000,headersTimeout:12000,maxHeaderSize:8192};
  const server=config.tls?https.createServer({...opts,...config.tls}):http.createServer(opts);
  server.on('request',(req,res)=>{
    handle(req,res).catch(e=>{
      if(res.destroyed||res.headersSent){if(!res.destroyed)res.destroy();return}
      const known=Number.isInteger(e?.status)&&e.status>=400&&e.status<=599&&/^[a-z-]+$/.test(e.code);
      if(!known)console.error('Ошибка запроса',e?.code==='ENOSPC'?'ENOSPC':e?.name||'error');
      if(!req.complete)res.setHeader('Connection','close');
      send(res,reply({error:known?e.code:e?.code==='ENOSPC'?'space':'service'},known?e.status:503)).catch(()=>res.destroy());
    });
  });
  server.maxConnections=60;
  server.on('close',()=>{clearInterval(timer);db.sql.close()});
  return {server,db};
}
