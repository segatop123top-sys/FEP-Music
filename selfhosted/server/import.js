import { auTrack, dzTrack, fetchJSON, normalizeLink, reply, str, https, persistable } from './catalog.js';
export const dynamic = 'force-dynamic';
function valid(u) { return u.protocol === 'https:' && !u.username && !u.password && !u.port; }
export async function GET(req) {
    const query = new URL(req.url).searchParams;
    const invalid = () => reply({ error: 'link' }, 400);
    const kind = query.get('kind');
    try {
        if (kind === 'genre') {
            const genres = ['Electronic', 'Hip-Hop/Rap', 'Alternative', 'Pop', 'House', 'Deep House', 'Techno', 'Dubstep', 'Rock', 'Metal', 'R&B/Soul', 'Trap', 'Drum & Bass', 'Dance', 'Ambient', 'Lo-Fi', 'Jazz', 'Trance', 'Dubstep', 'Classical', 'Reggae', 'World', 'Latin', 'Experimental', 'Folk', 'Country', 'Disco', 'Funk', 'Soul', 'Punk', 'Blues', 'Electro', 'Hardstyle', 'Progressive House', 'Tech House', 'Bass', 'Hip-Hop'];
            const genre = str(query.get('g'), 50), n = Number(query.get('n')) || 0;
            const p = new URLSearchParams({ time: n % 2 ? 'month' : 'week', limit: '32', offset: String(Math.max(0, Math.min(96, Math.floor(n / 2) * 16))), app_name: 'FEPMusic' });
            if (genres.includes(genre))
                p.set('genre', genre);
            const data = (await fetchJSON('https://api.audius.co/v1/tracks/trending?' + p)).data;
            return reply({ tracks: data.map(auTrack).filter(Boolean) }, 200, 170);
        }
        const raw = query.get('link') || '';
        if (raw.length > 900)
            return invalid();
        let u = new URL(raw);
        if (!valid(u))
            return invalid();
        if (/^(on\.soundcloud\.com|spotify\.link|deezer\.page\.link|link\.deezer\.com)$/.test(u.hostname) && /^\/[\w/-]{2,130}$/.test(u.pathname)) {
            const r = await fetch(u.origin + u.pathname, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(4200) });
            const dest = r.headers.get('location');
            if (!dest || !/^https:\/\//.test(dest))
                return invalid();
            u = new URL(dest);
            if (!valid(u))
                return invalid();
        }
        const host = u.hostname.replace(/^www\./, ''), path = u.pathname.replace(/\/$/, '');
        const widget = normalizeLink(u.href);
        if (widget) {
            const isSpotify = widget.source === 'spotify', base = isSpotify ? 'https://open.spotify.com/oembed?url=' : 'https://soundcloud.com/oembed?format=json&url=';
            const data = await fetchJSON(base + encodeURIComponent(widget.url));
            const artist = str(data.author_name) || (isSpotify ? 'Spotify' : 'SoundCloud');
            let title = str(data.title);
            if (!isSpotify && title.endsWith(' by ' + artist))
                title = title.slice(0, -artist.length - 4);
            const track = persistable({ ...widget, title, artist, cover: data.thumbnail_url, duration: 0 });
            return track ? reply({ name: title, tracks: [track], embed: true }, 200, 120) : invalid();
        }
        if (host === 'deezer.com') {
            const m = path.match(/^\/(?:[a-z]{2}\/)?(track|playlist|album)\/(\d{1,15})$/);
            if (!m)
                return invalid();
            const type = m[1], data = await fetchJSON('https://api.deezer.com/' + type + '/' + m[2] + (type === 'track' ? '' : '/tracks?limit=100'));
            const items = type === 'track' ? [data] : data.data;
            return reply({ tracks: items.slice(0, 100).map(dzTrack).filter(Boolean), partial: data.total > 100 }, 200, 90);
        }
        if (host === 'audius.co') {
            if (!/^\/[\w-]+\/(?:(?:playlist|album)\/)?[\w-]+$/.test(path))
                return invalid();
            let result = (await fetchJSON('https://api.audius.co/v1/resolve?url=' + encodeURIComponent('https://audius.co' + path) + '&app_name=FEPMusic')).data;
            if (Array.isArray(result))
                result = result[0];
            if (!result || !(/^[\w-]{2,25}$/).test(result.id))
                return invalid();
            let items = [result];
            if (result.playlist_name || result.track_count || result.is_album) {
                if (result.is_private || result.is_delete)
                    return invalid();
                items = (await fetchJSON('https://api.audius.co/v1/playlists/' + result.id + '/tracks?limit=100&app_name=FEPMusic')).data;
            }
            return reply({ name: str(result.playlist_name), tracks: items.slice(0, 100).map(auTrack).filter(Boolean), partial: result.track_count > 100 }, 200, 95);
        }
        if (host === 'music.apple.com') {
            const m = path.match(/^\/([a-z]{2})\/(album|song)\/(?:[^/]+\/)?(\d{1,15})$/);
            if (!m)
                return invalid();
            const id = u.searchParams.get('i') || m[3];
            if (!/^\d{1,15}$/.test(id))
                return invalid();
            const src = await fetchJSON('https://itunes.apple.com/lookup?id=' + id + '&entity=song&country=' + m[1] + '&limit=100');
            const items = src.results.filter((a) => a.kind === 'song' && (m[2] === 'album' && !u.searchParams.get('i') || String(a.trackId) === id));
            const tracks = items.slice(0, 100).map((a) => persistable({ id: 'apple:' + a.trackId, title: a.trackName, source: 'apple', artist: a.artistName, cover: https(a.artworkUrl100, /(^|\.)mzstatic\.com$/), duration: Math.round(a.trackTimeMillis / 1000), url: a.trackViewUrl, genre: a.primaryGenreName })).filter(Boolean);
            return reply({ name: str(items[0]?.collectionName), tracks }, 200, 120);
        }
        return invalid();
    }
    catch {
        return reply({ error: 'unavailable' }, 404);
    }
}
