import { social, totals } from './social.js';
import { authorizeDelivery, confirmMail, emailHash, finishSignup, mailReady, maskEmail, requestReset, sendSignupCode, validEmail, verifyResetCode, verifySignupCode } from './confirm.js';
import { collections } from './collections.js';
import { originGit, persistable, reply } from './catalog.js';
import { identity } from './google.js';
const encoder = new TextEncoder();
const hex = (bytes) => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
const rand = (n = 32) => hex(crypto.getRandomValues(new Uint8Array(n)));
const hash = async (s) => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(s))));
const error = (reason, status = 400) => reply({ error: reason }, status);
const forbidden = () => error('credentials', 401);
// The first real account on a fresh self-hosted instance may claim the empty
// moderation queue. Disable BOOTSTRAP_MODERATOR on a public multi-user server.
export function ensureBootstrapModerator(db) {
    if (db.prepare('SELECT 1 FROM roles WHERE moderator=1 LIMIT 1').first()) return false;
    const oldest = db.prepare("SELECT id FROM profiles WHERE pending=0 ORDER BY created_ms ASC,id ASC LIMIT 1").first();
    if (!oldest?.id) return false;
    db.prepare('INSERT INTO roles(owner,moderator) VALUES(?,1) ON CONFLICT(owner) DO UPDATE SET moderator=1').bind(oldest.id).run();
    return true;
}
async function verifyKey(proof, salt) {
    const k = await crypto.subtle.importKey('raw', encoder.encode(proof), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(salt), iterations: 100000 }, k, 256);
    return hex(new Uint8Array(bits));
}
function equal(a, b) {
    let d = a.length ^ b.length;
    for (let i = 0; i < a.length; i++)
        d |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return d === 0;
}
export async function library(req, db, googleClient = '', mail = {}, bootstrapModerator = false) {
    const origin = req.headers.get('Origin');
    if (origin && origin !== originGit && origin !== new URL(req.url).origin && origin !== 'https://fep-music-online.woodsypansy256.chatgpt.site')
        return error('origin', 403);
    if (!/^text\/plain(?:;|$)/i.test(req.headers.get('content-type') || ''))
        return error('content', 415);
    if (Number(req.headers.get('content-length')) > 110000)
        return error('size', 413);
    const stream = req.body?.getReader();
    if (!stream)
        return error('empty');
    let size = 0, raw = '';
    const decoder = new TextDecoder();
    for (;;) {
        const { done, value } = await stream.read();
        if (done)
            break;
        size += value.length;
        if (size > 110000) {
            await stream.cancel();
            return error('size', 413);
        }
        raw += decoder.decode(value, { stream: true });
    }
    let body;
    try {
        body = JSON.parse(raw + decoder.decode());
    }
    catch {
        return error('request');
    }
    if (!body || typeof body.op !== 'string')
        return error('request');
    if (size > 11500 && body.op !== 'createList')
        return error('size', 413);
    // Reuse the existing 24-hour session. No password or token goes into web storage.
    const sameHost = !!origin && origin === new URL(req.url).origin;
    const cookieName = '__Host-fep-music';
    const saved = sameHost ? req.headers.get('Cookie')?.match(/(?:^|; *)__Host-fep-music=([a-f0-9]{64})(?:;|$)/)?.[1] : undefined;
    function sessionReply(obj, value = '', code = 200, lifetime = 86400) {
        const response = reply(obj, code);
        if (sameHost && (value || saved))
            response.headers.append('Set-Cookie', cookieName + '=' + value + '; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=' + (value ? String(lifetime) : '0'));
        return response;
    }
    const preferencesId = async (owner) => (await hash('player-settings:' + owner)).slice(0, 24);
    const op = body.op, now = Date.now(), minute = Math.floor(now / 60000);
    const client = /^\d+-[\w-]+\.apps\.googleusercontent\.com$/.test(googleClient) ? googleClient : '';
    async function allowed(key, limit, minutes = 1) {
        const bucket = await hash('fep-music/v2/' + key + '/' + Math.floor(minute / minutes));
        const row = await db.prepare('INSERT INTO library_limits(bucket,count,expires_ms) VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET count=count+1 RETURNING count').bind(bucket, now + minutes * 60000).first();
        return (row?.count || 0) <= limit;
    }
    const ip = req.headers.get('CF-Connecting-IP') || '';
    if (op === 'registerEmail') {
        const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
        if (!validEmail(email) || email.split('@')[0].length > 64 || typeof body.name !== 'string' || typeof body.proof !== 'string' || !/^[a-f0-9]{64}$/.test(body.name) || !/^[a-f0-9]{64}$/.test(body.proof))
            return error('format');
        if (body.name !== await hash('FEP Music/v2/' + email))
            return error('format');
        if (!mailReady(mail)) return error('mail-off', 503);
        const identifier = await hash('music:' + body.name);
        if (!await allowed(identifier, 14, 5) || (ip && !await allowed('signup:' + ip, 12, 30)))
            return error('wait', 429);
        const address = await emailHash(mail, email);
        const taken = await db.prepare('SELECT owner FROM verified_mail WHERE address_hash=?').bind(address).first();
        if (taken) return error('mail-taken', 409);
        let profile = await db.prepare('SELECT id,salt,verifier,pending FROM profiles WHERE identity_hash=?').bind(identifier).first();
        let owner, created = false;
        if (profile) {
            if (!profile.pending) return error('exists', 409);
            if (!equal(await verifyKey(body.proof, profile.salt || rand(24)), profile.verifier || ''))
                return error('credentials', 401);
            owner = profile.id;
        } else {
            owner = crypto.randomUUID();
            const salt = rand(24), verifier = await verifyKey(body.proof, salt);
            await db.prepare('INSERT INTO profiles(id,identity_hash,salt,verifier,created_ms,pending) VALUES(?,?,?,?,?,1)').bind(owner, identifier, salt, verifier, now).run();
            created = true;
        }
        const ticket = crypto.randomUUID(), masked = maskEmail(email);
        const result = await sendSignupCode(db, { owner, ticket, email, addressHash: address, masked }, mail, allowed, ip);
        if (result.error) {
            if (created) await db.prepare('DELETE FROM profiles WHERE id=? AND pending=1').bind(owner).run();
            return error(result.error, result.status);
        }
        return reply({ pending: true, ticket, masked, created });
    }
    if (op === 'registerEmailVerify') {
        const result = await verifySignupCode(db, body.ticket, body.code, mail);
        if (result.error) return error(result.error, result.status);
        const row = result.row;
        const profile = await db.prepare('SELECT id,pending FROM profiles WHERE id=?').bind(row.owner).first();
        if (!profile || !profile.pending) return error('expired');
        const used = await db.prepare('SELECT owner FROM verified_mail WHERE address_hash=?').bind(row.address_hash).first();
        if (used && used.owner !== row.owner) return error('mail-taken', 409);
        const key = rand(), expires = now + 86400000;
        try {
            await db.batch([
                db.prepare('UPDATE profiles SET pending=0 WHERE id=? AND pending=1').bind(row.owner),
                db.prepare('INSERT INTO verified_mail(owner,address_hash,masked,verified_ms) VALUES(?,?,?,?) ON CONFLICT(owner) DO UPDATE SET address_hash=excluded.address_hash,masked=excluded.masked,verified_ms=excluded.verified_ms').bind(row.owner, row.address_hash, row.masked, now),
                db.prepare('INSERT INTO library_keys(digest,owner,expires_ms) VALUES(?,?,?)').bind(await hash(key), row.owner, expires)
            ]);
        } catch {
            return error('mail-taken', 409);
        }
        await finishSignup(db, row, mail);
        if (bootstrapModerator) ensureBootstrapModerator(db);
        return reply({ key, created: true, uploads: true, settings: await preferencesId(row.owner), expires });
    }
    if (op === 'resetRequest') {
        const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
        const result = await requestReset(db, email, mail, allowed, ip);
        if (result.error) return error(result.error, result.status);
        return reply({ sent: true, ticket: result.ticket });
    }
    if (op === 'resetConfirm') {
        if (typeof body.name !== 'string' || typeof body.proof !== 'string' || !/^[a-f0-9]{64}$/.test(body.name) || !/^[a-f0-9]{64}$/.test(body.proof))
            return error('format');
        const result = await verifyResetCode(db, body.ticket, body.code, mail);
        if (result.error) return error(result.error, result.status);
        const profile = await db.prepare('SELECT identity_hash,salt,verifier FROM profiles WHERE id=? AND pending=0').bind(result.owner).first();
        if (!profile || !profile.verifier)
            return error('no-password', 409);
        if (await hash('music:' + body.name) !== profile.identity_hash)
            return error('credentials', 401);
        const salt = rand(24), verifier = await verifyKey(body.proof, salt);
        const key = rand(), expires = now + 86400000;
        await db.batch([
            db.prepare('UPDATE profiles SET salt=?,verifier=? WHERE id=?').bind(salt, verifier, result.owner),
            db.prepare('DELETE FROM library_keys WHERE owner=?').bind(result.owner),
            db.prepare('INSERT INTO library_keys(digest,owner,expires_ms) VALUES(?,?,?)').bind(await hash(key), result.owner, expires)
        ]);
        return reply({ key, created: false, uploads: true, settings: await preferencesId(result.owner), expires, reset: true });
    }
    if (['options', 'login', 'register', 'google'].includes(op)) {
        if (op === 'options' && !client)
            return reply({ google: '' });
        if (ip && !await allowed('ip:' + ip, 45))
            return error('wait', 429);
        if (op === 'options') {
            const nonce = rand(24);
            await db.batch([db.prepare('DELETE FROM google_once WHERE expires_ms<=?').bind(now), db.prepare('INSERT INTO google_once(nonce,expires_ms) VALUES(?,?)').bind(nonce, now + 900000)]);
            return reply({ google: client, nonce });
        }
        let owner = '', created = false;
        if (op === 'google') {
            if (!client)
                return error('google-disabled', 503);
            const nonce = body.nonce;
            if (typeof nonce !== 'string' || !/^[0-9a-f]{48}$/.test(nonce))
                return forbidden();
            const once = await db.prepare('DELETE FROM google_once WHERE nonce=? AND expires_ms>? RETURNING nonce').bind(nonce, now).first();
            if (!once)
                return forbidden();
            let sub;
            try {
                sub = await identity(body.credential, client, nonce);
            }
            catch {
                return forbidden();
            }
            const identifier = await hash('google:' + sub);
            const fresh = crypto.randomUUID();
            const user = await db.prepare('INSERT INTO profiles(id,identity_hash,created_ms) VALUES(?,?,?) ON CONFLICT(identity_hash) DO UPDATE SET identity_hash=excluded.identity_hash RETURNING id').bind(fresh, identifier, now).first();
            if (!user)
                return error('service', 503);
            owner = user.id;
            created = owner === fresh;
        }
        else {
            // The first PBKDF2 step (600,000 rounds, per-login domain separation) runs on the device.
            // The server adds a unique random salt and a second independent work factor.
            const { name, proof } = body;
            if (typeof name !== 'string' || typeof proof !== 'string' || !/^[a-f0-9]{64}$/.test(name) || !/^[a-f0-9]{64}$/.test(proof))
                return error('format');
            const identifier = await hash('music:' + name);
            if (!await allowed(identifier, 14, 5))
                return error('wait', 429);
            if (op === 'register') {
                if (ip && !await allowed('signup:' + ip, 12, 30))
                    return error('wait', 429);
                const salt = rand(24), verifier = await verifyKey(proof, salt);
                owner = crypto.randomUUID();
                const inserted = await db.prepare('INSERT INTO profiles(id,identity_hash,salt,verifier,created_ms) VALUES(?,?,?,?,?) ON CONFLICT(identity_hash) DO NOTHING RETURNING id').bind(owner, identifier, salt, verifier, now).first();
                if (!inserted)
                    return error('exists', 409);
                created = true;
            }
            else {
                const u = await db.prepare('SELECT id,salt,verifier,pending FROM profiles WHERE identity_hash=?').bind(identifier).first();
                const expected = await verifyKey(proof, u?.salt || rand(24));
                if (!u || !equal(expected, u.verifier))
                    return forbidden();
                if (u.pending)
                    return error('pending', 403);
                owner = u.id;
            }
        }
        const key = rand(), expires = now + 86400000;
        await db.batch([
            db.prepare('DELETE FROM library_keys WHERE expires_ms<=?').bind(now),
            db.prepare('DELETE FROM library_limits WHERE expires_ms<=?').bind(now),
            db.prepare('INSERT INTO library_keys(digest,owner,expires_ms) VALUES(?,?,?)').bind(await hash(key), owner, expires)
        ]);
        if (saved)
            await db.prepare('DELETE FROM library_keys WHERE digest=?').bind(await hash(saved)).run();
        if (bootstrapModerator) ensureBootstrapModerator(db);
        return sessionReply({ key, created, expires, uploads: true, settings: await preferencesId(owner) }, body.remember === true ? key : '');
    }
    if (op === 'authorizeDelivery')
        return authorizeDelivery(db, body, mail);
    if (op === 'socialStats')
        return totals(db);
    if (op === 'remember' && (!sameHost || typeof body.key !== 'string' || body.key.startsWith('session:')))
        return forbidden();
    if (op === 'resume' || (typeof body.key === 'string' && body.key.startsWith('session:'))) {
        if (!saved || (op !== 'resume' && body.key !== 'session:' + await hash('window:' + saved)))
            return forbidden();
        body.key = saved;
    }
    if (typeof body.key !== 'string' || !/^[a-f0-9]{64}$/.test(body.key))
        return forbidden();
    const digest = await hash(body.key);
    if (op === 'logout') {
        await db.prepare('DELETE FROM library_keys WHERE digest=?').bind(digest).run();
        return saved === body.key ? sessionReply({ ok: true }) : reply({ ok: true });
    }
    const u = await db.prepare('SELECT owner,expires_ms FROM library_keys WHERE digest=? AND expires_ms>?').bind(digest, now).first();
    if (!u)
        return forbidden();
    const owner = u.owner;
    if (op === 'remember')
        return sessionReply({ ok: true }, body.key, 200, Math.max(1, Math.floor((u.expires_ms - now) / 1000)));
    if (op === 'resume')
        return reply({ uploads: true, key: 'session:' + await hash('window:' + saved), settings: await preferencesId(owner), expires: u.expires_ms });
    if (op === 'media') {
        const kind = body.action;
        if (!await allowed('audio:' + owner, 100))
            return error('wait', 429);
        if (kind === 'init' && (!await allowed('upload:' + owner, 20, 60) || !await allowed('audio-ip:' + req.headers.get('CF-Connecting-IP'), 45, 60)))
            return error('wait', 429);
        if (['publish', 'report'].includes(kind) && !await allowed('flag:' + owner, 20, 60))
            return error('wait', 429);
        return db.media.control(owner, body, digest);
    }
    if (op === 'social')
        return social(db, owner, body, allowed);
    if (['contact', 'sendCode', 'verifyCode'].includes(op))
        return confirmMail(db, owner, body, mail, allowed, req.headers.get('CF-Connecting-IP') || '');
    if (['shelves', 'block', 'createList', 'getList', 'dropList'].includes(op))
        return collections(db, owner, body);
    if (op === 'list') {
        const page = Math.min(10, Math.max(0, Number.isInteger(body.page) ? body.page : 0));
        const { results } = await db.prepare('SELECT snapshot FROM liked_tracks WHERE owner=? ORDER BY added_ms DESC,track_key LIMIT 101 OFFSET ?').bind(owner, page * 100).all();
        return reply({ tracks: results.slice(0, 100).map(row => JSON.parse(row.snapshot)), more: results.length > 100 });
    }
    if (op === 'add') {
        const item = body.song?.source === 'upload' ? db.media.persist(body.song, owner) : persistable(body.song);
        if (!item || JSON.stringify(item).length > 4608)
            return error('track');
        const saved = await db.prepare('INSERT INTO liked_tracks(owner,track_key,snapshot,added_ms) SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM liked_tracks WHERE owner=?)<1000 OR EXISTS(SELECT 1 FROM liked_tracks WHERE owner=? AND track_key=?) ON CONFLICT(owner,track_key) DO UPDATE SET snapshot=excluded.snapshot RETURNING track_key').bind(owner, item.id, JSON.stringify(item), now, owner, owner, item.id).first();
        return saved ? reply({ ok: true }) : error('full', 409);
    }
    if (op === 'remove' && typeof body.id === 'string' && body.id.length <= 320) {
        await db.prepare('DELETE FROM liked_tracks WHERE owner=? AND track_key=?').bind(owner, body.id).run();
        return reply({ ok: true });
    }
    if (op === 'erase') {
        await db.batch([db.prepare('DELETE FROM email_challenges WHERE owner=?').bind(owner), db.prepare('DELETE FROM verified_mail WHERE owner=?').bind(owner), db.prepare('DELETE FROM wave_blocks WHERE owner=?').bind(owner), db.prepare('DELETE FROM playlists WHERE owner=?').bind(owner), db.prepare('DELETE FROM liked_tracks WHERE owner=?').bind(owner), db.prepare('DELETE FROM library_keys WHERE owner=?').bind(owner), db.prepare('DELETE FROM profiles WHERE id=?').bind(owner)]);
        db.reap();
        return saved === body.key ? sessionReply({ ok: true }) : reply({ ok: true });
    }
    return error('request');
}
