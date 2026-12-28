export const originGit = 'https://segatop123top-sys.github.io';
export function reply(obj, status = 200, ttl = 0) {
    return Response.json(obj, { status, headers: { 'Cache-Control': ttl ? 'public,max-age=' + ttl : 'private, no-store', 'Access-Control-Allow-Origin': originGit, 'X-Content-Type-Options': 'nosniff' } });
}
export const str = (s, n = 170) => typeof s === 'string' ? s.replace(/[\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n) : '';
export function https(u, pattern) {
    try {
        const x = new URL(String(u));
        if (x.protocol === 'https:' && pattern.test(x.hostname) && !x.username && !x.password && !x.port && x.href.length <= 1600)
            return x.href;
    }
    catch { }
    return '';
}
export function normalizeLink(raw) {
    let x;
    try {
        x = new URL(raw);
    }
    catch {
        return null;
    }
    if (x.protocol !== 'https:' || x.username || x.password || x.port)
        return null;
    const path = x.pathname.replace(/\/$/, '');
    if (x.hostname === 'open.spotify.com') {
        const m = path.match(/^\/(?:intl-[A-Za-z-]{2,6}\/)?(?:embed\/)?(track|playlist|album)\/([A-Za-z0-9]{22})$/);
        if (m)
            return { source: 'spotify', id: 'spotify:' + m[1] + ':' + m[2], url: 'https://open.spotify.com/' + m[1] + '/' + m[2] };
    }
    if (['soundcloud.com', 'www.soundcloud.com', 'm.soundcloud.com'].includes(x.hostname)) {
        const m = path.match(/^\/([\w-]{1,90})\/((?:sets\/)?[\w-]{1,180})$/);
        if (m && !['search', 'discover', 'stream', 'you', 'charts', 'settings', 'signin', 'upload', 'messages', 'oauth', 'connect'].includes(m[1]))
            return { source: 'soundcloud', id: 'soundcloud:' + path.slice(1).toLowerCase(), url: 'https://soundcloud.com' + path };
    }
    return null;
}
export async function fetchJSON(url, timeout = 7800) {
    const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(timeout) });
    if (!res.ok)
        throw Error('catalog unavailable ' + res.status);
    const max = 2 * 1024 * 1024;
    if (+res.headers.get('content-length') > max) {
        await res.body?.cancel();
        throw Error('catalog size');
    }
    const chunks = [];
    let length = 0;
    for await(const part of res.body) {
        length += part.length;
        if(length > max) throw Error('catalog size');
        chunks.push(part);
    }
    const json = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (json?.error)
        throw Error('source unavailable');
    return json;
}
export function auTrack(a) {
    if (!a?.is_streamable || a.is_stream_gated || a.is_unlisted || a.is_delete || a.is_private || a.is_scheduled_release || a.is_hidden || !a.title || !a.user?.name || !/^[a-zA-Z0-9]{3,25}$/.test(a.id))
        return null;
    const link = typeof a.permalink === 'string' && /^\/[\w-]+\/[\w-]+$/.test(a.permalink) ? 'https://audius.co' + a.permalink : 'https://audius.co/tracks/' + a.id;
    const art = https(a.artwork?.['480x480'] || a.artwork?.['150x150'], /^[\w.-]+\.[a-z]+$/i);
    return { id: 'audius:' + a.id, source: 'audius', verified: a.user.is_verified === true, remix: !!a.remix_of?.tracks?.length, popularity: Math.max(0, +a.play_count || 0), genre: str(a.genre, 50), bpm: Math.max(0, Math.min(300, Math.round(Number(a.bpm) || 0))), mood: str(a.mood, 30), tags: str(a.tags, 100), title: str(a.title), artist: str(a.user.name), duration: Math.floor(+a.duration) || 0, cover: art, url: link };
}
export function dzTrack(t) {
    if (!t?.title || !t.artist?.name || !/^\d{1,15}$/.test(String(t.id)))
        return null;
    const sample = https(t.preview, /(^|\.)dzcdn\.net$/);
    return { id: 'deezer:' + t.id, source: 'deezer', popularity: Math.max(0, +t.rank || 0), release: str(t.title_version, 110), album: str(t.album?.title, 110), title: str(t.title), artist: str(t.artist.name), duration: Math.floor(+t.duration) || 0, cover: https(t.album?.cover_medium, /(^|\.)dzcdn\.net$/), url: 'https://www.deezer.com/track/' + t.id, ...(sample ? { sample } : {}) };
}
export function persistable(v) {
    if (!v || typeof v !== 'object' || !str(v.title) || !str(v.artist) || typeof v.id !== 'string')
        return null;
    const title = str(v.title), artist = str(v.artist), id = v.id, duration = Math.max(0, Math.min(86400, Math.floor(+v.duration) || 0));
    const source = v.source;
    if (source === 'audius' && /^audius:[A-Za-z0-9]{3,25}$/.test(id)) {
        const url = https(v.url, /^audius\.co$/);
        let cover = https(v.cover, /^[a-z0-9.-]+\.[a-z]+$/i);
        if (cover && !/^\/content\/[A-Za-z0-9]+\/(?:150|480)x(?:150|480)\.jpg$/.test(new URL(cover).pathname))
            cover = '';
        if (!url)
            return null;
        return { source, id, title, artist, duration, cover, url, genre: str(v.genre, 50), bpm: Math.max(0, Math.min(300, Math.round(Number(v.bpm) || 0))), mood: str(v.mood, 30), tags: str(v.tags, 100) };
    }
    if (source === 'deezer' && /^deezer:[0-9]{1,15}$/.test(id))
        return { source, id, title, artist, duration, cover: https(v.cover, /(^|\.)dzcdn\.net$/), url: 'https://www.deezer.com/track/' + id.slice(7) };
    if (source === 'apple' && /^apple:[0-9]{1,15}$/.test(id)) {
        const address = https(v.url, /^music\.apple\.com$/);
        if (!address)
            return null;
        const link = new URL(address);
        if (!/^\/[a-z]{2}\/(album|song)\/[^?#]+/i.test(link.pathname) || (link.searchParams.get('i') || link.pathname.split('/').pop()) !== id.slice(6))
            return null;
        const url = link.origin + link.pathname + (link.searchParams.has('i') ? '?i=' + id.slice(6) : '');
        return { source, id, title, artist, duration, genre: str(v.genre, 50), cover: https(v.cover, /(^|\.)mzstatic\.com$/), url };
    }
    const link = normalizeLink(str(v.url, 380));
    if (!link || link.id !== id || link.source !== source)
        return null;
    return { ...link, title, artist, duration, cover: https(v.cover, /(^|\.)(sndcdn\.com|spotifycdn\.com|scdn\.co)$/i) };
}
