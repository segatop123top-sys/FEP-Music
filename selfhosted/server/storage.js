import sqlite3 from 'node-sqlite3-wasm';
import {mkdirSync,readFileSync,readdirSync,unlinkSync,existsSync,chmodSync,statSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const migrations=fileURLToPath(new URL('./db/',import.meta.url));
const {Database}=sqlite3;

// The Play2Go Node 21 image has no node:sqlite. node-sqlite3-wasm keeps the
// database in a real file and exposes the small synchronous API used below.
function adaptDatabase(database){
  function call(statement,method,args){
    return args.length?statement[method](args):statement[method]();
  }
  const prepare=query=>({
    get:(...args)=>{
      const statement=database.prepare(query);
      try{return call(statement,'get',args);}finally{statement.finalize();}
    },
    all:(...args)=>{
      const statement=database.prepare(query);
      try{return call(statement,'all',args);}finally{statement.finalize();}
    },
    run:(...args)=>{
      const statement=database.prepare(query);
      try{return call(statement,'run',args);}finally{statement.finalize();}
    },
    iterate:(...args)=>{
      const statement=database.prepare(query);
      let iterator;
      try{iterator=args.length?statement.iterate(args):statement.iterate();}
      catch(error){statement.finalize();throw error;}
      return (function*(){
        try{for(const row of iterator)yield row;}
        finally{statement.finalize();}
      })();
    }
  });
  return {
    prepare,
    exec:sql=>database.exec(sql),
    close:()=>database.close()
  };
}

export function transaction(sql,fn){
  sql.exec('BEGIN IMMEDIATE');
  try{const r=fn();sql.exec('COMMIT');return r}
  catch(e){sql.exec('ROLLBACK');throw e}
}
export function storage(folder,{recover=false}={}){
  const root=resolve(folder),media=join(root,'audio'),temp=join(root,'work');
  for(const path of [root,media,temp])mkdirSync(path,{recursive:true,mode:0o700});
  const filename=join(root,'fep.sqlite');
  const recordings=recover?readdirSync(media).filter(f=>/^[a-f0-9]{32}\.mp3$/.test(f)):[];
  if(recordings.length&&(!existsSync(filename)||!statSync(filename).size)){
    throw Error('В audio есть треки, но база fep.sqlite отсутствует или пуста. Восстановите согласованную копию папки data.');
  }
  const sql=adaptDatabase(new Database(filename));
  chmodSync(filename,0o600);
  sql.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA cache_size=-1536; PRAGMA temp_store=FILE; PRAGMA wal_autocheckpoint=256; CREATE TABLE IF NOT EXISTS migrations(name TEXT PRIMARY KEY);');
  for(const name of readdirSync(migrations).filter(n=>n.endsWith('.sql')).sort()){
    if(sql.prepare('SELECT 1 FROM migrations WHERE name=?').get(name))continue;
    transaction(sql,()=>{
      sql.exec(readFileSync(join(migrations,name),'utf8'));
      sql.prepare('INSERT INTO migrations VALUES (?)').run(name);
    });
  }
  function file(id){
    if(!/^[a-f0-9]{32}$/.test(id))throw Error('media id');
    return join(media,id+'.mp3');
  }
  function reap(){
    for(const {id} of sql.prepare('SELECT id FROM retired LIMIT 1000').all()){
      try{unlinkSync(file(id))}catch(e){if(e.code!=='ENOENT')continue}
      sql.prepare('DELETE FROM retired WHERE id=?').run(id);
    }
  }
  // One app process per volume. The CLI must never clean a running transfer.
  if(recover){
    try{
      const lookup=sql.prepare('SELECT 1 FROM media WHERE id=? UNION ALL SELECT 1 FROM retired WHERE id=? LIMIT 1');
      let untracked=0,matched=0;
      for(const f of recordings){
        const id=f.slice(0,32);
        if(lookup.get(id,id))matched++;else untracked++;
      }
      if(untracked&&!matched)throw Error('Музыка и база данных не совпадают. Проверьте копию папки data. Треки сохранены.');
      // A crash between rename() and commit can leave a complete track without a row.
      if(untracked)console.warn('Сохранены треки вне базы ('+untracked+'). Проверьте резервную копию перед очисткой audio.');
      for(const {id} of sql.prepare('SELECT id FROM media').iterate()){
        if(!existsSync(file(id)))throw Error('Не найден файл музыкальной базы. Проверьте том audio и резервную копию.');
      }
      for(const f of readdirSync(temp))if(/^[a-f0-9]{32}\.(source|part)$/.test(f))unlinkSync(join(temp,f));
      reap();
    }catch(e){sql.close();throw e}
  }
  // Preserve the queries and atomic batch semantics of the original account service.
  function prepare(query,args=[]){
    const compiled=sql.prepare(query);
    return {
      bind:(...values)=>prepare(query,values),
      first:()=>compiled.get(...args)??null,
      run:()=>compiled.run(...args),
      all:()=>({results:compiled.all(...args)})
    }
  }
  return {sql,root,temp,file,reap,prepare,batch:stmts=>transaction(sql,()=>stmts.map(stmt=>stmt.all()))};
}
