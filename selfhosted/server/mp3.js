// Memory-bounded MPEG Layer III frame validation for Play2Go CODING.
// Reads 64 KiB at a time and stores only frames. Never forks a media decoder.
import {open} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {bad} from './encoding.js';
const rates=[44100,48000,32000],fast=[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320],slow=[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160];
const invalid=()=>{throw bad('format',422)};
async function read(fd,buf,pos,n=buf.length){
  let bytes=0;
  while(bytes<n){
    const r=await fd.read(buf,bytes,n-bytes,pos+bytes);
    if(!r.bytesRead)invalid();
    bytes+=r.bytesRead;
  }
}
export async function mp3(source,out,signal){
  const input=await open(source,'r');
  let dest;
  try{
    const h=Buffer.alloc(10);
    let end=(await input.stat()).size,start=0;
    await read(input,h,0);
    if(h.toString('latin1',0,3)==='ID3'){
      if(h[3]<2||h[3]>4||h.subarray(6).some(b=>b>=128))invalid();
      start=10+h.subarray(6).reduce((a,c)=>a*128+c,0)+(h[3]===4&&(h[5]&16)?10:0);
      if(start>4194314||start+64>end)invalid();
    }
    await read(input,h,end-128,3);
    if(h.toString('latin1',0,3)==='TAG')end-=128;
    const hash=createHash('sha256'),buf=Buffer.allocUnsafe(65536);
    dest=await open(out,'wx',0o600);
    let pos=start,samples=0,sampleRate=0,frames=0;
    while(pos<end){
      signal.throwIfAborted();
      const n=Math.min(buf.length,end-pos);
      await read(input,buf,pos,n);
      let i=0;
      while(i+4<=n){
        const b=buf[i+1],c=buf[i+2],version=(b>>3)&3;
        if(buf[i]!==255||(b&224)!==224||version===1||(b&6)!==2||(buf[i+3]&3)===2)invalid();
        const hz=rates[(c>>2)&3]/(version===3?1:version===2?2:4);
        const kb=(version===3?fast:slow)[c>>4];
        if(!kb||!hz||(sampleRate&&sampleRate!==hz))invalid();
        sampleRate=hz;
        const length=Math.floor((version===3?144000:72000)*kb/hz)+((c>>1)&1);
        if(i+length>n)break;
        i+=length;frames++;samples+=version===3?1152:576;
        if(samples/hz>900.25)throw bad('length',422);
      }
      if(!i)invalid();
      hash.update(buf.subarray(0,i));
      let sent=0;
      while(sent<i){
        const {bytesWritten}=await dest.write(buf,sent,i-sent);
        if(!bytesWritten)throw bad('space',507);
        sent+=bytesWritten;
      }
      pos+=i;
    }
    const duration=Math.round(samples/sampleRate);
    if(!frames||samples/sampleRate<2)throw bad('length',422);
    return {duration,size:end-start,fingerprint:hash.digest('hex')};
  }finally{await input.close();if(dest)await dest.close()}
}
