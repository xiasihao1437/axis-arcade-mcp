// The live score rule, a port of the site's review (change
// both together, both run test/score-cases.json): a game whose main board ranks a score (higher is
// better) must call GameSDK.score(currentTotal) on every score change during a round. Times and
// totals have nothing to report; a game without a running score declares live: false.
// board / live: 0 no, 1 maybe, 2 yes. Only "surely ranks a score" + "surely never reports" is an error.
import path from 'node:path';

const NAME_RES = [
  /([A-Za-z_$][\w$]*)\s*=[^=;\n]{0,120}?\bGameSDK\b/g,
  /([A-Za-z_$][\w$]*)["']?\s*[=:]\s*(?:(?:window|self|globalThis|root|top|parent)\s*\.\s*)?(?:GameSDK|AxisSDK)\b/g,
  /([A-Za-z_$][\w$]*)\s*=\s*(?:\([^()]*\)|[\w$]+)\s*=>[^;\n]{0,120}?\b(?:GameSDK|AxisSDK)\b/g,
  /([A-Za-z_$][\w$]*)\s*\([^()]*\)\s*\{\s*return\b[^{};]{0,120}?\b(?:GameSDK|AxisSDK)\b/g,
];
const anyScoreRe = /(?:\?\.|\.)\s*score\s*(?:\?\.\s*)?\(\s*[^)\s]|\[\s*["'`]score["'`]\s*\]\s*(?:\?\.\s*)?\(/;
const namedRe = /\(\s*["'`]score["'`]\s*,/;
const destructRe = /\{[^{}=]*\bscore\b[^{}=]*\}\s*=\s*(?:window\s*\.\s*)?(?:GameSDK|AxisSDK)\b/;
const rawPostRe = /__gamesdk\b[^;]{0,200}\btype["']?\s*:\s*["'`]score["'`]/;
const addsRe = /(?:score|points)\s*(?:\+=|\+\+)/i;
const kitRunRe = /\bKit\s*\.\s*run\s*\(/;
const kitDefRe = /\bKit\s*\.\s*run\s*=\s*function/;
const kitLowRe = /\blowerIsBetter\s*:\s*(?:true\b|!0)/;
const autoRe = /\bleaderboard\s*(?:\?\.|\.)\s*auto\s*(?:\?\.\s*)?\(/g;
const submitRe = /\bleaderboard\s*(?:\?\.|\.)\s*submit\s*(?:\?\.\s*)?\(/g;
const lbNameRe = /([A-Za-z_$][\w$]*)\s*=[^=;\n]{0,80}?\bGameLB\b/g;
const lbDefaultRe = /(?:^|[{,])\s*["']?default["']?\s*:\s*([^,}]*)/;
const boardIDRe = /\bid["']?\s*:\s*["'`]([\w-]+)["'`]/g;
const orderRe = /\border\b["']?\s*(?:[,}]|:\s*(?:["'`](\w+)["'`])?)/;
const boardRe = /\bboard\b["']?\s*(?:[,}]|:\s*(?:["'`]([\w-]+)["'`]\s*[,}])?)/;
const mainRe = /\bmain["']?\s*:\s*["'`](\w+)["'`]/;
const liveOffRe = /\blive["']?\s*:\s*(?:false\b|!1)/;
const scoreKeyRe = /(?:^|[{,])\s*["']?score["']?\s*(:\s*(?:-?\d+(?:\.\d+)?|[\w$.!]+\s*\?\s*\d+\s*:\s*\d+|[\w$.]*[wW]ins)\s*(?:[,}]|$))?/;
const scoreHereRe = /(?:^|[{,])\s*["']?score["']?\s*(?:[:,}]|$)/;
const identRe = /^[A-Za-z_$][\w$.]*(?:\(.*\))?$/;
const numArgRe = /^-?[\d.]+$|^[\w$.]*(?:score|points|pts)[\w$]*$/i;
const constRe = /^(?:-?\d+(?:\.\d+)?|[\w$.!]+\s*\?\s*\d+\s*:\s*\d+|[\w$.]*[wW]ins)$/;
const wrapOverRe = /\bgameOver["'`]?\s*[(,]\s*\{[^}]{0,200}?\bscore\b/;
const obfuscRe = /_0x[0-9a-f]{4,6}/g;
const engineRuntimeRe = /(?:^|\/)(?:godot[^/]*|[^/]*\.framework|[^/]*\.loader|unityloader[^/]*|c3runtime|cocos2d[^/]*|babylon[^/]*|playcanvas[^/]*|gdjs[^/]*|runtime)(?:\.min)?\.js$/i;
const engineFileRe = /(?:\.(?:pck|unityweb|data|ccon|bin\.gz)$|(?:^|\/)(?:c3runtime|c2runtime|cocos-js|cocos2d[^/]*|gdjs[^/]*|pixi-renderers|playcanvas[^/]*|babylon[^/]*|laya[^/]*|egret[^/]*)(?:\/|$|\.js$))/i;
const wasmRe = /\.wasm(?:\.\w+)?$/i;
const wasmLibRe = /rapier|ammo|box2d|cannon|jolt|physx|havok|draco|basis|meshopt|sql|ffmpeg|opus/i;
const libraryRe = /(^|\/)(phaser(-arcade-physics)?|pixi|three(\.module|\.core)?|howler(\.core)?|matter)(\.min)?\.m?js$/i;

const quote = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const lineOf = (text, i) => text.slice(0, i).split('\n').length;

// comment lines and trailing // comments don't count (not in minified files)
function codeOnly(t) {
  if (!t.includes('//') && !t.includes('/*')) return t;
  return t.split('\n').map((l) => {
    const s = l.trim();
    if (s.startsWith('//') || s.startsWith('* ') || (s.startsWith('/*') && !s.includes('*/'))) return '';
    const k = l.length < 400 ? l.indexOf('// ') : -1;
    return k > 0 && !':"\'`\\'.includes(l[k - 1]) ? l.slice(0, k) : l;
  }).join('\n');
}

// big files (bundles): only the text around the SDK's words; line breaks stay
function near(t) {
  if (t.length < 300 * 1024) return t;
  const around = 2000;
  let out = '', end = 0;
  for (const m of [...t.matchAll(/GameSDK|AxisSDK|GameLB|leaderboard|gameOver|Kit\.run|__gamesdk/g)].slice(0, 2000)) {
    const from = Math.max(end, m.index - around), to = Math.min(t.length, m.index + m[0].length + around);
    if (to <= end) continue;
    if (from > end) out += t.slice(end, from).replace(/[^\n]+/g, '') + ';';
    out += t.slice(from, to);
    end = to;
  }
  return out;
}

// walk over brackets and strings from i; stop(c, depth) ends it
function walk(t, i, end, stop) {
  let depth = 0, q = '';
  for (; i < end; i++) {
    const c = t[i];
    if (q) { if (c === '\\') i++; else if (c === q) q = ''; continue; }
    if (c === '"' || c === "'" || c === '`') q = c;
    else if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) depth--;
    if (stop(c, depth)) return i;
  }
  return -1;
}
function argsAt(t, open) {
  const end = Math.min(t.length, open + 3000);
  const i = walk(t, open, end, (c, d) => d === 0 && ')]}'.includes(c));
  return i < 0 ? '' : t.slice(open + 1, i);
}
function splitArgs(a) {
  const i = walk(a, 0, a.length, (c, d) => c === ',' && d === 0);
  return i < 0 ? [a.trim(), ''] : [a.slice(0, i).trim(), a.slice(i + 1)];
}

function sdkNames(files, near) {
  const names = new Set(['GameSDK', 'AxisSDK']);
  for (const f of files) {
    NAME_RES.forEach((re, i) => {
      if (i === 0 && !near) return;
      for (const m of [...f.text.matchAll(re)].slice(0, 30)) names.add(m[1]);
    });
  }
  for (let round = 0; round < 2 && names.size > 2 && names.size < 60; round++) {
    const re = new RegExp(`([A-Za-z_$][\\w$]*)\\s*=\\s*(?:[^=;,\\n]{0,80}[\\s:|&(?])?(?:${[...names].map(quote).join('|')})\\s*[;,)\\n]`, 'g');
    const before = names.size;
    for (const f of files) for (const m of [...f.text.matchAll(re)].slice(0, 30)) names.add(m[1]);
    if (names.size === before) break;
  }
  return `(?:^|[^\\w$])(?:${[...names].map(quote).join('|')})\\s*(?:\\(\\s*\\)\\s*)?`;
}

// the main board of auto({ … }) / meta.json "leaderboards": [board, is it the score]
function declared(d) {
  const key = (d.match(mainRe) || [])[1] || 'score';
  let order = '';
  const m = d.match(new RegExp(`(?:^|[{,\\s])["']?${key}["']?\\s*:\\s*(?:(false\\b|!1)|["'\`](\\w+)["'\`]|\\{([^{}]*(?:\\{[^{}]*\\}[^{}]*)*)\\})`));
  if (m) {
    if (m[1]) return [0, false];
    order = m[2] || '';
    const o = (m[3] || '').match(orderRe);
    if (o) order = o[1] || '';
  }
  if (order === 'asc' || order === 'sum' || (key === 'time' && order !== 'desc') || ['wins', 'total', 'playtime'].includes(key)) return [0, false];
  if (key === 'level') return [1, false];
  return [2, key === 'score'];
}

/** Whether a missing call proves nothing: an engine export, or scripts too big to scan. */
export function weakFile(name, size) {
  return engineFileRe.test(name) || engineRuntimeRe.test(name) || (wasmRe.test(name) && !wasmLibRe.test(name))
    || (/\.(m?js|html)$/i.test(name) && size > 12 * 1024 * 1024);
}

/** code: [{ path, text }] (scripts, pages and meta.json). */
export function scanScore(code, weak = false) {
  const r = { board: 0, live: 0, declared: false, adds: false, atEnd: false, weak, file: '', line: 0 };
  const files = [];
  let uses = false, kitRun = false, kitLow = false, kitCopy = false, kitSends = false, decl = -1, declScore = false, obf = 0, anyScore = false;
  for (const f of code) {
    const base = path.posix.basename(f.path);
    if (base === 'meta.json') {
      let lb;
      try { lb = JSON.parse(f.text.replace(/^\ufeff/, '')).leaderboards; } catch { continue; }
      if (lb === undefined) continue;
      const s = JSON.stringify(lb);
      if (liveOffRe.test(s)) r.declared = true;
      const keys = lb && typeof lb === 'object' ? Object.keys(lb) : [];
      if (lb && !(keys.length === 1 && keys[0] === 'live')) [decl, declScore] = declared(s);
      continue;
    }
    if (base === 'gamesdk.js' || base === 'lb.js' || libraryRe.test(f.path)
      || (base === 'lobby.js' && f.text.includes('root.GameLobby = GameLobby')) || (base === 'mpsync.js' && f.text.includes('root.MPSync = {'))) continue;
    if (kitDefRe.test(f.text)) {
      kitCopy = true;
      kitSends = kitSends || f.text.includes('SDK.score(') || f.text.includes('game kit v2 — shared by every game'); // replaced by the site's own copy when served
      if (base === 'kit.js') continue;
    }
    obf += (f.text.match(obfuscRe) || []).length;
    r.adds = r.adds || addsRe.test(f.text);
    const all = codeOnly(f.text), text = near(all);
    anyScore = anyScore || anyScoreRe.test(all);
    uses = uses || text.includes('GameSDK') || text.includes('AxisSDK');
    if (kitRunRe.test(text)) { kitRun = true; kitLow = kitLow || kitLowRe.test(text); }
    r.weak = r.weak || engineRuntimeRe.test(f.path);
    files.push({ path: f.path, text });
  }
  r.weak = r.weak || obf > 300;
  if (!uses && !kitRun) return r;

  const who = sdkNames(files, true);
  const overRe = new RegExp(who + '(?:\\?\\.|\\.)\\s*gameOver\\s*(?:\\?\\.\\s*)?\\(', 'g');
  const liveRe = new RegExp(who + '(?:(?:\\?\\.|\\.)\\s*score\\s*(?:\\?\\.\\s*)?\\(|(?:\\?\\.\\s*)?\\[\\s*["\'`]score["\'`]\\s*\\])', 'g');
  const dynRe = new RegExp(sdkNames(files, false) + '(?:\\?\\.\\s*)?\\[\\s*[A-Za-z_$][\\w$.]*\\s*\\]\\s*(?:\\?\\.\\s*)?(?:\\(|\\.\\s*(?:apply|call)\\b)');
  const at = (f, i, sure) => { if (!r.file || sure) { r.file = f.path; r.line = lineOf(f.text, i); } };
  let over = 0, calls = 0, atEnd = 0, dynamic = false, named = false, direct = false, wrapped = false;
  for (const f of files) {
    for (const m of [...f.text.matchAll(overRe)].slice(0, 40)) {
      direct = true;
      const [a] = splitArgs(argsAt(f.text, m.index + m[0].length - 1));
      let got = 0;
      if (a.startsWith('{')) {
        const k = a.match(scoreKeyRe);
        if (k && !k[1] && scoreHereRe.test(a)) got = 2;
        else if (!k && a.includes('...')) got = 1;
      } else if (a && identRe.test(a) && !numArgRe.test(a)) got = 1;
      if (got > over) { over = got; at(f, m.index, got === 2); }
    }
    wrapped = wrapped || wrapOverRe.test(f.text);
    for (const m of [...f.text.matchAll(liveRe)].slice(0, 40)) {
      calls++;
      const end = m.index + m[0].length, tail = f.text.slice(end, end + 160);
      const k = tail.search(new RegExp(overRe.source));
      if (k >= 0 && !/[{}]/.test(tail.slice(0, k))) atEnd++;
    }
    dynamic = dynamic || dynRe.test(f.text);
    named = named || namedRe.test(f.text);
    if (destructRe.test(f.text) || rawPostRe.test(f.text)) r.live = 2;
  }
  if (wrapped && !direct) over = 1; // gameOver through a wrapper
  if (!r.live && anyScore) r.live = 1;
  if (calls) { r.live = 2; r.atEnd = calls === atEnd; } else if (dynamic && named) r.live = 2;
  else if (dynamic && !r.live) r.live = 1;

  let manual = false, mainB = -1, otherB = -1, lbMain = -1;
  const merge = (a, v) => (a >= 0 && a !== v ? 1 : v);
  const orderOf = (s) => { const o = s.match(orderRe); return !o || o[1] === 'desc' ? 2 : o[1] === 'asc' || o[1] === 'sum' ? 0 : 1; };
  const lbNames = new Set(['GameLB']);
  for (const f of files) for (const m of [...f.text.matchAll(lbNameRe)].slice(0, 10)) lbNames.add(m[1]);
  const lbSubmitRe = new RegExp(`(?:^|[^\\w$])(?:${[...lbNames].map(quote).join('|')})\\s*(?:\\?\\.|\\.)\\s*submit\\s*(?:\\?\\.\\s*)?\\(`, 'g');
  for (const f of files) {
    for (const m of [...f.text.matchAll(autoRe)].slice(0, 5)) {
      const a = argsAt(f.text, m.index + m[0].length - 1);
      [decl, declScore] = declared(a);
      if (liveOffRe.test(a)) r.declared = true;
    }
    for (const m of [...f.text.matchAll(submitRe)].slice(0, 40)) {
      manual = true;
      const [val, opts] = splitArgs(argsAt(f.text, m.index + m[0].length - 1));
      if (liveOffRe.test(opts)) r.declared = true;
      let o = orderOf(opts);
      if (o === 2 && constRe.test(val)) o = 0;
      if (o === 2 && opts.trim() && !opts.trim().startsWith('{')) o = 1;
      const b = opts.match(boardRe);
      if (!b || b[1] === 'default') { mainB = merge(mainB, o); at(f, m.index, o === 2 && over !== 2); }
      else if (!b[1]) mainB = merge(mainB, Math.min(o, 1));
      else if (b[1].toLowerCase().includes('score')) otherB = merge(otherB, o);
      else otherB = Math.max(otherB, Math.min(o, 1));
    }
    for (const m of [...f.text.matchAll(lbSubmitRe)].slice(0, 20)) {
      manual = true;
      const a = argsAt(f.text, m.index + m[0].length - 1), d = a.match(lbDefaultRe);
      const v = d ? (constRe.test(d[1].trim()) ? 0 : 2) : !a.trim().startsWith('{') || scoreHereRe.test(a) ? 1 : 0;
      if (v > lbMain) { lbMain = v; at(f, m.index, v === 2 && over !== 2); }
    }
  }
  if (lbMain > 0 && !kitRun) {
    let order = -1;
    for (const f of files) {
      const ids = [...f.text.matchAll(boardIDRe)].slice(0, 400);
      ids.forEach((m, i) => {
        if (m[1] !== 'default') return;
        const from = m.index + m[0].length;
        order = merge(order, orderOf(f.text.slice(from, Math.min(from + 300, i + 1 < ids.length ? ids[i + 1].index : Infinity))));
      });
    }
    mainB = merge(mainB, Math.min(order < 0 ? 2 : order, lbMain));
  }
  if (kitRun) {
    r.board = kitLow ? 0 : 2;
    r.live = kitCopy && !kitSends && !calls ? 0 : 2;
    r.atEnd = false;
  } else if (decl >= 0) r.board = Math.max(declScore ? Math.min(decl, over) : decl, mainB);
  else if (manual) r.board = mainB >= 0 ? mainB : Math.max(otherB, 0);
  else r.board = over;
  return r;
}

const FIX = 'report the current total whenever it changes: function setScore(n) { score = n; GameSDK.score(n); }; at the start GameSDK.gameStart(); GameSDK.score(0); at the end GameSDK.gameOver({ score }) (the SDK throttles, calling it every frame is fine). Only if there is no score during the round (the result is known at the end): GameSDK.leaderboard.auto({ …, live: false })';

/** The finding for the report: { level: 'error' | 'warn' | 'ok', message } or null (nothing to report). update: a new version of a live game. */
export function scoreFinding(s, { update = false } = {}) {
  if (!s.board) return null;
  const where = s.file ? ` (${s.file} line ${s.line})` : '';
  if (s.declared) {
    return s.adds && !update && s.live !== 2
      ? { level: 'warn', message: `Declares that there is no score during a round (live: false), but the code adds up a score: if it changes while playing, remove the declaration and call GameSDK.score(currentTotal) on every change. Fix: ${FIX}` }
      : { level: 'ok', message: 'Declares that a round has no running score (live: false)' };
  }
  if (s.live === 2) {
    return s.atEnd ? { level: 'warn', message: `GameSDK.score() is only called when the round ends: call it on every score change, so players see "X more to pass #N" while they play. Fix: ${FIX}` }
      : { level: 'ok', message: 'Reports the score while playing (GameSDK.score)' };
  }
  const why = 'players never see "X more to pass #N"';
  if (update) {
    return { level: 'warn', message: `The game has a leaderboard but no GameSDK.score() call was found${where}: ${why}. The site rejects the update if the live version did report the score; if it never did, this is a reminder. Fix: ${FIX}` };
  }
  if (s.live === 0 && s.board === 2 && !s.weak) {
    return { level: 'error', message: `The game has a leaderboard but never reports the score during a round${where}: ${why}. Calling GameSDK.score(currentTotal) on every score change is required for new games. Fix: ${FIX}` };
  }
  return { level: 'warn', message: `No GameSDK.score() call found${where} (engine exports, minified or indirect code can't always be read; please check yourself): call GameSDK.score(currentTotal) on every score change, or ${why}. Fix: ${FIX}` };
}
