import {createHash} from 'node:crypto';
import {createInterface} from 'node:readline';
import {transaction} from './storage.js';
import {statfsSync} from 'node:fs';

const profileCode=owner=>createHash('sha256').update('player-settings:'+owner).digest('hex').slice(0,24);
export function moderators(db,text,bootstrap=false){
  const wanted=new Set(text.split(/[,;\s]+/).filter(Boolean));
  if([...wanted].some(x=>!/^[a-f0-9]{24}$/.test(x)))throw Error('MODERATOR_IDS должен содержать ID из «О программе»');
  const users=[];
  if(wanted.size)for(const {id} of db.sql.prepare('SELECT id FROM profiles').iterate())if(wanted.has(profileCode(id)))users.push(id);
  if(wanted.size||!bootstrap){
    transaction(db.sql,()=>{
      db.sql.exec('UPDATE roles SET moderator=0 WHERE moderator=1');
      for(const id of users)db.sql.prepare('INSERT INTO roles(owner,moderator) VALUES(?,1) ON CONFLICT(owner) DO UPDATE SET moderator=1').run(id);
    });
  }
  return db.sql.prepare('SELECT count(*) n FROM roles WHERE moderator=1').get().n;
}
export function attachConsole(db,server){
  const input=createInterface({input:process.stdin,terminal:false});
  input.on('line',line=>{
    const command=line.trim().toLowerCase();
    try{
      if(command==='stop'){input.close();server.close();return}
      if(command==='status'){
        const {n,bytes,pending}=db.sql.prepare("SELECT count(*) n,coalesce(sum(size),0) bytes,count(*) FILTER(WHERE state='pending') pending FROM media").get();
        const disk=statfsSync(db.root);
        console.log('FEP Music · RAM '+Math.round(process.memoryUsage.rss()/1048576)+' МБ · треков '+n+' · на проверке '+pending+' · аудио '+Math.ceil(bytes/1048576)+' МБ · свободно на ФС '+Math.floor(disk.bavail*disk.bsize/1048576)+' МБ');
      }else if(command==='check')console.log('SQLite',db.sql.prepare('PRAGMA quick_check').get().quick_check);
      else if(command==='help')console.log('status — память и музыка, check — проверка базы, stop — остановка.');
    }catch{console.error('Не удалось выполнить команду консоли')}
  });
  server.on('close',()=>input.close());
}
