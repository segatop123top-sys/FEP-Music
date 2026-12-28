import { reply, persistable, str } from './catalog.js';
export async function collections(db, owner, b) {
    const nope = () => reply({ error: 'invalid' }, 400);
    if (b.op === 'shelves') {
        const [lists, blocks] = await db.batch([
            db.prepare('SELECT id,name,count FROM playlists WHERE owner=? ORDER BY created_ms DESC').bind(owner),
            db.prepare('SELECT track FROM wave_blocks WHERE owner=? ORDER BY created_ms DESC LIMIT 300').bind(owner)
        ]);
        return reply({ lists: lists.results, blocked: blocks.results.map(t => t.track) });
    }
    if (b.op === 'block') {
        if (typeof b.id !== 'string' || !/^(?:audius:[A-Za-z0-9]{3,25}|deezer:\d{1,15}|upload:[a-f0-9]{32})$/.test(b.id))
            return nope();
        if (b.undo)
            await db.prepare('DELETE FROM wave_blocks WHERE owner=? AND track=?').bind(owner, b.id).run();
        else
            await db.batch([db.prepare('INSERT OR REPLACE INTO wave_blocks(owner,track,created_ms) VALUES(?,?,?)').bind(owner, b.id, Date.now()),
                db.prepare('DELETE FROM wave_blocks WHERE owner=? AND track NOT IN (SELECT track FROM wave_blocks WHERE owner=? ORDER BY created_ms DESC LIMIT 300)').bind(owner, owner)]);
        return reply({ ok: true });
    }
    if (b.op === 'createList') {
        if (!str(b.title, 64) || !Array.isArray(b.items) || !b.items.length || b.items.length > 100)
            return nope();
        const songs = new Map();
        for (const raw of b.items) {
            const t = raw?.source === 'upload' ? db.media.persist(raw, owner) : persistable(raw);
            if (!t)
                return nope();
            songs.set(t.id, t);
        }
        const name = str(b.title, 64), id = crypto.randomUUID(), tracks = JSON.stringify([...songs.values()]);
        if (new TextEncoder().encode(tracks).length > 92000)
            return reply({ error: 'long' }, 413);
        const result = await db.prepare('INSERT INTO playlists(owner,id,name,count,tracks,created_ms) SELECT ?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM playlists WHERE owner=?)<30 RETURNING id').bind(owner, id, name, songs.size, tracks, Date.now(), owner).first();
        return result ? reply({ id, name, count: songs.size }) : reply({ error: 'max-lists' }, 409);
    }
    if (!/^[a-f0-9-]{36}$/.test(b.id))
        return nope();
    if (b.op === 'dropList') {
        await db.prepare('DELETE FROM playlists WHERE owner=? AND id=?').bind(owner, b.id).run();
        return reply({ ok: true });
    }
    const list = await db.prepare('SELECT tracks,name FROM playlists WHERE owner=? AND id=?').bind(owner, b.id).first();
    return list ? reply({ tracks: JSON.parse(list.tracks), name: list.name }) : reply({ error: 'missing' }, 404);
}
