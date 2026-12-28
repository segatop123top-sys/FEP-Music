import { auTrack, dzTrack, fetchJSON, reply, str } from './catalog.js';
export const dynamic = 'force-dynamic';
export async function GET(req) {
    const p = new URL(req.url).searchParams;
    const q = str(p.get('q'), 100), src = p.get('src'), id = p.get('id');
    const start = Math.min(180, Math.max(0, parseInt(p.get('offset') || '0', 10) || 0));
    try {
        if (src === 'radio') {
            // Resolve an actual catalogue artist, never a URL supplied by the client.
            if (!id || !/^\d{1,15}$/.test(id))
                return reply({ error: 'track' }, 400);
            const artist = (await fetchJSON('https://api.deezer.com/track/' + id, 3300)).artist?.id;
            if (!/^\d{1,15}$/.test(String(artist)))
                return reply({ tracks: [] });
            const { data } = await fetchJSON('https://api.deezer.com/artist/' + artist + '/radio?limit=24&index=' + start, 3500);
            const tracks = Array.isArray(data) ? data.map(dzTrack).filter(t => t?.sample) : [];
            return reply({ tracks }, 200, 60);
        }
        if (id && /^\d{1,15}$/.test(id)) {
            const t = dzTrack(await fetchJSON('https://api.deezer.com/track/' + id));
            return t ? reply({ tracks: [t] }, 200, 30) : reply({ tracks: [] }, 404);
        }
        const limit = 18;
        if (src === 'fresh') {
            const data = (await fetchJSON('https://api.audius.co/v1/tracks/trending?time=week&limit=70&app_name=FEPMusic')).data;
            const when = (v) => Date.parse(v.release_date || v.created_at) || 0;
            const releases = data.filter((v) => when(v) > Date.now() - 35 * 86400000 && when(v) <= Date.now()).sort((a, b) => when(b) - when(a)).map(auTrack).filter(Boolean).slice(0, 20);
            return reply({ tracks: releases }, 200, 900);
        }
        if (src === 'audius') {
            const address = new URL('https://api.audius.co/v1/tracks/' + (q ? 'search' : 'trending'));
            if (q)
                address.searchParams.set('query', q);
            else
                address.searchParams.set('time', 'week');
            address.searchParams.set('app_name', 'FEPMusic');
            address.searchParams.set('limit', String(limit));
            address.searchParams.set('offset', String(start));
            const data = (await fetchJSON(address.href)).data;
            if (!Array.isArray(data))
                throw Error('Unavailable');
            return reply({ tracks: data.map(auTrack).filter(Boolean), more: data.length === limit }, 200, 75);
        }
        if (src === 'deezer') {
            const address = new URL(q ? 'https://api.deezer.com/search' : 'https://api.deezer.com/chart/0/tracks');
            if (q)
                address.searchParams.set('q', q);
            address.searchParams.set('limit', String(limit));
            address.searchParams.set('index', String(start));
            const data = (await fetchJSON(address.href)).data;
            if (!Array.isArray(data))
                throw Error('Unavailable');
            return reply({ tracks: data.map(dzTrack).filter(Boolean), more: data.length === limit }, 200, 50);
        }
        return reply({ error: 'unknown source' }, 400);
    }
    catch {
        return reply({ error: 'source unavailable' }, 503);
    }
}
