// Talks to the site's own MCP endpoint (JSON-RPC over HTTP POST at /mcp) with
// the developer's API key, plus the plain HTTP bits (one-time upload URL,
// /sdk/v1/README.md, example.zip). The key is only ever put in the
// Authorization header and is scrubbed from every error message.

export const DEFAULT_SITE = 'https://www.xykao.com';

export function config(env = process.env) {
  const site = String(env.AXIS_SITE || env.XYKAO_SITE || DEFAULT_SITE).trim().replace(/\/+$/, '');
  const key = String(env.AXIS_API_KEY || env.XYKAO_API_KEY || '').trim();
  return { site, key, timeoutMs: Number(env.AXIS_TIMEOUT_MS || env.XYKAO_TIMEOUT_MS) || 120000 };
}

export class SiteError extends Error {}

export class SiteClient {
  constructor({ site, key, timeoutMs = 120000, fetchImpl = globalThis.fetch } = {}) {
    this.site = site;
    this.key = key;
    this.timeoutMs = timeoutMs;
    this.fetch = fetchImpl;
    this.id = 0;
  }

  scrub(s) {
    s = String(s ?? '');
    if (this.key) s = s.split(this.key).join('gk_***');
    return s.replace(/gk_\d+_[0-9a-f]{8,}/gi, 'gk_***');
  }

  requireKey() {
    if (!this.key) {
      throw new SiteError('AXIS_API_KEY is not set (XYKAO_API_KEY also works). Create a key in the developer portal (' + this.site +
        '/developer/ → API keys) and add it to this MCP server\'s env as AXIS_API_KEY.');
    }
  }

  async http(method, url, { body, headers = {}, timeoutMs } = {}) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs || this.timeoutMs);
    try {
      return await this.fetch(url, { method, body, headers, signal: ctl.signal });
    } catch (e) {
      throw new SiteError(this.scrub(`${method} ${url.replace(/\/upload\/[^/?#]+/, '/upload/…')} failed: ${e.cause?.message || e.message}`));
    } finally {
      clearTimeout(timer);
    }
  }

  /** Call a tool of the site's MCP server; returns parsed JSON (or {text}). */
  async tool(name, args = {}) {
    this.requireKey();
    const body = JSON.stringify({ jsonrpc: '2.0', id: ++this.id, method: 'tools/call', params: { name, arguments: args } });
    let res;
    for (let attempt = 0; attempt < 4; attempt++) {
      res = await this.http('POST', this.site + '/mcp', {
        body,
        headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: 'Bearer ' + this.key, 'User-Agent': 'axis-arcade-mcp' },
      });
      if (res.status !== 429) break;
      await new Promise((r) => setTimeout(r, 1000 * (attempt + 1) * 5));
    }
    const text = await res.text();
    let js;
    try { js = JSON.parse(text); } catch { js = null; }
    if (res.status === 401) throw new SiteError(this.scrub(`The site refused the API key (${js?.error?.message || 'unauthorized'}). Check AXIS_API_KEY and AXIS_SITE (${this.site}).`));
    if (res.status === 404) throw new SiteError(`${this.site} has no developer platform at /mcp (check AXIS_SITE)`);
    if (!res.ok || !js) throw new SiteError(this.scrub(`${name}: HTTP ${res.status} ${text.slice(0, 300)}`));
    if (js.error) throw new SiteError(this.scrub(`${name}: ${js.error.message}`));
    const result = js.result || {};
    const out = (result.content || []).map((c) => c.text || '').join('');
    if (result.isError) throw new SiteError(this.scrub(`${name}: ${out}`));
    try { return JSON.parse(out); } catch { return { text: out }; }
  }

  /** PUT a package to a one-time upload URL; returns the site's check result. */
  async upload(url, buffer, filename = 'game.zip') {
    // the URL comes from the configured site: refuse anything else
    const want = new URL(this.site), got = new URL(url);
    if (got.host !== want.host) throw new SiteError(`upload URL host ${got.host} is not the configured site ${want.host}`);
    const res = await this.http('PUT', url, { body: buffer, headers: { 'Content-Type': 'application/zip', 'X-Filename': filename }, timeoutMs: Math.max(this.timeoutMs, 600000) });
    const text = await res.text();
    let js;
    try { js = JSON.parse(text); } catch { js = null; }
    if (!res.ok) throw new SiteError(this.scrub(`upload failed: HTTP ${res.status} ${js?.error || text.slice(0, 300)}`));
    return js || {};
  }

  /** GET a public file of the site (no key). Returns Buffer or throws. */
  async get(pathname, { timeoutMs = 15000 } = {}) {
    const res = await this.http('GET', this.site + pathname, { timeoutMs, headers: { 'User-Agent': 'axis-arcade-mcp' } });
    if (!res.ok) throw new SiteError(`GET ${pathname}: HTTP ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  }
}
