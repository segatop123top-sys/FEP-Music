let cache;
function bytes(s) {
    if (!/^[A-Za-z0-9_-]+$/.test(s))
        throw Error('encoding');
    return Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
}
export async function identity(jwt, client, nonce) {
    if (!client || typeof jwt !== 'string' || jwt.length > 6200 || !/^[0-9a-f]{48}$/.test(nonce))
        throw Error('input');
    const tokens = jwt.split('.');
    if (tokens.length !== 3)
        throw Error('token');
    const [head, data, signature] = tokens, decode = (s) => JSON.parse(new TextDecoder().decode(bytes(s)));
    const h = decode(head);
    if (h.alg !== 'RS256' || typeof h.kid !== 'string')
        throw Error('header');
    if (!cache || cache.until < Date.now()) {
        const response = await fetch('https://www.googleapis.com/oauth2/v3/certs', { signal: AbortSignal.timeout(6000) });
        if (!response.ok)
            throw Error('service');
        const { keys } = await response.json();
        const age = Number(response.headers.get('cache-control')?.match(/max-age=(\d+)/)?.[1] || 90);
        cache = { keys, until: Date.now() + 1000 * Math.min(age, 600) };
    }
    const jwk = cache.keys.find(k => k.kid === h.kid && k.kty === 'RSA' && k.alg === 'RS256' && k.use === 'sig');
    if (!jwk)
        throw Error('key');
    const alg = 'RSASSA-PKCS1-v1_5';
    const key = await crypto.subtle.importKey('jwk', jwk, { name: alg, hash: 'SHA-256' }, false, ['verify']);
    if (!await crypto.subtle.verify(alg, key, bytes(signature), new TextEncoder().encode(head + '.' + data)))
        throw Error('signature');
    const c = decode(data), now = Date.now() / 1000;
    if (!['accounts.google.com', 'https://accounts.google.com'].includes(c.iss) || c.aud !== client ||
        (c.azp && c.azp !== client) || !Number.isFinite(c.exp) || c.exp <= now || !Number.isFinite(c.iat) || c.iat > now + 90 ||
        c.iat < now - 900 || typeof c.sub !== 'string' || !c.sub || c.sub.length > 255 || c.nonce !== nonce)
        throw Error('claims');
    // Never look up or merge a local profile by email.
    return c.sub;
}
