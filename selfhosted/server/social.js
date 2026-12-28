import { reply, persistable, str } from './catalog.js';
const fail = (error, status = 400) => reply({ error }, status);
const clean = (input, n) => str(input, n).replace(/[\u202a-\u202e\u2066-\u2069\u200b-\u200f]/g, '').trim();
const nick = (s) => clean(s, 35).replace(/^@/, '').toLowerCase();
const publicFields = 'handle,nickname,hue';
const statsSQL = 'SELECT coalesce(sum(seconds),0) AS seconds,coalesce(sum(plays),0) AS plays,count(CASE WHEN seen>=? THEN 1 END) AS active FROM music_people';
export async function totals(db) { return reply({ stats: await db.prepare(statsSQL).bind(Date.now() - 90000).first() }); }
export async function social(db, owner, b, gate) {
    const now = Date.now(), a = b.action;
    const sql = (q, ...args) => db.prepare(q).bind(...args);
    const who = () => sql('SELECT ' + publicFields + ',seconds,plays FROM music_people WHERE owner=?', owner).first();
    const ok = () => reply({ ok: true });
    if (a === 'me')
        return reply({ me: await who() });
    if (a === 'save') {
        if (!await gate('edits:' + owner, 12, 10))
            return fail('wait', 429);
        const handle = nick(b.handle), nickname = clean(b.nickname, 30) || handle, hue = Math.floor(Number(b.hue));
        if (!/^[a-zа-яё0-9_]{3,22}$/u.test(handle) || !Number.isInteger(hue) || hue < 0 || hue > 5 || /[@<>]/.test(nickname))
            return fail('nick');
        const res = await sql('INSERT INTO music_people(owner,handle,nickname,hue,seen,counted) SELECT ?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM music_people WHERE handle=? AND owner<>?) ON CONFLICT(owner) DO UPDATE SET handle=excluded.handle,nickname=excluded.nickname,hue=excluded.hue,seen=excluded.seen RETURNING handle', owner, handle, nickname, hue, now, now, handle, owner).first();
        if (!res)
            return fail('occupied', 409);
        return reply({ me: await who() });
    }
    if (a === 'leaveCommunity') {
        await sql('DELETE FROM music_people WHERE owner=?', owner).run();
        return ok();
    }
    const me = await who();
    if (!me)
        return fail('join', 403);
    if (a === 'beat') {
        const seconds = Math.max(0, Math.min(90, Math.trunc(+b.seconds || 0))), plays = Math.max(0, Math.min(6, Math.trunc(+b.plays || 0), Math.floor(seconds / 5)));
        await sql('UPDATE music_people SET seconds=seconds+min(?,max(0,cast((?-counted)/1000 AS INTEGER))), plays=plays+min(?,max(0,cast((?-counted)/5000 AS INTEGER))), counted=?,seen=? WHERE owner=? AND counted<=?', seconds, now, plays, now, now, now, owner, now - 4800).run();
        return ok();
    }
    const exclude = 'NOT EXISTS(SELECT 1 FROM music_mutes mm WHERE (mm.source=? AND mm.target=p.owner) OR (mm.target=? AND mm.source=p.owner))';
    if (a === 'feed') {
        const batch = await db.batch([
            sql('UPDATE music_people SET seen=? WHERE owner=?', now, owner),
            sql(statsSQL, now - 90000),
            sql('SELECT p.handle,p.nickname,p.hue,m.seq,m.body,m.stamp,m.owner=? AS own FROM music_notes m JOIN music_people p ON p.owner=m.owner WHERE ' + exclude + ' AND m.stamp>? ORDER BY m.seq DESC LIMIT 45', owner, owner, owner, now - 7 * 86400000),
            sql('SELECT p.handle,p.nickname,p.hue,f.ok, f.target=? AS incoming, p.seen>=? AS active FROM music_pals f JOIN music_people p ON p.owner=CASE WHEN f.sender=? THEN f.target ELSE f.sender END WHERE f.sender=? OR f.target=? ORDER BY f.stamp DESC LIMIT 150', owner, now - 90000, owner, owner, owner),
            sql('SELECT r.code,r.title,p.handle,r.snapshot,r.leader=? AS own,(SELECT count(*) FROM music_members WHERE room=r.code AND stamp>?) AS total FROM music_rooms r JOIN music_people p ON p.owner=r.leader WHERE (r.listed=1 OR r.leader=?) AND r.stamp>? AND ' + exclude + ' ORDER BY r.stamp DESC LIMIT 30', owner, now - 60000, owner, now - 120000, owner, owner),
            sql('SELECT p.handle FROM music_mutes m JOIN music_people p ON p.owner=m.target WHERE m.source=? LIMIT 100', owner)
        ]);
        return reply({ me, stats: batch[1].results[0], chat: batch[2].results.reverse(), pals: batch[3].results, rooms: batch[4].results.map((r) => ({ ...r, snapshot: r.snapshot ? JSON.parse(r.snapshot) : null })), muted: batch[5].results });
    }
    if (a === 'say') {
        const msg = clean(b.text, 321);
        if (!msg || msg.length > 320 || /https?:|www\.|[\wа-яё-]+\.(?:ru|com|net|me|io|рф)(?:\/|\s|$)/i.test(msg))
            return fail('message');
        if (!await gate('notes:' + owner, 8) || !await gate('daily-notes:' + owner, 200, 1440))
            return fail('wait', 429);
        await db.batch([sql('INSERT INTO music_notes(owner,body,stamp) VALUES(?,?,?)', owner, msg, now), sql('DELETE FROM music_notes WHERE seq <= (SELECT max(seq)-1000 FROM music_notes) OR stamp<?', now - 7 * 86400000)]);
        return ok();
    }
    if (a === 'unsay' && Number.isSafeInteger(b.seq)) {
        await sql('DELETE FROM music_notes WHERE owner=? AND seq=?', owner, b.seq).run();
        return ok();
    }
    if (['ask', 'accept', 'remove', 'mute', 'unmute'].includes(a)) {
        if (!await gate('pals:' + owner, 30))
            return fail('wait', 429);
        const target = (await sql('SELECT owner FROM music_people WHERE handle=? AND owner<>?', nick(b.handle), owner).first())?.owner;
        if (!target)
            return fail('missing', 404);
        const unlink = sql('DELETE FROM music_pals WHERE (sender=? AND target=?) OR (sender=? AND target=?)', owner, target, target, owner);
        if (a === 'mute')
            await db.batch([unlink, sql('INSERT OR IGNORE INTO music_mutes(source,target) VALUES(?,?)', owner, target)]);
        if (a === 'unmute')
            await sql('DELETE FROM music_mutes WHERE source=? AND target=?', owner, target).run();
        if (a === 'remove')
            await unlink.run();
        if (a === 'accept' && !await sql('UPDATE music_pals SET ok=1 WHERE sender=? AND target=? AND ok=0 RETURNING ok', target, owner).first())
            return fail('missing');
        if (a === 'ask') {
            const changed = await sql('INSERT OR IGNORE INTO music_pals(sender,target,stamp) SELECT ?,?,? WHERE NOT EXISTS(SELECT 1 FROM music_mutes WHERE (source=? AND target=?) OR (source=? AND target=?)) AND (SELECT count(*) FROM music_pals WHERE sender=? OR target=?)<150 AND (SELECT count(*) FROM music_pals WHERE sender=? OR target=?)<150 RETURNING ok', owner, target, now, owner, target, target, owner, owner, owner, target, target).first();
            if (!changed)
                return fail('pending', 409);
        }
        return ok();
    }
    const code = clean(b.code, 12).toUpperCase(), valid = /^[A-F0-9]{10}$/.test(code);
    const older = now - 120000;
    const leave = sql('DELETE FROM music_members WHERE owner=?', owner);
    const close = sql('DELETE FROM music_rooms WHERE leader=?', owner);
    if (a === 'create') {
        const title = clean(b.title, 38);
        if (!title || /[<>@]|https?:|www\./i.test(title))
            return fail('roomtitle');
        if (!await gate('room:' + owner, 6))
            return fail('wait', 429);
        const id = crypto.randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase();
        await db.batch([leave, close, sql('DELETE FROM music_rooms WHERE stamp<?', older), sql('INSERT INTO music_rooms(code,leader,title,listed,stamp) VALUES(?,?,?,?,?)', id, owner, title, b.listed === true ? 1 : 0, now), sql('INSERT INTO music_members(owner,room,stamp) VALUES(?,?,?)', owner, id, now)]);
        return reply({ code: id, host: true });
    }
    if (!valid)
        return fail('room');
    if (a === 'exit') {
        await db.batch([sql('DELETE FROM music_members WHERE owner=? AND room=?', owner, code), sql('DELETE FROM music_rooms WHERE code=? AND leader=?', code, owner)]);
        return ok();
    }
    if (a === 'enter') {
        if (!await gate('join-room:' + owner, 15))
            return fail('wait', 429);
        const entered = await sql('INSERT INTO music_members(owner,room,stamp) SELECT ?,r.code,? FROM music_rooms r JOIN music_people p ON p.owner=r.leader WHERE r.code=? AND r.stamp>? AND ' + exclude + ' AND (SELECT count(*) FROM music_members WHERE room=r.code AND stamp>? AND owner<>?)<25 ON CONFLICT(owner) DO UPDATE SET room=excluded.room,stamp=excluded.stamp RETURNING room', owner, now, code, older, owner, owner, now - 60000, owner).first();
        if (!entered)
            return fail('room', 404);
        await sql('DELETE FROM music_rooms WHERE leader=? AND code<>?', owner, code).run();
    }
    if (['enter', 'sync', 'host'].includes(a)) {
        if (a === 'host') {
            const track = persistable(b.track);
            const share = track && (track.source === 'audius' || track.source === 'fep' && ['sun', 'orbit'].includes(track.id));
            const pos = share ? Math.min(7200, Math.max(0, Number(b.position) || 0)) : 0;
            const yes = await sql('UPDATE music_rooms SET stamp=?,snapshot=?,position=?,live=? WHERE code=? AND leader=? AND stamp>? RETURNING code', now, share ? JSON.stringify({ ...track, cover: '' }) : null, pos, share && b.live === true ? 1 : 0, code, owner, older).first();
            if (!yes)
                return fail('room', 403);
        }
        const row = await sql('SELECT r.leader=? AS host,p.handle,r.title,r.listed,r.snapshot,r.position,r.live,r.stamp,(SELECT count(*) FROM music_members WHERE room=r.code AND stamp>?) AS total FROM music_rooms r JOIN music_members u ON u.room=r.code JOIN music_people p ON p.owner=r.leader WHERE u.owner=? AND r.code=? AND r.stamp>? AND ' + exclude, owner, now - 60000, owner, code, older, owner, owner).first();
        if (!row)
            return fail('room', 404);
        await sql('UPDATE music_members SET stamp=? WHERE owner=? AND room=? AND stamp<?', now, owner, code, now - 25000).run();
        return reply({ code, ...row, snapshot: row.snapshot ? JSON.parse(row.snapshot) : null, position: row.position + (row.live ? Math.max(0, (now - row.stamp) / 1000) : 0) });
    }
    return fail('request');
}
