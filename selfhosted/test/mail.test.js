import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {pbkdf2Sync,createHash,randomBytes} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {application,settings} from '../server/server.js';

const proofFor=(login,password)=>{
  const name=createHash('sha256').update('FEP Music/v2/'+login.normalize('NFKC').toLowerCase()).digest('hex');
  const proof=pbkdf2Sync(password,'FEP Music/key/v2/'+name,600000,32,'sha256').toString('hex');
  return {name,proof};
};
const randomLogin=()=> 'user-'+randomBytes(6).toString('hex');

async function sandbox(t,extra={}){
  const folder=mkdtempSync(join(tmpdir(),'fep-mail-'));
  const config=settings({
    PUBLIC_ORIGIN:'https://test.example',DATA_DIR:folder,
    BREVO_API_KEY:'test-key',FEP_MAIL_FROM:'no-reply@example.com',
    FEP_OTP_SECRET:'test-secret-'+'x'.repeat(60),REQUIRE_MAIL:'1',...extra
  });
  const app=application(config);
  await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+app.server.address().port;
  const sent=[];
  const realFetch=globalThis.fetch;
  globalThis.fetch=async (url,options)=>{
    if(String(url)==='https://api.brevo.com/v3/smtp/email'){
      const body=JSON.parse(options.body);
      sent.push(body);
      return new Response(JSON.stringify({messageId:'test-'+(sent.length)}),{status:201,headers:{'content-type':'application/json'}});
    }
    return await realFetch(url,options);
  };
  t.after(async()=>{
    globalThis.fetch=realFetch;
    await new Promise(resolve=>{app.server.close(resolve);app.server.closeAllConnections()});
    rmSync(folder,{recursive:true,force:true});
  });
  const go=(url,options)=>realFetch(base+url,options);
  const api=async(body,status=200)=>{
    const r=await go('/api/library',{method:'POST',headers:{origin:config.origin,'content-type':'text/plain;charset=UTF-8'},body:JSON.stringify(body)});
    const data=await r.json();
    assert.equal(r.status,status,body.op+' '+(data.error||''));
    return data;
  };
  const code=()=>{
    const last=sent[sent.length-1];
    const match=String(last?.htmlContent||'').match(/>(\d{3})\s+(\d{3})</);
    assert.ok(match,'в письме должен быть шестизначный код');
    return match[1]+match[2];
  };
  return {app,api,go,config,sent,code,folder};
}

test('Регистрация по email: код, подтверждение, вход, привязка и смена почты',async t=>{
  const {api,code,sent}=await sandbox(t);
  const email='new-'+randomBytes(4).toString('hex')+'@example.com';
  const pass='correct horse battery staple';
  const {name,proof}=proofFor(email,pass);
  const pending=await api({op:'registerEmail',name,proof,email});
  assert.equal(pending.pending,true);
  assert.ok(pending.ticket);
  assert.equal(pending.masked,email[0]+'•••@'+email.split('@')[1]);
  assert.equal(sent.at(-1).to[0].email,email);
  await api({op:'login',name,proof},403);
  const session=await api({op:'registerEmailVerify',ticket:pending.ticket,code:code()});
  assert.equal(session.created,true);
  assert.match(session.key,/^[a-f0-9]{64}$/);
  assert.equal((await api({op:'contact',key:session.key})).masked,pending.masked);
  assert.equal((await api({op:'login',name,proof})).key.length,64);
  await api({op:'logout',key:session.key});
});

test('Обычный аккаунт: привязка, повторная отправка и смена почты',async t=>{
  const {api,code,sent}=await sandbox(t);
  const login=randomLogin(),password=randomBytes(12).toString('hex');
  const {name,proof}=proofFor(login,password);
  const session=await api({op:'register',name,proof});
  const first='first-'+randomBytes(4).toString('hex')+'@example.com';
  const second='second-'+randomBytes(4).toString('hex')+'@example.com';
  assert.equal((await api({op:'contact',key:session.key})).masked,'');
  const r1=await api({op:'sendCode',key:session.key,email:first});
  assert.equal(r1.sent,true);
  assert.equal(sent.at(-1).to[0].email,first);
  await api({op:'verifyCode',key:session.key,code:'000000'},400);
  const verified=await api({op:'verifyCode',key:session.key,code:code()});
  assert.equal(verified.verified,true);
  assert.equal((await api({op:'contact',key:session.key})).masked,first[0]+'•••@'+first.split('@')[1]);
  await api({op:'sendCode',key:session.key,email:first},409);
  const r2=await api({op:'sendCode',key:session.key,email:second,change:true});
  assert.equal(r2.sent,true);
  assert.equal((await api({op:'verifyCode',key:session.key,code:code()})).masked,second[0]+'•••@'+second.split('@')[1]);
  await api({op:'logout',key:session.key});
});

test('Сброс пароля по привязанной почте и вход с новым паролем',async t=>{
  const {api,code}=await sandbox(t);
  const email='reset-'+randomBytes(4).toString('hex')+'@example.com';
  const pass='first long password',next='second long password';
  const {name,proof}=proofFor(email,pass);
  const pending=await api({op:'registerEmail',name,proof,email});
  await api({op:'registerEmailVerify',ticket:pending.ticket,code:code()});
  const request=await api({op:'resetRequest',email});
  assert.equal(request.sent,true);
  assert.ok(request.ticket);
  await api({op:'login',name,proof});
  const nextProof=proofFor(email,next);
  const result=await api({op:'resetConfirm',ticket:request.ticket,code:code(),name:nextProof.name,proof:nextProof.proof});
  assert.equal(result.reset,true);
  assert.match(result.key,/^[a-f0-9]{64}$/);
  await api({op:'login',name,proof},401);
  assert.equal((await api({op:'login',name:nextProof.name,proof:nextProof.proof})).key.length,64);
  await api({op:'login',name,proof},401);
});

test('Повторная почта не привязывается к другому аккаунту',async t=>{
  const {api,code}=await sandbox(t);
  const email='unique-'+randomBytes(4).toString('hex')+'@example.com';
  const pass=randomBytes(12).toString('hex');
  const loginA=randomLogin(),pA=proofFor(loginA,pass);
  const a=await api({op:'register',name:pA.name,proof:pA.proof});
  const r=await api({op:'sendCode',key:a.key,email});
  assert.equal(r.sent,true);
  await api({op:'verifyCode',key:a.key,code:code()});
  const loginB=randomLogin(),pB=proofFor(loginB,pass);
  const b=await api({op:'register',name:pB.name,proof:pB.proof});
  await api({op:'sendCode',key:b.key,email:email},409);
  const pEmail=proofFor(email,pass);
  await api({op:'registerEmail',name:pEmail.name,proof:pEmail.proof,email:email},409);
});

test('Первый аккаунт получает модерацию, второй — нет',async t=>{
  const {api}=await sandbox(t,{BOOTSTRAP_MODERATOR:'1'});
  const pass=randomBytes(12).toString('hex');
  const a=proofFor(randomLogin(),pass),b=proofFor(randomLogin(),pass);
  const first=await api({op:'register',name:a.name,proof:a.proof});
  const second=await api({op:'register',name:b.name,proof:b.proof});
  assert.equal((await api({op:'media',action:'review',key:first.key})).tracks.length,0);
  await api({op:'media',action:'review',key:second.key},403);
});
