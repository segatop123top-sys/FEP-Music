import { normalizeLink, fetchJSON, reply, str, https } from './catalog.js';
export const dynamic = 'force-dynamic';
export async function GET(req) {
    const u = new URL(req.url).searchParams.get('link') || '';
    const link = normalizeLink(u);
    if (!link)
        return reply({ error: 'unsupported link' }, 400);
    const spot = link.source === 'spotify';
    const target = (spot ? 'https://open.spotify.com/oembed?url=' : 'https://soundcloud.com/oembed?format=json&url=') + encodeURIComponent(link.url);
    try {
        const data = await fetchJSON(target);
        const artist = str(data.author_name) || (spot ? 'Spotify' : 'SoundCloud');
        let title = str(data.title);
        if (!spot && title.endsWith(' by ' + artist))
            title = title.slice(0, -artist.length - 4);
        if (!title)
            throw Error('not available');
        return reply({ tracks: [{ ...link, title, artist, duration: 0, cover: https(data.thumbnail_url, /(^|\.)(sndcdn\.com|spotifycdn\.com|scdn\.co)$/i) }] }, 200, 400);
    }
    catch {
        return reply({ error: 'not available' }, 404);
    }
}
