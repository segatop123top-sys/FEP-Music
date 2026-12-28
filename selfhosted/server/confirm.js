import {createHash,pbkdf2Sync,randomBytes} from 'node:crypto';
import {reply} from './catalog.js';

export function mailHtml(digits, purpose = 'bind') {
    const code = /^\d{6}$/.test(digits) ? digits.slice(0, 3) + ' ' + digits.slice(3) : '••• •••';
    const action = purpose === 'signup' ? 'завершить регистрацию' : purpose === 'reset' ? 'сбросить пароль' : 'привязать адрес к аккаунту';
    const title = purpose === 'reset' ? 'Сброс пароля' : 'Подтверди почту';
    return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} · FEP Music</title></head>
<body style="margin:0;background:#111119;font-family:Arial,sans-serif;color:#f8f6fb">
<div style="display:none;max-height:0;overflow:hidden">Код подтверждения действует 10 минут. Никому его не сообщай.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:36px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:500px;background:#22212c;border-radius:26px;overflow:hidden;color:#f5f3f8">
<tr><td style="background:#352636;background-image:linear-gradient(120deg,#563126,#382533,#28233d);padding:30px 28px">
<div style="font-size:23px;font-weight:bold;letter-spacing:-.8px"><span style="color:#ffac73;margin-right:8px">ı▮▏▮ı</span> FEP Music</div>
<p style="color:#ffc49c;font-size:12px;letter-spacing:2px;margin:32px 0 0">ТВОЯ МЕДИАТЕКА</p>
<h1 style="font-size:28px;letter-spacing:-1px;margin:9px 0 0">${title}</h1></td></tr>
<tr><td style="padding:24px 28px;color:#dedbe5;font-size:15px;line-height:1.55">
Введи этот код в FEP Music, чтобы ${action}.
<div style="border:1px solid #774c3e;border-radius:17px;background:#17161f;margin:20px 0 8px;padding:15px 4px;color:#ffac73;font-size:32px;font-weight:bold;letter-spacing:5px;text-align:center;white-space:nowrap">${code}</div>
<div style="text-align:center;color:#c7c1ce;font-size:13px">Код действует 10 минут</div>
<p style="margin:24px 0 0;border-top:1px solid #413d4d;padding-top:20px;color:#c5c0ce;font-size:13px">Никому не сообщай код. Если ты не отправлял запрос, просто проигнорируй письмо. ${purpose === 'reset' ? 'Пароль не изменится.' : 'Адрес не будет привязан.'}</p>
</td></tr></table><p style="font-size:12px;color:#aaa1b7">FEP Music &nbsp;·&nbsp; FEP mods</p></td></tr></table></body></html>`;
}
export const validEmail = (s) => typeof s === 'string' && s.length <= 254 && /^[^\s@<>(),;:]+@(?:[a-z0-9-]+\.)+[a-z]{2,63}$/i.test(s);
export const maskEmail = (email) => email[0] + '•••@' + email.split('@')[1];
function gmailURL(s) {
    return !!s && /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,220}\/exec$/.test(s);
}
function relayOrigin(c) {
    const raw = String(c?.MAIL_RELAY_ORIGIN || '');
    try {
        const u = new URL(raw);
        if (u.protocol === 'https:' && u.origin === raw && !u.username && !u.password) return u.origin;
    } catch { }
    return '';
}
export function mailProvider(c) {
    if (!c) return '';
    const secret = typeof c.FEP_OTP_SECRET === 'string' && c.FEP_OTP_SECRET.length >= 32;
    const from = validEmail(c.FEP_MAIL_FROM || '');
    if (secret && from && gmailURL(c.FEP_GMAIL_URL)) return 'gmail';
    if (secret && from && c.BREVO_API_KEY) return 'brevo';
    if (secret && from && c.SMTP_HOST && c.SMTP_USER && c.SMTP_PASS) return 'smtp';
    if (secret && (c.MAIL_RELAY_ENABLED === true || String(c.MAIL_RELAY_ENABLED) === '1') && relayOrigin(c)) return 'relay';
    return '';
}
export function mailReady(c) { return !!mailProvider(c); }
const enc = new TextEncoder();
async function mac(secret, txt) {
    const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const r = await crypto.subtle.sign('HMAC', k, enc.encode(txt));
    return Array.from(new Uint8Array(r), n => n.toString(16).padStart(2, '0')).join('');
}
export async function emailHash(c, email) {
    return await mac(c.FEP_OTP_SECRET, 'address:' + email);
}
function makeCode() {
    let n = 0;
    do { n = crypto.getRandomValues(new Uint32Array(1))[0]; } while (n >= 4294000000);
    return String(n % 1000000).padStart(6, '0');
}
function equal(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
    let d = 0;
    for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return d === 0;
}
// Apps Script asks the originating server to validate a single delivery before MailApp can send.
export async function authorizeDelivery(db, b, c) {
    const denied = () => reply({ ok: false }, 403);
    const { email, code, until, nonce, signature } = b;
    if (!gmailURL(c.FEP_GMAIL_URL) || !mailReady(c) || !validEmail(email) || typeof code !== 'string' || !/^\d{6}$/.test(code) || !Number.isSafeInteger(until) || until < Date.now() || until > Date.now() + 90000 || typeof nonce !== 'string' || !/^[a-f0-9-]{36}$/.test(nonce) || typeof signature !== 'string' || !/^[a-f0-9]{64}$/.test(signature))
        return denied();
    const expected = await mac(c.FEP_OTP_SECRET, JSON.stringify(['gmail-v1', nonce, email, code, until]));
    if (!equal(expected, signature)) return denied();
    const claimed = await db.prepare("INSERT OR IGNORE INTO library_limits(bucket,count,expires_ms) SELECT ?,1,? WHERE EXISTS(SELECT 1 FROM email_challenges WHERE challenge=? AND expires_ms>?) OR EXISTS(SELECT 1 FROM signup_challenges WHERE ticket=? AND expires_ms>?) RETURNING count").bind('sent:' + nonce, until + 600000, nonce, Date.now(), nonce, Date.now()).first();
    if (!claimed) return denied();
    return reply({ ok: true, sender: c.FEP_MAIL_FROM, to: email, html: mailHtml(code) });
}
async function gmailDelivery(c, email, code, nonce) {
    const until = Date.now() + 90000;
    const signature = await mac(c.FEP_OTP_SECRET, JSON.stringify(['gmail-v1', nonce, email, code, until]));
    const signal = AbortSignal.timeout(14500);
    let result = await fetch(c.FEP_GMAIL_URL, { method: 'POST', redirect: 'manual', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nonce, email, code, until, signature }) });
    if ([302, 303].includes(result.status)) {
        const redirected = new URL(result.headers.get('Location') || '');
        if (redirected.origin !== 'https://script.googleusercontent.com' || redirected.username || redirected.password) throw Error('delivery');
        result = await fetch(redirected.href, { redirect: 'error', signal });
    }
    if (!result.ok || (await result.json()).sent !== true) throw Error('delivery');
}
function subjectFor(purpose) {
    return purpose === 'reset' ? 'Сброс пароля FEP Music' : 'Код подтверждения FEP Music';
}
async function sendDirect(c, email, code, challenge, purpose) {
    const provider = mailProvider(c);
    if (provider === 'gmail') return await gmailDelivery(c, email, code, challenge);
    const action = purpose === 'signup' ? 'завершить регистрацию' : purpose === 'reset' ? 'сбросить пароль' : 'привязать адрес к аккаунту';
    if (provider === 'smtp') {
        const { default: nodemailer } = await import('nodemailer');
        const port = Number(c.SMTP_PORT) || 465;
        const secure = c.SMTP_SECURE === true || String(c.SMTP_SECURE).toLowerCase() === 'true' || String(c.SMTP_SECURE) === '1';
        const transport = nodemailer.createTransport({
            host: c.SMTP_HOST,
            port,
            secure,
            auth: { user: c.SMTP_USER, pass: c.SMTP_PASS },
            connectionTimeout: 12000,
            greetingTimeout: 10000,
            socketTimeout: 18000
        });
        try {
            await transport.sendMail({
                from: { name: 'FEP Music', address: c.FEP_MAIL_FROM },
                to: email,
                subject: subjectFor(purpose),
                html: mailHtml(code, purpose),
                text: 'Введи код ' + code + ' в FEP Music, чтобы ' + action + '. Код действует 10 минут. Никому не сообщай код.'
            });
        } finally {
            transport.close();
        }
        return;
    }
    if (provider !== 'brevo') throw Error('mail-off');
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST', redirect: 'error', headers: { 'api-key': c.BREVO_API_KEY, Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ sender: { name: 'FEP Music', email: c.FEP_MAIL_FROM }, to: [{ email }], subject: subjectFor(purpose), htmlContent: mailHtml(code, purpose), textContent: 'Введи код ' + code + ' в FEP Music, чтобы ' + action + '. Код действует 10 минут. Никому не сообщай код.' }),
        signal: AbortSignal.timeout(8500)
    });
    if (!res.ok) throw Error('delivery');
}
// A temporary bridge for installations that do not have their own Brevo/Gmail
// credentials yet. The old FEP Music cloud generates and validates the code; this
// server only asks it to deliver to the address and later checks that the code
// was accepted. The old cloud's own account is erased after every successful
// verification, and no old-cloud session is ever exposed to the browser.
async function relayFetch(origin, body) {
    const res = await fetch(origin + '/api/library', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(18000),
        headers: { Origin: origin, Accept: 'application/json', 'Content-Type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify(body)
    });
    let data;
    try { data = await res.json(); } catch { throw Error('mail-failed'); }
    if (!res.ok || data?.error) throw Error(data?.error === 'wait' ? 'wait' : 'mail-failed');
    return data;
}
async function relayErase(c, key) {
    if (!key) return;
    const origin = relayOrigin(c);
    if (!origin) return;
    try { await relayFetch(origin, { op: 'erase', key }); } catch { }
}
async function relayCreate(c) {
    const origin = relayOrigin(c);
    if (!origin) throw Error('mail-off');
    const login = 'fep-relay-' + randomBytes(10).toString('hex');
    const password = randomBytes(24).toString('hex');
    const name = createHash('sha256').update('FEP Music/v2/' + login).digest('hex');
    const proof = pbkdf2Sync(password, 'FEP Music/key/v2/' + name, 600000, 32, 'sha256').toString('hex');
    const data = await relayFetch(origin, { op: 'register', name, proof });
    if (typeof data.key !== 'string' || !/^[a-f0-9]{64}$/.test(data.key)) throw Error('mail-failed');
    return data.key;
}
async function relaySend(c, email) {
    const origin = relayOrigin(c);
    if (!origin) throw Error('mail-off');
    const key = await relayCreate(c);
    try {
        const data = await relayFetch(origin, { op: 'sendCode', key, email });
        if (data.sent !== true) throw Error('mail-failed');
        return key;
    } catch (error) {
        await relayErase(c, key);
        throw error;
    }
}
async function relayVerify(c, key, code, masked) {
    const origin = relayOrigin(c);
    if (!origin || typeof key !== 'string' || !key) return false;
    try {
        const data = await relayFetch(origin, { op: 'verifyCode', key, code });
        return data.verified === true && (!masked || data.masked === masked);
    } catch (error) {
        if (['bad-code', 'expired', 'already'].includes(error.message)) return false;
        throw error;
    }
}
function sendFailure(error) {
    const wait = error?.message === 'wait';
    return { error: wait ? 'wait' : 'mail-failed', status: wait ? 429 : 503 };
}
function rateLimited(gate) {
    return { error: 'wait', status: 429 };
}
async function eraseChallenge(db, c, table, keyName, key, relayKey) {
    if (relayKey) await relayErase(c, relayKey);
    await db.prepare('DELETE FROM ' + table + ' WHERE ' + keyName + '=?').bind(key).run();
}
export async function sendSignupCode(db, { owner, ticket, email, addressHash, masked }, c, gate, ip) {
    const provider = mailProvider(c);
    if (!provider) return { error: 'mail-off', status: 503 };
    const now = Date.now();
    const prev = await db.prepare('SELECT ticket,relay_key,expires_ms FROM signup_challenges WHERE owner=?').bind(owner).first();
    if (prev && prev.expires_ms > now + 540000) return rateLimited(gate);
    if (!await gate('signup-send:' + owner, 4, 60) || !await gate('signup-to:' + addressHash, 4, 60) || (ip && !await gate('mailip:' + ip, 15, 60)) || !await gate('mail-volume', provider === 'gmail' ? 90 : 130, 1440))
        return rateLimited(gate);
    if (prev) await eraseChallenge(db, c, 'signup_challenges', 'ticket', prev.ticket, prev.relay_key);
    let relayKey = '', digest = '', code = '';
    try {
        if (provider === 'relay') relayKey = await relaySend(c, email);
        else {
            code = makeCode();
            digest = await mac(c.FEP_OTP_SECRET, ['signup', owner, ticket, addressHash, code].join('/'));
            await sendDirect(c, email, code, ticket, 'signup');
        }
        await db.prepare('INSERT OR REPLACE INTO signup_challenges(ticket,owner,address_hash,masked,digest,expires_ms,attempts,relay_key,provider,created_ms) VALUES(?,?,?,?,?,?,0,?,?,?)').bind(ticket, owner, addressHash, masked, digest, now + 600000, relayKey, provider, now).run();
        return { sent: true, masked };
    } catch (error) {
        if (relayKey) await relayErase(c, relayKey);
        return sendFailure(error);
    }
}
export async function verifySignupCode(db, ticket, code, c) {
    if (typeof ticket !== 'string' || !/^[a-f0-9-]{36}$/.test(ticket) || typeof code !== 'string' || !/^\d{6}$/.test(code))
        return { error: 'bad-code', status: 400 };
    const now = Date.now();
    const row = await db.prepare('UPDATE signup_challenges SET attempts=attempts+1 WHERE ticket=? AND expires_ms>? AND attempts<5 RETURNING ticket,owner,address_hash,masked,digest,relay_key,provider').bind(ticket, now).first();
    if (!row) return { error: 'expired', status: 400 };
    let ok = false;
    try {
        if (row.provider === 'relay') ok = await relayVerify(c, row.relay_key, code, row.masked);
        else ok = equal(await mac(c.FEP_OTP_SECRET, ['signup', row.owner, row.ticket, row.address_hash, code].join('/')), row.digest);
    } catch (error) { return sendFailure(error); }
    if (!ok) return { error: 'bad-code', status: 400 };
    return { ok: true, row };
}
export async function finishSignup(db, row, c) {
    await db.prepare('DELETE FROM signup_challenges WHERE ticket=?').bind(row.ticket).run();
    if (row.relay_key) await relayErase(c, row.relay_key);
}
async function resetChallenge(db, owner, h, masked, c, gate, ip, ticket, email) {
    const now = Date.now(), provider = mailProvider(c);
    const prev = await db.prepare('SELECT challenge,relay_key,expires_ms FROM email_challenges WHERE owner=?').bind(owner).first();
    if (prev && prev.expires_ms > now + 540000) return rateLimited(gate);
    if (!await gate('reset-send:' + owner, 4, 60) || !await gate('reset-to:' + h, 4, 60) || (ip && !await gate('mailip:' + ip, 15, 60)) || !await gate('mail-volume', provider === 'gmail' ? 90 : 130, 1440))
        return rateLimited(gate);
    if (prev) await eraseChallenge(db, c, 'email_challenges', 'owner', owner, prev.relay_key);
    let relayKey = '', digest = '', code = '';
    try {
        if (provider === 'relay') relayKey = await relaySend(c, email);
        else {
            code = makeCode();
            digest = await mac(c.FEP_OTP_SECRET, ['reset', owner, ticket, h, code].join('/'));
            await sendDirect(c, email, code, ticket, 'reset');
        }
        await db.prepare('INSERT INTO email_challenges(owner,challenge,address_hash,masked,digest,expires_ms,attempts,purpose,relay_key,provider) VALUES(?,?,?,?,?,?,0,?,?,?)').bind(owner, ticket, h, masked, digest, now + 600000, 'reset', relayKey, provider).run();
        return { sent: true, ticket, masked };
    } catch (error) {
        if (relayKey) await relayErase(c, relayKey);
        return sendFailure(error);
    }
}
export async function requestReset(db, email, c, gate, ip) {
    if (!mailProvider(c)) return { error: 'mail-off', status: 503 };
    if (!validEmail(email) || email.split('@')[0].length > 64) return { error: 'mail-format', status: 400 };
    const h = await emailHash(c, email);
    const ticket = crypto.randomUUID();
    const found = await db.prepare('SELECT owner,masked FROM verified_mail WHERE address_hash=?').bind(h).first();
    if (!found) return { sent: true, ticket };
    const profile = await db.prepare('SELECT id,verifier FROM profiles WHERE id=? AND pending=0').bind(found.owner).first();
    if (!profile || !profile.verifier) return { sent: true, ticket };
    return await resetChallenge(db, found.owner, h, found.masked, c, gate, ip, ticket, email);
}
export async function verifyResetCode(db, ticket, code, c) {
    if (typeof ticket !== 'string' || !/^[a-f0-9-]{36}$/.test(ticket) || typeof code !== 'string' || !/^\d{6}$/.test(code))
        return { error: 'bad-code', status: 400 };
    const now = Date.now();
    const row = await db.prepare("UPDATE email_challenges SET attempts=attempts+1 WHERE challenge=? AND purpose='reset' AND expires_ms>? AND attempts<5 RETURNING owner,challenge,address_hash,masked,digest,relay_key,provider").bind(ticket, now).first();
    if (!row) return { error: 'expired', status: 400 };
    let ok = false;
    try {
        if (row.provider === 'relay') ok = await relayVerify(c, row.relay_key, code, row.masked);
        else ok = equal(await mac(c.FEP_OTP_SECRET, ['reset', row.owner, row.challenge, row.address_hash, code].join('/')), row.digest);
    } catch (error) { return sendFailure(error); }
    if (!ok) return { error: 'bad-code', status: 400 };
    await eraseChallenge(db, c, 'email_challenges', 'owner', row.owner, row.relay_key);
    return { ok: true, owner: row.owner, masked: row.masked };
}
export async function confirmMail(db, owner, b, env, gate, ip) {
    const fail = (reason, status = 400) => reply({ error: reason }, status);
    const contact = async () => await db.prepare('SELECT masked FROM verified_mail WHERE owner=?').bind(owner).first();
    if (b.op === 'contact')
        return reply({ ready: mailReady(env), masked: (await contact())?.masked || '' });
    const provider = mailProvider(env);
    if (!provider)
        return fail('mail-off', 503);
    const now = Date.now(), secret = env.FEP_OTP_SECRET;
    const existing = await contact();
    if (b.op === 'sendCode') {
        if (existing && b.change !== true)
            return fail('already', 409);
        const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
        if (!validEmail(email) || email.split('@')[0].length > 64)
            return fail('mail-format');
        const h = await emailHash(env, email);
        const used = await db.prepare('SELECT owner FROM verified_mail WHERE address_hash=?').bind(h).first();
        if (used && used.owner !== owner) return fail('mail-taken', 409);
        if (used && used.owner === owner && b.change !== true) return fail('already', 409);
        const prev = await db.prepare('SELECT challenge,relay_key,expires_ms FROM email_challenges WHERE owner=?').bind(owner).first();
        if ((prev && prev.expires_ms > now + 540000) || !await gate('send:' + owner, 4, 60) || !await gate('to:' + h, 4, 60) || (ip && !await gate('mailip:' + ip, 15, 60)) || !await gate('mail-volume', provider === 'gmail' ? 90 : 130, 1440))
            return fail('wait', 429);
        if (prev) await eraseChallenge(db, env, 'email_challenges', 'owner', owner, prev.relay_key);
        const challenge = crypto.randomUUID(), masked = maskEmail(email);
        let relayKey = '', digest = '', code = '';
        try {
            if (provider === 'relay') relayKey = await relaySend(env, email);
            else {
                code = makeCode();
                digest = await mac(secret, ['bind', owner, challenge, h, code].join('/'));
                await sendDirect(env, email, code, challenge, 'bind');
            }
            await db.prepare('INSERT INTO email_challenges(owner,challenge,address_hash,masked,digest,expires_ms,attempts,purpose,relay_key,provider) VALUES(?,?,?,?,?,?,0,?,?,?)').bind(owner, challenge, h, masked, digest, now + 600000, 'bind', relayKey, provider).run();
            return reply({ sent: true, masked });
        } catch (error) {
            if (relayKey) await relayErase(env, relayKey);
            return fail(error?.message === 'wait' ? 'wait' : 'mail-failed', error?.message === 'wait' ? 429 : 503);
        }
    }
    if (typeof b.code !== 'string' || !/^\d{6}$/.test(b.code))
        return fail('bad-code');
    const challenge = await db.prepare("UPDATE email_challenges SET attempts=attempts+1 WHERE owner=? AND purpose='bind' AND expires_ms>? AND attempts<5 RETURNING challenge,address_hash,masked,digest,relay_key,provider").bind(owner, now).first();
    if (!challenge)
        return fail('expired');
    let ok = false;
    try {
        if (challenge.provider === 'relay') ok = await relayVerify(env, challenge.relay_key, b.code, challenge.masked);
        else ok = equal(await mac(secret, ['bind', owner, challenge.challenge, challenge.address_hash, b.code].join('/')), challenge.digest);
    } catch (error) { return fail(error?.message === 'wait' ? 'wait' : 'mail-failed', error?.message === 'wait' ? 429 : 503); }
    if (!ok) return fail('bad-code');
    let row;
    try {
        row = await db.prepare('INSERT INTO verified_mail(owner,address_hash,masked,verified_ms) VALUES(?,?,?,?) ON CONFLICT(owner) DO UPDATE SET address_hash=excluded.address_hash,masked=excluded.masked,verified_ms=excluded.verified_ms RETURNING masked').bind(owner, challenge.address_hash, challenge.masked, now).first();
    } catch { return fail('mail-taken', 409); }
    if (!row) return fail('already', 409);
    await eraseChallenge(db, env, 'email_challenges', 'owner', owner, challenge.relay_key);
    return reply({ verified: true, masked: challenge.masked });
}
export async function cleanupMail(db, c) {
    const now = Date.now();
    for (const table of ['email_challenges', 'signup_challenges']) {
        const rows = table === 'signup_challenges'
            ? await db.prepare('SELECT ticket,relay_key FROM signup_challenges WHERE expires_ms<=? LIMIT 20').bind(now).all()
            : await db.prepare('SELECT owner,relay_key FROM email_challenges WHERE expires_ms<=? LIMIT 20').bind(now).all();
        for (const row of rows.results) {
            if (row.relay_key) await relayErase(c, row.relay_key);
            if (table === 'signup_challenges') await db.prepare('DELETE FROM signup_challenges WHERE ticket=?').bind(row.ticket).run();
            else await db.prepare('DELETE FROM email_challenges WHERE owner=?').bind(row.owner).run();
        }
    }
    await db.prepare('DELETE FROM profiles WHERE pending=1 AND created_ms<? AND NOT EXISTS(SELECT 1 FROM signup_challenges WHERE owner=profiles.id)').bind(now - 86400000).run();
}
