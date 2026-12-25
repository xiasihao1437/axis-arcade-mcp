// submit_game_for_review and check_review_status: drive the site's MCP tools
// (create_game → get_upload_url → PUT → update_game_info → submit_for_review
// → get_review_status) the same way the portal does. One call does it all:
// once the local check and the site's package check pass, the version is
// submitted for review automatically (update_game_info's auto_submit;
// submit_for_review as the fallback). No confirmation step: the developer
// agreement accepted at sign-up covers the submission (confirm_terms /
// confirm_content are passed on only when given). Check errors always stop it.
import fs from 'node:fs';
import path from 'node:path';
import { validateBundle, plainText, formatReport } from './validate.js';
import { zipFolder } from './zip.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const isURL = (s) => /^https?:\/\//i.test(s) || String(s).startsWith('/');
const pkgRef = (s) => (!s ? s : isURL(s) || s.startsWith('pkg:') ? s : 'pkg:' + s.replace(/^\.\//, ''));

/** Pack a folder or read an archive: {buffer, filename}. */
export function packBundle(p) {
  const abs = path.resolve(p);
  const st = fs.statSync(abs);
  if (st.isDirectory()) {
    const { buffer } = zipFolder(abs);
    return { buffer, filename: (path.basename(abs) || 'game') + '.zip' };
  }
  return { buffer: fs.readFileSync(abs), filename: path.basename(abs) };
}

function latestOf(game) {
  const vs = game?.versions || [];
  return vs.reduce((a, v) => (!a || v.version > a.version ? v : a), null);
}

async function resolveCategory(client, name) {
  const want = String(name).trim().toLowerCase();
  const { categories = [] } = await client.tool('list_categories', {});
  const hit = categories.find((c) => [c.name, c.slug].some((n) => String(n || '').trim().toLowerCase() === want));
  return hit ? { category_id: hit.id } : { category: String(name).trim(), category_id: 0, other_category: '' }; // the server matches other languages, else "Other"
}

/**
 * Package, upload, fill in and submit a game. Returns a result object;
 * throws only on transport / configuration problems.
 */
export async function submitGame(client, a, { log = () => {}, pollMs = 5000 } = {}) {
  client.requireKey();
  // optional explicit confirmations (recorded as such by the site)
  const confirms = a.confirm_terms === true && a.confirm_content === true ? { confirm_terms: true, confirm_content: true } : {};

  // 1. local check (same rules as the site)
  const v = validateBundle(a.path, { englishFirst: a.english_first !== false, update: !!a.game_id });
  if (!v.ok) return { ok: false, stage: 'validate', error: 'The local check found errors; fix them and try again.', validation: formatReport(v) };

  // 2. the listing: arguments win over meta.json
  const L = v.listing || {};
  const title = (a.title || L.title || '').trim();
  const description = a.description || L.description || '';
  const cover = a.cover || L.cover || '';
  const hasCategory = a.category_id || a.category || a.other_category || L.category;
  const missing = [];
  if (!title) missing.push('title');
  if ([...plainText(description)].length < 20) missing.push('description (at least 20 characters)');
  if (!hasCategory) missing.push('category (see list_categories)');
  if (!cover) missing.push('cover (a 16:9 image in the package, e.g. cover.png)');
  if (missing.length) return { ok: false, stage: 'listing', error: 'Missing: ' + missing.join(', ') + '. Pass them as arguments or put them in meta.json.', validation: formatReport(v) };

  // 3. game: new or a new version of an existing one
  let gameId = a.game_id;
  if (!gameId) {
    const g = await client.tool('create_game', { title });
    gameId = g.game_id;
    log(`created game ${gameId}`);
  }

  // 4. upload
  const { buffer, filename } = packBundle(a.path);
  // no auto-submit on the upload itself: the arguments below still change the info
  const up = await client.tool('get_upload_url', { game_id: gameId, auto_submit: false });
  const res = await client.upload(up.upload_url, buffer, filename);
  log(`uploaded ${filename} (${buffer.length} bytes) as version ${res.version}`);
  const serverProblems = (res.checks || []).filter((c) => c.level !== 'ok').map((c) => ({ level: c.level, message: c.en || c.msg }));
  if (res.has_errors) {
    return { ok: false, stage: 'upload', game_id: gameId, version: res.version, status: 'draft',
      error: "The site's package check found errors; fix them and submit again with this game_id.", server_checks: serverProblems };
  }

  // 5. fill in what the arguments say (meta.json already pre-filled empty fields)
  const before = await client.tool('get_game', { game_id: gameId });
  const cur = latestOf(before)?.info || {};
  const info = { game_id: gameId };
  if (a.title) info.title = a.title;
  if (a.description) info.description = a.description;
  if (a.instructions) info.instructions = a.instructions;
  if (a.tags?.length) info.tags = a.tags;
  if (a.engine) info.engine = a.engine;
  if (typeof a.mobile === 'boolean') info.mobile = a.mobile;
  if (a.orientation) info.orientation = a.orientation;
  if (a.changelog) info.changelog = a.changelog;
  if (a.cover) info.thumbnail = pkgRef(a.cover);
  else if (!cur.thumbnail && L.cover) info.thumbnail = pkgRef(L.cover);
  if (a.screenshots?.length) info.screenshots = a.screenshots.map(pkgRef);
  if (a.category_id) info.category_id = a.category_id;
  else if (a.other_category) info.other_category = a.other_category;
  else if (a.category) Object.assign(info, await resolveCategory(client, a.category));
  if (a.title_zh || a.description_zh || a.instructions_zh) {
    const zh = { ...(cur.i18n?.zh || {}) };
    if (a.title_zh) zh.title = a.title_zh;
    if (a.description_zh) zh.description = a.description_zh;
    if (a.instructions_zh) zh.instructions = a.instructions_zh;
    info.i18n = { ...(cur.i18n || {}), zh };
  }
  // the site submits it right after saving when it is complete (auto_submit)
  let sub = null;
  if (Object.keys(info).length > 1) {
    const saved = await client.tool('update_game_info', { ...info, auto_submit: true, ...confirms });
    log(`info saved, still missing: ${(saved.missing || []).join(', ') || 'nothing'}`);
    if (saved.auto_submit?.submitted) sub = { version: saved.auto_submit.version ?? saved.version, status: saved.auto_submit.status };
  }

  // 6. submit (when the info step didn't already)
  try {
    if (!sub) sub = await client.tool('submit_for_review', { game_id: gameId, ...confirms });
  } catch (e) {
    const g = await client.tool('get_game', { game_id: gameId }).catch(() => null);
    return { ok: false, stage: 'submit', game_id: gameId, version: res.version, status: 'draft', error: e.message,
      missing: latestOf(g)?.missing || [], next: 'Fix what is listed and call submit_game_for_review again with this game_id.' };
  }
  log(`submitted version ${sub.version}`);

  // 7. wait for the automatic review (a few seconds to a few minutes)
  const wait = Math.max(0, Math.min(600, a.wait_seconds ?? 90)) * 1000;
  let status = await reviewStatus(client, gameId);
  const until = Date.now() + wait;
  while (status.status === 'reviewing' && Date.now() < until) {
    await sleep(Math.min(pollMs, Math.max(0, until - Date.now())));
    status = await reviewStatus(client, gameId);
  }
  return {
    ok: true, game_id: gameId, version: sub.version, ...status,
    local_validation: v.summary,
    site_warnings: serverProblems.length ? serverProblems : undefined,
  };
}

const NEXT = {
  draft: 'Not submitted yet: call submit_game_for_review (with this game_id) after fixing what is missing.',
  reviewing: 'The automatic review is still running: call check_review_status again in a minute.',
  pending: 'Passed the automatic review; waiting for the site\'s final confirmation. Check again later.',
  approved: 'Live on the site.',
  rejected: 'Rejected: fix every item in fix_list (errors first), then call submit_game_for_review with the same game_id (and the fixed folder) to send a new version.',
  superseded: 'Replaced by a newer upload.',
};

/** Latest status of a game, with a fix list when it was rejected. */
export async function reviewStatus(client, gameId) {
  const s = await client.tool('get_review_status', { game_id: gameId });
  const L = s.latest || {};
  const out = {
    game_id: s.game_id ?? gameId, title: s.title, status: L.status || 'none', status_name: L.status_name,
    version: L.version, live_version: s.live_version || undefined, live_url: s.live_url || undefined,
    review_note: L.review_note || undefined, submitted_at: L.submitted_at, reviewed_at: L.reviewed_at || undefined,
  };
  if (L.automatic_review) out.automatic_review = L.automatic_review;
  if (L.status === 'rejected' || L.status === 'draft') {
    const fix = [];
    if (L.review_note) fix.push({ level: 'error', area: 'reviewer', message: L.review_note });
    for (const p of L.automatic_review?.problems || []) fix.push({ level: p.level, area: p.area, message: p.message });
    if (L.status === 'draft' || !fix.length) {
      const g = await client.tool('get_game', { game_id: gameId }).catch(() => null);
      const lv = latestOf(g);
      for (const c of lv?.checks || []) if (c.level !== 'ok') fix.push({ level: c.level, area: 'package', message: c.en || c.msg });
      for (const m of lv?.missing || []) fix.push({ level: 'error', area: 'info', message: 'Missing: ' + m });
    }
    fix.sort((a, b) => (a.level === 'error' ? 0 : 1) - (b.level === 'error' ? 0 : 1));
    out.fix_list = fix;
  }
  out.next = NEXT[out.status] || '';
  return out;
}
