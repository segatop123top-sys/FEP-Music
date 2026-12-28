import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,rmSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {storage} from '../server/storage.js';

test('Восстановление не затирает музыку с отсутствующей, пустой или другой базой', t=>{
  const dir=mkdtempSync(join(tmpdir(),'fep-recovery-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  mkdirSync(join(dir,'audio'));
  const track=join(dir,'audio','a'.repeat(32)+'.mp3');
  const db=join(dir,'fep.sqlite');
  writeFileSync(track,'recording');
  const open=()=>storage(dir,{recover:true});
  assert.throws(open,/fep.sqlite/);
  assert.equal(existsSync(db),false);
  writeFileSync(db,'');
  assert.throws(open,/fep.sqlite/);
  storage(dir).sql.close();
  assert.throws(open,/не совпадают/);
  assert.equal(readFileSync(track,'utf8'),'recording');
});
