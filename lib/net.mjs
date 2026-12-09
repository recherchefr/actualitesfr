// Client HTTP borné pour les sources autorisées : liste blanche d'hôtes, HTTPS seul,
// pas de redirection, délai, taille maximale, cadence par hôte et nouvelle tentative limitée.

export const ALLOWED_HOSTS = new Set([
  'api.gdeltproject.org',
  'data.sec.gov',
  'www.sec.gov',
  'bdif.amf-france.org',
  'disclosures-clerk.house.gov',
  'efdsearch.senate.gov',
  'api.gleif.org',
  'api.x.com',
]);

export class SourceError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const defaultSleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// GDELT renvoie parfois un JSON invalide (échappements ou caractères de contrôle bruts).
export function parseLenientJSON(text) {
  try {
    return JSON.parse(text);
  } catch {
    const repaired = text
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ')
      .replace(/\\(?!["\\/bfnrtu])/g, '\\\\');
    return JSON.parse(repaired);
  }
}

export function createClient({
  userAgent,
  minIntervalMs = {},
  maxBytes = 5_000_000,
  timeoutMs = 25_000,
  retries = 1,
  fetchImpl = globalThis.fetch,
  sleep = defaultSleep,
  now = () => Date.now(),
} = {}) {
  const lastCall = new Map();
  const stats = { requests: 0, bytes: 0, errors: 0, byHost: {} };

  async function pace(host) {
    const gap = minIntervalMs[host] ?? 0;
    const previous = lastCall.get(host);
    if (previous !== undefined) {
      const wait = previous + gap - now();
      if (wait > 0) await sleep(wait);
    }
    lastCall.set(host, now());
  }

  async function readCapped(response) {
    const declared = Number(response.headers.get('content-length') || 0);
    if (declared > maxBytes) throw new SourceError('too_large', 'response too large');
    const reader = response.body.getReader();
    const chunks = [];
    let size = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > maxBytes) throw new SourceError('too_large', 'response too large');
        chunks.push(Buffer.from(value));
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
    stats.bytes += size;
    return Buffer.concat(chunks);
  }

  async function getText(rawUrl, options = {}) {
    return (await getBuffer(rawUrl, options)).toString('utf8');
  }

  async function getBuffer(rawUrl, { headers = {}, accept = 'text/plain, application/xml, text/xml, */*;q=0.5' } = {}) {
    const url = new URL(rawUrl);
    if (url.protocol !== 'https:' || !ALLOWED_HOSTS.has(url.hostname)) {
      throw new SourceError('host_not_allowed', 'host not allowed: ' + url.hostname);
    }
    const host = url.hostname;
    for (let attempt = 0; ; attempt++) {
      await pace(host);
      stats.requests++;
      stats.byHost[host] = (stats.byHost[host] || 0) + 1;
      let response;
      try {
        response = await fetchImpl(url, {
          redirect: 'error',
          signal: AbortSignal.timeout(timeoutMs),
          headers: { Accept: accept, ...(userAgent ? { 'User-Agent': userAgent } : {}), ...headers },
        });
      } catch (error) {
        if (attempt < retries) { await sleep(3000 * (attempt + 1)); continue; }
        stats.errors++;
        throw new SourceError('network', String(error?.message || error).slice(0, 160));
      }
      if ((response.status === 429 || response.status >= 500) && attempt < retries) {
        await response.body?.cancel().catch(() => {});
        await sleep(8000 * (attempt + 1));
        continue;
      }
      if (!response.ok) {
        await response.body?.cancel().catch(() => {});
        stats.errors++;
        throw new SourceError('http_' + response.status, 'HTTP ' + response.status);
      }
      return readCapped(response);
    }
  }

  // Requête avec méthode, corps et en-têtes de réponse (sessions à accord préalable, comme le site eFD du Sénat).
  // Mêmes garde-fous que getBuffer ; une redirection n'est jamais suivie : elle n'est acceptée (statut renvoyé)
  // que si allowRedirect est vrai.
  async function send(rawUrl, { method = 'GET', headers = {}, body = undefined, accept = 'text/html, application/json;q=0.9, */*;q=0.5', allowRedirect = false } = {}) {
    const url = new URL(rawUrl);
    if (url.protocol !== 'https:' || !ALLOWED_HOSTS.has(url.hostname)) {
      throw new SourceError('host_not_allowed', 'host not allowed: ' + url.hostname);
    }
    if (!['GET', 'POST'].includes(method)) throw new SourceError('method_not_allowed', 'method not allowed: ' + method);
    const host = url.hostname;
    for (let attempt = 0; ; attempt++) {
      await pace(host);
      stats.requests++;
      stats.byHost[host] = (stats.byHost[host] || 0) + 1;
      let response;
      try {
        response = await fetchImpl(url, {
          method, body, redirect: 'manual',
          signal: AbortSignal.timeout(timeoutMs),
          headers: { Accept: accept, ...(userAgent ? { 'User-Agent': userAgent } : {}), ...headers },
        });
      } catch (error) {
        if (attempt < retries) { await sleep(3000 * (attempt + 1)); continue; }
        stats.errors++;
        throw new SourceError('network', String(error?.message || error).slice(0, 160));
      }
      if ((response.status === 429 || response.status >= 500) && attempt < retries) {
        await response.body?.cancel().catch(() => {});
        await sleep(8000 * (attempt + 1));
        continue;
      }
      const redirect = response.status >= 300 && response.status < 400;
      if (!(response.ok || (redirect && allowRedirect))) {
        await response.body?.cancel().catch(() => {});
        stats.errors++;
        throw new SourceError('http_' + response.status, 'HTTP ' + response.status);
      }
      const cookies = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
      const buffer = response.body ? await readCapped(response) : Buffer.alloc(0);
      return { status: response.status, location: response.headers.get('location'), cookies, body: buffer };
    }
  }

  async function getJSON(rawUrl, { headers = {} } = {}) {
    const text = await getText(rawUrl, { headers, accept: 'application/json' });
    try {
      return parseLenientJSON(text);
    } catch {
      stats.errors++;
      const hint = text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140);
      throw new SourceError('invalid_json', 'non-JSON response: ' + hint);
    }
  }

  return { getJSON, getText, getBuffer, send, stats };
}
