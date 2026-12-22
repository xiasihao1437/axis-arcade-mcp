// An in-memory stand-in for the site's /mcp endpoint and upload URL, enough to
// test the publisher's flow without a server. The real server is tested in e2e.test.js.
import { readZip } from '../src/zip.js';

export function fakeSite({ key = 'gk_1_' + 'ab'.repeat(24), reviewResult = 'pending', reviewNote = '' } = {}) {
  const site = 'http://fake.test';
  const games = new Map();
  const tickets = new Map();
  const calls = [];
  const seenAuth = [];
  let nextId = 1;
  const reply = (id, v, isError = false) => new Response(JSON.stringify({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: typeof v === 'string' ? v : JSON.stringify(v) }], isError } }), { status: 200 });
  const latest = (g) => g.versions[g.versions.length - 1];

  async function fetchImpl(url, { method, headers = {}, body } = {}) {
    const u = new URL(url);
    if (method === 'PUT' && u.pathname.startsWith('/api/dev/upload/')) {
      const t = tickets.get(u.pathname.split('/').pop());
      if (!t) return new Response(JSON.stringify({ error: 'expired' }), { status: 404 });
      tickets.delete(u.pathname.split('/').pop());
      const entries = readZip(Buffer.from(body));
      const g = games.get(t);
      const hasIndex = entries.some((e) => e.name === 'index.html');
      let meta = {};
      const m = entries.find((e) => e.name === 'meta.json');
      if (m) meta = JSON.parse(m.read().toString());
      const v = { version: g.versions.length + 1, status: 'draft', files: entries.map((e) => e.name),
        info: { title: meta.title?.en || '', description: meta.description?.en || '', category: meta.category || '', thumbnail: meta.cover ? 'pkg:' + meta.cover : '' },
        checks: [{ level: hasIndex ? 'ok' : 'error', msg: '', en: hasIndex ? 'Entry page: index.html' : 'No index.html found' }] };
      g.versions.push(v);
      return new Response(JSON.stringify({ ok: true, version: v.version, checks: v.checks, has_errors: !hasIndex }), { status: 200 });
    }
    if (method === 'GET' && u.pathname === '/sdk/v1/README.md') return new Response('# Fake guide\nGameSDK rules here', { status: 200 });
    if (method === 'GET') return new Response('nope', { status: 404 });
    seenAuth.push(headers.Authorization);
    if (headers.Authorization !== 'Bearer ' + key) {
      return new Response(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32001, message: 'invalid API key' } }), { status: 401 });
    }
    const q = JSON.parse(body);
    const { name, arguments: a } = q.params;
    calls.push({ name, args: a });
    const g = games.get(a.game_id);
    switch (name) {
      case 'list_categories': return reply(q.id, { categories: [{ id: 3, name: 'Casual', slug: 'casual' }, { id: 4, name: 'Action', slug: 'action' }] });
      case 'list_tags': return reply(q.id, { tags: ['arcade'] });
      case 'list_games': return reply(q.id, [...games.values()].map((x) => ({ game_id: x.id, title: x.title, status: latest(x)?.status })));
      case 'create_game': { const id = nextId++; games.set(id, { id, title: a.title, versions: [] }); return reply(q.id, { game_id: id, title: a.title }); }
      case 'get_upload_url': { const tok = 'tok' + Math.random().toString(36).slice(2); tickets.set(tok, a.game_id); return reply(q.id, { upload_url: `${site}/api/dev/upload/${tok}`, method: 'PUT' }); }
      case 'get_game': return reply(q.id, { game_id: g.id, versions: g.versions.map((v) => ({ version: v.version, status: v.status, info: v.info, checks: v.checks, missing: [] })) });
      case 'update_game_info': {
        // like the site: auto_submit defaults to true, the sign-up agreement covers it
        const v = latest(g); const { game_id, auto_submit, confirm_terms, confirm_content, ...info } = a; Object.assign(v.info, info);
        const out = { saved: true, version: v.version, missing: [] };
        if (auto_submit !== false && (v.status === 'draft' || !v.status)) {
          v.status = 'reviewing'; v.polls = 0;
          out.auto_submit = { submitted: true, version: v.version, status: 'reviewing', confirmations: confirm_terms && confirm_content ? 'explicit' : 'agreement' };
        } else out.auto_submit = { submitted: false };
        return reply(q.id, out);
      }
      case 'submit_for_review': {
        const v = latest(g); v.status = 'reviewing'; v.polls = 0;
        return reply(q.id, { submitted: true, version: v.version, status: 'reviewing' });
      }
      case 'get_review_status': {
        const v = latest(g);
        if (v.status === 'reviewing' && ++v.polls >= 2) { v.status = reviewResult; v.note = reviewNote; }
        const out = { game_id: g.id, title: g.title, live_version: 0, live_url: '', latest: { version: v.version, status: v.status, status_name: v.status, review_note: v.note || '' } };
        if (v.status === 'rejected') out.latest.automatic_review = { verdict: 'fail', problems: [{ area: 'security', level: 'error', message: 'Navigates the whole page away' }, { area: 'info', level: 'warn', message: 'No screenshots' }] };
        return reply(q.id, out);
      }
    }
    return reply(q.id, 'unknown tool: ' + name, true);
  }
  return { site, key, fetchImpl, games, calls, seenAuth };
}
