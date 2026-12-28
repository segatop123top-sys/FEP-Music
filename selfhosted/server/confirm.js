import { reply } from './catalog.js';
export function mailHtml(digits) {
    const code = /^\d{6}$/.test(digits) ? digits.slice(0, 3) + ' ' + digits.slice(3) : '••• •••';
    return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Код подтверждения FEP Music</title></head>
<body style="margin:0;background:#111119;font-family:Arial,sans-serif;color:#f8f6fb">
<div style="display:none;max-height:0;overflow:hidden">Код подтверждения действует 10 минут. Никому его не сообщай.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:36px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:500px;background:#22212c;border-radius:26px;overflow:hidden;color:#f5f3f8">
<tr><td style="background:#352636;background-image:linear-gradient(120deg,#563126,#382533,#28233d);padding:30px 28px">
<div style="font-size:23px;font-weight:bold;letter-spacing:-.8px"><span style="color:#ffac73;margin-right:8px">ı▮▏▮ı</span> FEP Music</div>
<p style="color:#ffc49c;font-size:12px;letter-spacing:2px;margin:32px 0 0">ТВОЯ МЕДИАТЕКА</p>
<h1 style="font-size:28px;letter-spacing:-1px;margin:9px 0 0">Подтверди почту</h1></td></tr>
<tr><td style="padding:24px 28px;color:#dedbe5;font-size:15px;line-height:1.55">
Введи этот код в профиле FEP Music, чтобы привязать адрес к аккаунту.
<div style="border:1px solid #774c3e;border-radius:17px;background:#17161f;margin:20px 0 8px;padding:15px 4px;color:#ffac73;font-size:32px;font-weight:bold;letter-spacing:5px;text-align:center;white-space:nowrap">${code}</div>
<div style="text-align:center;color:#c7c1ce;font-size:13px">Код действует 10 минут</div>
<p style="margin:24px 0 0;border-top:1px solid #413d4d;padding-top:20px;color:#c5c0ce;font-size:13px">Никому не сообщай код. Если ты не отправлял запрос, просто проигнорируй письмо. Адрес не будет привязан.</p>
</td></tr></table><p style="font-size:12px;color:#aaa1b7">FEP Music &nbsp;·&nbsp; FEP mods</p></td></tr></table></body></html>`;
}
const valid = (s) => typeof s === 'string' && s.length <= 254 && /^[^\s@<>(),;:]+@(?:[a-z0-9-]+\.)+[a-z]{2,63}$/i.test(s);
function gmailURL(s) {
    return !!s && /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,220}\/exec$/.test(s);
}
export function mailReady(c) { return !!((c.BREVO_API_KEY || gmailURL(c.FEP_GMAIL_URL)) && c.FEP_OTP_SECRET && valid(c.FEP_MAIL_FROM || '')); }
// Apps Script asks the originating server to validate a single delivery before MailApp can send.
export async function authorizeDelivery(db, b, c) {
    const denied = () => reply({ ok: false }, 403);
    const { email, code, until, nonce, signature } = b;
    if (!gmailURL(c.FEP_GMAIL_URL) || !mailReady(c) || !valid(email) || typeof code !== 'string' || !/^\d{6}$/.test(code) || !Number.isSafeInteger(until) || until < Date.now() || until > Date.now() + 90000 || typeof nonce !== 'string' || !/^[a-f0-9-]{36}$/.test(nonce) || typeof signature !== 'string' || !/^[a-f0-9]{64}$/.test(signature))
        return denied();
    const expected = await mac(c.FEP_OTP_SECRET, JSON.stringify(['gmail-v1', nonce, email, code, until]));
    let diff = 0;
    for (let i = 0; i < 64; i++)
        diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
    if (diff)
        return denied();
    const claimed = await db.prepare("INSERT OR IGNORE INTO library_limits(bucket,count,expires_ms) SELECT ?,1,? WHERE EXISTS(SELECT 1 FROM email_challenges WHERE challenge=? AND expires_ms>?) RETURNING count").bind('sent:' + nonce, until + 600000, nonce, Date.now()).first();
    if (!claimed)
        return denied();
    return reply({ ok: true, sender: c.FEP_MAIL_FROM, to: email, html: mailHtml(code) });
}
async function gmailDelivery(env, email, code, nonce) {
    const until = Date.now() + 90000;
    const signature = await mac(env.FEP_OTP_SECRET, JSON.stringify(['gmail-v1', nonce, email, code, until]));
    const signal = AbortSignal.timeout(14500);
    let result = await fetch(env.FEP_GMAIL_URL, { method: 'POST', redirect: 'manual', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nonce, email, code, until, signature }) });
    if ([302, 303].includes(result.status)) {
        const redirected = new URL(result.headers.get('Location') || '');
        if (redirected.origin !== 'https://script.googleusercontent.com' || redirected.username || redirected.password)
            throw Error('delivery');
        result = await fetch(redirected.href, { redirect: 'error', signal });
    }
    if (!result.ok || (await result.json()).sent !== true)
        throw Error('delivery');
}
const enc = new TextEncoder();
async function mac(secret, txt) {
    const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const r = await crypto.subtle.sign('HMAC', k, enc.encode(txt));
    return Array.from(new Uint8Array(r), n => n.toString(16).padStart(2, '0')).join('');
}
function makeCode() {
    let n = 0;
    do {
        n = crypto.getRandomValues(new Uint32Array(1))[0];
    } while (n >= 4294000000);
    return String(n % 1000000).padStart(6, '0');
}
export async function confirmMail(db, owner, b, env, gate, ip) {
    const fail = (reason, status = 400) => reply({ error: reason }, status);
    const contact = async () => await db.prepare('SELECT masked FROM verified_mail WHERE owner=?').bind(owner).first();
    if (b.op === 'contact')
        return reply({ ready: mailReady(env), masked: (await contact())?.masked || '' });
    if (!mailReady(env))
        return fail('mail-off', 503);
    const now = Date.now(), secret = env.FEP_OTP_SECRET;
    if (await contact())
        return fail('already', 409);
    if (b.op === 'sendCode') {
        const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
        if (!valid(email) || email.split('@')[0].length > 64)
            return fail('mail-format');
        const h = await mac(secret, 'address:' + email);
        const prev = await db.prepare('SELECT expires_ms FROM email_challenges WHERE owner=?').bind(owner).first();
        if ((prev && prev.expires_ms > now + 540000) || !await gate('send:' + owner, 4, 60) || !await gate('to:' + h, 4, 60) || (ip && !await gate('mailip:' + ip, 15, 60)) || !await gate('mail-volume', gmailURL(env.FEP_GMAIL_URL) ? 90 : 130, 1440))
            return fail('wait', 429);
        const digits = makeCode(), challenge = crypto.randomUUID(), masked = email[0] + '•••@' + email.split('@')[1];
        const digest = await mac(secret, [owner, challenge, h, digits].join('/'));
        await db.batch([db.prepare('DELETE FROM email_challenges WHERE expires_ms<=?').bind(now),
            db.prepare('INSERT OR REPLACE INTO email_challenges(owner,challenge,address_hash,masked,digest,expires_ms,attempts) VALUES(?,?,?,?,?,?,0)').bind(owner, challenge, h, masked, digest, now + 600000)]);
        try {
            if (gmailURL(env.FEP_GMAIL_URL)) {
                await gmailDelivery(env, email, digits, challenge);
                return reply({ sent: true, masked });
            }
            const res = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST', redirect: 'error', headers: { 'api-key': env.BREVO_API_KEY, Accept: 'application/json', 'Content-Type': 'application/json' },
                body: JSON.stringify({ sender: { name: 'FEP Music', email: env.FEP_MAIL_FROM }, to: [{ email }], subject: 'Код подтверждения FEP Music', htmlContent: mailHtml(digits), textContent: 'Введи код ' + digits + ' в профиле FEP Music. Код действует 10 минут. Никому не сообщай код.' }), signal: AbortSignal.timeout(8500) });
            if (!res.ok)
                throw Error('delivery');
            return reply({ sent: true, masked });
        }
        catch {
            await db.prepare('DELETE FROM email_challenges WHERE owner=? AND challenge=?').bind(owner, challenge).run();
            return fail('mail-failed', 503);
        }
    }
    if (typeof b.code !== 'string' || !/^\d{6}$/.test(b.code))
        return fail('bad-code');
    const challenge = await db.prepare('UPDATE email_challenges SET attempts=attempts+1 WHERE owner=? AND expires_ms>? AND attempts<5 RETURNING challenge,address_hash,masked').bind(owner, now).first();
    if (!challenge)
        return fail('expired');
    const digest = await mac(secret, [owner, challenge.challenge, challenge.address_hash, b.code].join('/'));
    const taken = await db.prepare('DELETE FROM email_challenges WHERE owner=? AND challenge=? AND digest=? AND expires_ms>? RETURNING address_hash').bind(owner, challenge.challenge, digest, Date.now()).first();
    if (!taken)
        return fail('bad-code');
    const row = await db.prepare('INSERT INTO verified_mail(owner,address_hash,masked,verified_ms) VALUES(?,?,?,?) ON CONFLICT DO NOTHING RETURNING masked').bind(owner, challenge.address_hash, challenge.masked, now).first();
    if (!row)
        return fail('already', 409);
    return reply({ verified: true, masked: challenge.masked });
}
