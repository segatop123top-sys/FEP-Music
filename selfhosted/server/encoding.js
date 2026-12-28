import {spawn} from 'node:child_process';
import {openSync,closeSync,readSync,createReadStream,statSync} from 'node:fs';
import {createHash} from 'node:crypto';

export const mib=1024**2;
export const maxSeconds=900;
export const bad=(code,status=400)=>Object.assign(Error(code),{status,code});
const maxOutput=(maxSeconds+2)*24000;
const limits=['--as=1073741824','--cpu=80','--fsize='+maxOutput,'--nofile=64','--'];
const run=(tool,args,signal)=>new Promise((resolve,reject)=>{
  const child=spawn('prlimit',[...limits,tool,...args],{
    stdio:['ignore','pipe','ignore'],env:{PATH:process.env.PATH,LANG:'C',OPENBLAS_NUM_THREADS:'1'},
    signal,timeout:90000,killSignal:'SIGKILL'
  });
  let out='';
  child.stdout.on('data',v=>{out+=v;if(out.length>64000)child.kill('SIGKILL')});
  child.once('error',e=>reject(bad(e.code==='ENOENT'?'encoder':'format',e.code==='ENOENT'?503:422)));
  child.once('close',code=>code===0?resolve(out):reject(bad('format',422)));
});
function type(file){
  const fd=openSync(file,'r'),h=Buffer.alloc(32);
  try{readSync(fd,h)}finally{closeSync(fd)}
  const magic=h.toString('latin1');
  if(magic.startsWith('ID3')||h[0]===255&&(h[1]&224)===224)return 'mp3';
  if(magic.startsWith('fLaC'))return 'flac';
  if(magic.startsWith('OggS'))return 'ogg';
  if(magic.startsWith('RIFF')&&magic.slice(8,12)==='WAVE')return 'wav';
  if(magic.slice(4,8)==='ftyp')return 'mov';
  throw bad('format',422);
}
export async function encode(input,output,signal){
  // Select a concrete demuxer. No URLs, external references, playlists or shell input.
  const fmt=type(input);
  const source=['-v','error','-max_alloc','67108864','-protocol_whitelist','file',
    '-probesize','5000000','-analyzeduration','5000000','-f',fmt,
    ...(fmt==='mov'?['-enable_drefs','0','-use_absolute_path','0']:[]),'-i',input];
  const info=JSON.parse(await run('ffprobe',[...source,'-show_entries',
    'stream=codec_name,codec_type,channels,duration:stream_disposition=attached_pic','-of','json'],signal));
  const audio=info.streams?.filter(s=>s.codec_type==='audio')||[];
  if(audio.length!==1||!audio[0].channels||audio[0].channels>8||
     info.streams.some(s=>s.codec_type!=='audio'&&!(s.codec_type==='video'&&s.disposition?.attached_pic))||
     !/^(?:mp3|aac|alac|flac|vorbis|opus|pcm_[a-z0-9]+)$/.test(audio[0].codec_name))throw bad('format',422);
  if(+audio[0].duration>maxSeconds+.25)throw bad('length',422);
  await run('ffmpeg',['-nostdin','-xerror','-threads','1','-filter_threads','1',...source,
    '-map','0:a:0','-map_metadata','-1','-map_chapters','-1','-vn','-sn','-dn',
    '-t',String(maxSeconds+1),'-ac','2','-ar','44100','-c:a','libmp3lame','-b:a','192k',
    '-threads','1','-id3v2_version','0','-write_xing','0','-f','mp3','-n',output],signal);
  const size=statSync(output).size;
  // 192,000 bits/s constant rate, allowing for MP3 frame padding.
  if(size<2*24000||size>(maxSeconds+.15)*24000)throw bad('length',422);
  const digest=createHash('sha256');
  for await(const buf of createReadStream(output))digest.update(buf);
  return {size,duration:Math.round(size/24000),fingerprint:digest.digest('hex')};
}
