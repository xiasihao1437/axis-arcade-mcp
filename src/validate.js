// Local checks of a game package before upload. They mirror what the site
// does on upload (devplat.Check) and in the automatic review (review.go:
// security, SDK, leaderboard / multiplayer / phones, listing, language), so a
// package that passes here should not be rejected for these reasons. The site
// still runs its own checks (plus content rules, a play test and AI review).
import fs from 'node:fs';
import path from 'node:path';
import { listFolder, readZip } from './zip.js';
import { imageSize } from './image.js';
import { scanScore, scoreFinding, weakFile } from './scorelive.js';

export const LIMITS = { warnMB: 50, warnFiles: 1500, maxFiles: 10000, maxUnpacked: 1 << 30 };

const BAD_EXT = new Set(['.exe', '.dll', '.bat', '.cmd', '.sh', '.php', '.jsp', '.asp', '.aspx', '.py', '.msi', '.apk', '.so']);
const CODE_EXT = new Set(['.js', '.mjs', '.html', '.htm']);
const ARCHIVE_EXT = new Set(['.rar', '.7z', '.gz', '.tgz', '.tar']);

// ----- patterns copied from the server (Go RE2 → JS) -----
const scriptSrcRe = /<script[^>]+src\s*=\s*["']([^"']+)["']/gis;
const absAssetRe = /(?:src|href)\s*=\s*["'](\/[^/"'][^"']*)["']/gis;

const SECURITY = [
  { re: /coinhive|coin-hive|cryptonight|coinimp|webminepool|crypto-?loot|minero\.cc|deepminer|webmine\.|monerominer|nimiq\.com\/miner/gi, level: 'error',
    msg: 'Contains crypto-mining code' },
  { re: /(?:window\.)?top\.location(?:\.href)?\s*=[^=]|parent\.location(?:\.href)?\s*=[^=]|top\.location\.(?:replace|assign)\(/g, level: 'error',
    msg: 'Navigates the whole page away (top.location / parent.location); the game must stay in its frame' },
  // LOADING another platform's ads / SDK (URL / domain) → error
  { re: /googlesyndication\.com|doubleclick\.net|imasdk\.googleapis|html5\.api\.gamedistribution|gamedistribution\.com\/|api\.gamemonetize|gamemonetize\.com\/sdk|poki-sdk|game-cdn\.poki|sdk\.crazygames|crazygames\.com\/sdk|cpmstar\.com|applixir\.com|adinplay\.com|yandex\.ru\/games|playgama\.com|gamepix\.com\/sdk|y8\.com\/api|wgplayer\.com/gi, level: 'error', ads: true,
    msg: "Uses another platform's ads / SDK; remove it, ads come from the site's GameSDK" },
  { re: /(?:location\.(?:hostname|host|origin)|document\.domain|document\.referrer)\s*(?:!==?|===?)\s*["']|sitelock|allowed_?domains|allowedHosts/gi, level: 'warn',
    msg: 'May contain a domain lock (checks where it runs) and fail on the site' },
  { re: /eval\(\s*(?:atob|unescape|decodeURIComponent|String\.fromCharCode)\(|new Function\(\s*atob\(|document\.write\(\s*(?:atob|unescape)\(/g, level: 'warn',
    msg: 'Runs hidden code (decoded at run time); needs a manual look' },
  { re: /document\.cookie/g, level: 'warn', msg: 'Reads or writes cookies (use GameSDK.data / localStorage for saves)' },
  { re: /google-analytics\.com|googletagmanager\.com|gtag\(\s*['"]config|hm\.baidu\.com|cnzz\.com|umeng\.com|connect\.facebook\.net|mc\.yandex\.ru|clarity\.ms|hotjar/gi, level: 'warn',
    msg: 'Uses third-party analytics; the site provides statistics, please remove it' },
  { re: /navigator\.geolocation|getUserMedia\(|Notification\.requestPermission|navigator\.clipboard\.read|requestMIDIAccess|navigator\.bluetooth|navigator\.usb/g, level: 'warn',
    msg: 'Asks for sensitive permissions (location / camera / microphone / notifications / clipboard …)' },
  { re: /apps\.apple\.com|itunes\.apple\.com|play\.google\.com\/store|appgallery\.huawei|app\.mi\.com/gi, level: 'warn', msg: 'Links to app stores; needs a manual look' },
  { re: /window\.open\(/g, level: 'warn', msg: 'Opens new windows (window.open); make sure these are not pop-up ads or outside links' },
];
// code that can change after review (review.go dynamicPatterns, 2026-12-08); not
// applied to bundled engine copies / GameSDK scripts. createElement('script')
// counts only with a src that isn't a fixed relative path (scriptSrcVarRe).
const DYNAMIC = [
  { re: /createElement\(\s*["'`]script["'`]\s*\)/g, level: 'warn', script: true,
    msg: "Injects scripts at run time (createElement('script') with an address that isn't a fixed relative path); the code could change after review, needs a manual look" },
  { re: /\bimport\(\s*(?:[A-Za-z_$(]|["'`](?:https?:)?\/\/)/g, level: 'warn', msg: "Dynamic import() of an address that isn't a fixed relative path; needs a manual look" },
  { re: /(?:new\s+Function|\beval)\(\s*[A-Za-z_$(]/g, level: 'warn', msg: "Builds and runs code at run time (eval / new Function of something that isn't fixed text); needs a manual look" },
  { re: /serviceWorker\s*\.\s*register\(/g, level: 'warn', msg: 'Registers a service worker: not allowed on the site (it is refused), please remove it' },
  { re: /createElement\(\s*["'`]iframe["'`]\s*\)|<iframe[^>]+src\s*=\s*["']?(?:https?:)?\/\//gi, level: 'warn', msg: "Embeds frames (iframe); needs a manual look that they aren't outside pages" },
  { re: /["'`](?:https?:)?\/\/[a-z0-9.-]+\.[a-z]{2,}\/[^"'`\s]*\.(?:png|jpe?g|gif|webp|svg|mp3|ogg|wav|m4a|aac|mp4|webm)\b/gi, level: 'warn',
    msg: 'Uses pictures / audio / video from outside servers; they can change after review, put them in the package' },
  { re: /\/devpreview\//g, level: 'error', msg: 'Refers to developer preview addresses (/devpreview/, code that was never reviewed); not allowed' },
];
const scriptSrcVarRe = /\.src\s*=\s*(?:[A-Za-z_$(\[]|["'`](?:https?:)?\/\/)|setAttribute\(\s*["']src["']\s*,\s*(?:[A-Za-z_$(]|["'`](?:https?:)?\/\/)/;
const libraryFile = (p) => /(^|\/)(phaser(-arcade-physics)?|pixi|three(\.module|\.core)?|howler(\.core)?|matter)(\.min)?\.m?js$/i.test(p) || p.endsWith('gamesdk.js');
// only NAMES of other platforms' SDKs (an adapter calling PokiSDK… if it exists):
// dormant on the site → warn (review.go otherSDKRefs)
const otherSDKRefs = /\badsbygoogle\b|\bPokiSDK\b|\bCrazyGames\s*\.\s*SDK\b|\bgdsdk\b|\bYaGames\b|\bcpmstar\b|\bapplixir\b|\badinplay\b|\bplaygama\b|\bwgplayer\b|\bGamePix\b|\bGameMonetize\b/gi;
const lineAt = (text, idx) => text.slice(0, idx).split('\n').length;
const extFetchRe = /(?:fetch\(|\.open\(\s*["'](?:GET|POST|PUT)["']\s*,|new WebSocket\(|io\(|EventSource\()\s*["'`]((?:https?|wss?):)?\/\/([a-z0-9.-]+\.[a-z]{2,})/gi;
const obfuscRe = /_0x[0-9a-f]{4,6}/g;

const SDK_CALLS = [
  { re: '%s\\s*\\.\\s*init\\s*\\(', key: 'init', level: 'warn', msg: 'GameSDK.init() is never called' },
  { re: '%s\\s*\\.\\s*ready\\s*\\(', key: 'ready', level: 'warn', msg: "GameSDK.ready() is never called, so the site can't tell when the game is playable" },
  { re: '%s\\s*\\.\\s*(?:gameStart|gameplayStart)\\s*\\(', key: 'gameplayStart', level: 'warn', msg: 'Neither GameSDK.gameplayStart() nor gameStart() is ever called' },
  { re: '%s\\s*\\.\\s*(?:gameplayStop|gameOver)\\s*\\(', key: 'gameplayStop', level: 'ok', msg: 'GameSDK.gameplayStop() is never called: recommended for games with menus, pause or result screens; idle games can skip it' },
  { re: '%s\\s*\\.\\s*gameOver\\s*\\(', key: 'gameOver', level: 'ok', msg: 'GameSDK.gameOver() is never called: recommended when rounds end; games without an end can skip it' },
  { re: '%s\\s*\\.\\s*on\\(\\s*["\']pause["\']|onPause\\s*:', key: 'pause', level: 'warn', msg: "No pause handler (GameSDK.on('pause')): the game keeps running when hidden" },
  { re: '%s\\s*\\.\\s*on\\(\\s*["\']mute["\']|onMute\\s*:|%s\\s*\\.\\s*isMuted', key: 'mute', level: 'warn', msg: "No mute handler (GameSDK.on('mute')): the site's mute button won't work" },
];
const sdkAliasRe = /([A-Za-z_$][\w$]*)\s*=[^=;\n]{0,120}?\bGameSDK\b/g;

const lbSubmitRe = /\.\s*leaderboard\s*\.\s*submit\s*\(/;
const lbTopRe = /\.\s*leaderboard\s*\.\s*top\s*\(/;
const lbKitRe = /\blb\.js\b|\bGameLB\s*\./;
const loginRe = /\.\s*login\s*\(/;
const mpJoinRe = /\.\s*mp\s*\.\s*join\s*\(/;
const mpLeaveRe = /\.on\(\s*["']leave["']/;
const mpCloseRe = /\.on\(\s*["']close["']/;
const viewportRe = /<meta[^>]+name\s*=\s*["']?viewport/i;
const touchRe = /touchstart|touchend|pointerdown|pointerup|onclick|["']click["']|ontouch/;
const multiWordRe = /multiplayer|多人/i;
const mpTickRe = /\.\s*mp\s*\.\s*tick\s*\(|new\s+(?:window\.|self\.|root\.)?Worker\s*\(/;
const mpPredictRe = /predict|interpolat|extrapolat|reconcil|\blerp|rollback|smooth/i;
const langSwitchRe = /\.lang\b|\blang\s*[=:]|navigator\.languages?\b|['"]zh(-CN)?['"]|\bzh\s*:|\ben\s*:/;
const cjkRe = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu;
const cjkOne = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const contactRe = /\b(?:qq|wechat|vx|telegram|whatsapp|line id)\s*[:：号]|微信|扣扣|加群|t\.me\/|discord\.gg\/|\b1[3-9]\d{9}\b|[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}|https?:\/\//i;
const alertRe = /(?:^|[^.\w$])(?:window\.)?(?:alert|confirm|prompt)\s*\(/m;

// ----- loading the package -----

/**
 * Open a folder or a .zip as a list of {name, size, read()} with the same
 * root the server uses (a single top folder holding index.html becomes the root).
 */
export function openBundle(p) {
  const abs = path.resolve(p);
  if (!fs.existsSync(abs)) throw new Error(`not found: ${abs}`);
  const st = fs.statSync(abs);
  let files, kind, packedSize;
  if (st.isDirectory()) {
    kind = 'folder';
    files = listFolder(abs).map((f) => ({ name: f.name, size: f.size, read: () => fs.readFileSync(f.full) }));
  } else {
    const ext = path.extname(abs).toLowerCase();
    if (ARCHIVE_EXT.has(ext)) {
      return { kind: 'archive', path: abs, files: [], packedSize: st.size, unsupported: true };
    }
    kind = 'zip';
    packedSize = st.size;
    const entries = readZip(fs.readFileSync(abs));
    files = [];
    for (const e of entries) {
      if (e.isDir || e.name.startsWith('__MACOSX/') || path.posix.basename(e.name) === '.DS_Store') continue;
      const norm = path.posix.normalize(e.name);
      if (norm.startsWith('../') || norm.startsWith('/') || norm === '..' || /^[a-z]:/i.test(norm)) {
        throw new Error(`illegal path in zip: ${e.name}`);
      }
      if (e.isLink) throw new Error(`symbolic links are not supported: ${e.name}`);
      if (e.encrypted) throw new Error(`encrypted zip entries are not supported: ${e.name}`);
      files.push({ name: norm, size: e.size, read: e.read });
    }
  }
  // entry: the shallowest index.html (as pkgzip.pickEntry)
  const htmls = files.filter((f) => path.posix.basename(f.name).toLowerCase() === 'index.html').map((f) => f.name)
    .sort((a, b) => (a.split('/').length - b.split('/').length) || (a < b ? -1 : a > b ? 1 : 0));
  let entry = htmls[0] || '';
  // everything inside one folder → that folder is the root
  if (entry.includes('/') && entry.split('/').length === 2) {
    const top = entry.split('/')[0];
    if (files.every((f) => f.name.startsWith(top + '/'))) {
      files = files.map((f) => ({ ...f, name: f.name.slice(top.length + 1) }));
      entry = entry.slice(top.length + 1);
    }
  }
  return { kind, path: abs, files, entry, packedSize };
}

// ----- helpers -----

function mostlyEnglish(s) {
  let latin = 0, cjk = 0;
  for (const ch of s) {
    if (/[A-Za-z]/.test(ch)) latin++;
    else if (cjkOne.test(ch)) cjk++;
  }
  return cjk === 0 || latin >= cjk * 2;
}

export function plainText(html) {
  return String(html || '').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/gi, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
}

/** Pick a meta.json text: a string, or {en, zh, …}. */
export function pickText(v, lang) {
  if (v == null) return '';
  if (typeof v === 'string') return v.trim();
  if (typeof v === 'object') {
    for (const k of [lang, '', 'en']) if (typeof v[k] === 'string' && v[k].trim()) return v[k].trim();
    for (const k of Object.keys(v)) if (typeof v[k] === 'string' && v[k].trim()) return v[k].trim();
  }
  return '';
}

function hostOf(src) {
  return src.replace(/^https?:/, '').replace(/^\/\//, '').split('/')[0];
}

function clip(s, n) { s = String(s); return s.length > n ? s.slice(0, n) + '…' : s; }

// ----- the check -----

/**
 * Validate a game folder or zip.
 * opts: { englishFirst = true, requireSDK = true, maxPackageMB, warnMB, warnFiles, update = false (a new version of an existing game) }
 * Returns { ok, errors, warnings, items: [{level, area, message}], meta, entry, files, bytes, summary }.
 */
// Engines hosted by the site at /sdk/engines/<engine>/<version>/ (index: /sdk/engines/index.json).
export const HOSTED_ENGINES = [
  [/(^|\/)phaser(-arcade-physics)?(\.min)?\.js$/i, 'Phaser', '/sdk/engines/phaser/3.90.0/phaser.min.js (Phaser 4: /sdk/engines/phaser/4.2.1/phaser.min.js)'],
  [/(^|\/)pixi(\.min)?\.m?js$/i, 'PixiJS', '/sdk/engines/pixi/8.23.0/pixi.min.js (v7: /sdk/engines/pixi/7.4.3/pixi.min.js)'],
  [/(^|\/)three(\.module|\.core)?(\.min)?\.js$/i, 'Three.js', '/sdk/engines/three/0.187.0/three.module.js through an importmap'],
  [/(^|\/)howler(\.core)?(\.min)?\.js$/i, 'howler.js', '/sdk/engines/howler/2.2.4/howler.min.js'],
  [/(^|\/)matter(\.min)?\.js$/i, 'Matter.js', '/sdk/engines/matter/0.20.0/matter.min.js'],
];

export function validateBundle(p, opts = {}) {
  const englishFirst = opts.englishFirst !== false;
  const requireSDK = opts.requireSDK !== false;
  const warnMB = opts.warnMB || LIMITS.warnMB;
  const warnFiles = opts.warnFiles || LIMITS.warnFiles;
  const items = [];
  const add = (level, area, message) => items.push({ level, area, message });
  const done = (extra = {}) => {
    const errors = items.filter((i) => i.level === 'error').length;
    const warnings = items.filter((i) => i.level === 'warn').length;
    const order = { error: 0, warn: 1, ok: 2 };
    items.sort((a, b) => order[a.level] - order[b.level]);
    return {
      ok: errors === 0, errors, warnings, items,
      summary: errors ? `FAIL: ${errors} error(s), ${warnings} warning(s) — fix the errors before submitting`
        : warnings ? `PASS with ${warnings} warning(s) — the package can be submitted; fixing warnings improves the review`
          : 'PASS: no problems found',
      ...extra,
    };
  };

  let b;
  try {
    b = openBundle(p);
  } catch (e) {
    add('error', 'package', String(e.message || e));
    return done();
  }
  if (b.unsupported) {
    add('warn', 'package', `${path.extname(b.path)} archives can't be checked locally (the site accepts zip, rar, 7z and tar.gz). Validate the unpacked folder instead.`);
    return done({ path: b.path });
  }
  const files = b.files;
  const total = files.reduce((s, f) => s + f.size, 0);
  const byName = new Map(files.map((f) => [f.name, f]));
  const fileOf = (name) => byName.get(String(name || '').replace(/^\.\//, '').replace(/^pkg:/, ''));
  const read = (f) => { try { return f.read(); } catch (e) { add('error', 'package', `can't read ${f.name}: ${e.message}`); return Buffer.alloc(0); } };

  // --- package (devplat.Check) ---
  if (!b.entry) {
    add('error', 'package', 'No index.html found (the entry page must be named index.html, at the top of the package)');
  } else if (b.entry.includes('/')) {
    add('warn', 'package', `The entry page is in a sub folder (${b.entry}); put index.html at the top of the zip`);
  } else {
    add('ok', 'package', 'Entry page: index.html');
  }
  add('ok', 'package', total >= 1 << 20 ? `${files.length} files, ${(total / (1 << 20)).toFixed(1)} MB unpacked`
    : `${files.length} files, ${Math.ceil(total / 1024)} KB unpacked`);
  if (files.length > LIMITS.maxFiles) add('error', 'package', `${files.length} files: the site refuses packages with more than ${LIMITS.maxFiles} files`);
  if (total > LIMITS.maxUnpacked) add('error', 'package', 'Over 1 GB unpacked: the site refuses it');
  const bad = files.filter((f) => BAD_EXT.has(path.posix.extname(f.name).toLowerCase())).map((f) => f.name).sort();
  if (bad.length) add('error', 'package', `Executables and server scripts are not allowed: ${bad.slice(0, 5).join(', ')}${bad.length > 5 ? ', …' : ''}`);
  const packed = b.packedSize || total;
  if (opts.maxPackageMB && packed > opts.maxPackageMB * (1 << 20)) {
    add('error', 'package', `The package is ${(packed / (1 << 20)).toFixed(1)} MB, over the site's upload limit of ${opts.maxPackageMB} MB`);
  } else if (total > warnMB * (1 << 20)) {
    add('warn', 'package', `The package is ${Math.round(total / (1 << 20))} MB, over the recommended ${warnMB} MB, and will load slowly; compress images and audio`);
  }
  if (files.length > warnFiles) add('warn', 'package', `The package has ${files.length} files, over the recommended ${warnFiles}; merge images (atlases) or remove files`);
  const htmlCount = files.filter((f) => /\.html?$/i.test(f.name)).length;
  if (htmlCount > 20) add('warn', 'package', `The package has ${htmlCount} HTML files; make sure nothing unrelated is included`);
  // a copy of an engine the site hosts at /sdk/engines/ (shared, cached for a year)
  const seenEngine = new Set();
  for (const f of files) {
    for (const [re, name, url] of HOSTED_ENGINES) {
      if (re.test(f.name) && f.size > 30 << 10 && !seenEngine.has(name)) {
        seenEngine.add(name);
        add('warn', 'package', `The package carries its own ${name} (${f.name}, ${Math.round(f.size / 1024)} KB): the site hosts it — load ${url} instead and drop the file (smaller package, one cached copy for every game)`);
      }
    }
  }

  // code files (bounded like scanCode)
  const code = [];
  let codeBytes = 0;
  for (const f of files) {
    if (!CODE_EXT.has(path.posix.extname(f.name).toLowerCase()) || f.size > 12 << 20 || codeBytes > 80 << 20) continue;
    const text = read(f).toString('utf8');
    codeBytes += text.length;
    code.push({ path: f.name, text });
  }
  const own = code.filter((c) => !c.path.toLowerCase().endsWith('gamesdk.js'));

  let html = '';
  if (b.entry) {
    html = read(fileOf(b.entry)).toString('utf8');
    let hasSDK = html.toLowerCase().includes('gamesdk');
    if (!hasSDK) hasSDK = code.some((c) => c.path.toLowerCase().endsWith('.js') && c.text.includes('GameSDK'));
    if (hasSDK) add('ok', 'sdk', 'GameSDK is integrated');
    else if (requireSDK) add('error', 'sdk', 'GameSDK is missing: add <script src="/sdk/v1/gamesdk.js"></script> to index.html and call GameSDK.init() (see get_game_sdk_template)');
    else add('warn', 'sdk', "GameSDK is missing: pause, mute, ads and statistics won't work");

    const hosts = new Set();
    for (const m of html.matchAll(scriptSrcRe)) {
      const src = m[1];
      const full = /^(https?:)?\/\//i.test(src);
      if (src.toLowerCase().includes('gamesdk')) {
        if (full) add('warn', 'sdk', `The SDK is loaded from a full address (${clip(src, 80)}); use /sdk/v1/gamesdk.js — the site serves it, whatever its domain`);
        continue;
      }
      if (full) hosts.add(hostOf(src));
    }
    if (hosts.size) add('warn', 'package', `Loads external scripts: ${[...hosts].sort().join(', ')}. They get a closer look in review and fail the offline play test; put them in the package`);
    const abs = [];
    for (const m of html.matchAll(absAssetRe)) if (!m[1].startsWith('/sdk/') && abs.length < 3) abs.push(m[1]);
    if (abs.length) add('warn', 'package', `Absolute paths starting with / (${abs.join(', ')}) break once published; use relative paths`);
    // files referenced by the page that aren't in the package
    const missing = [];
    for (const m of html.matchAll(/(?:src|href)\s*=\s*["']([^"'#?]+)/gi)) {
      const ref = m[1];
      if (/^(?:[a-z]+:|\/\/|\/|#|data:)/i.test(ref)) continue;
      const rel = path.posix.normalize(path.posix.join(path.posix.dirname(b.entry), ref));
      if (!byName.has(rel) && missing.length < 5) missing.push(ref);
    }
    if (missing.length) add('error', 'package', `index.html refers to files that are not in the package: ${missing.join(', ')}`);
  }

  // --- security (review.go securityChecks) ---
  let securityBad = false;
  const extHosts = new Set();
  let obf = 0;
  let adsLoaded = false;
  const scan = (re, files, n) => {
    const where = [], what = new Set();
    let first = '';
    for (const c of files) {
      const ms = [...c.text.matchAll(re)].slice(0, n);
      if (!ms.length) continue;
      if (!first) first = `${c.path} line ${lineAt(c.text, ms[0].index)}`;
      ms.forEach((m) => what.add(clip(m[0].trim(), 40)));
      if (where.length < 3) where.push(c.path);
    }
    if (!where.length) return null;
    return `${[...what].sort().slice(0, 4).join(', ')}; ${first}${where.length > 1 ? ' and other files' : ''}`;
  };
  for (const pt of SECURITY) {
    const found = scan(pt.re, code, 5);
    if (found) {
      add(pt.level, 'security', `${pt.msg} (${found})`);
      securityBad = securityBad || pt.level === 'error';
      if (pt.ads) adsLoaded = true;
    }
  }
  for (const pt of DYNAMIC) {
    const files = code.filter((c) => !libraryFile(c.path) && (!pt.script || scriptSrcVarRe.test(c.text)));
    const found = scan(pt.re, files, 5);
    if (found) {
      add(pt.level, 'security', `${pt.msg} (${found})`);
      securityBad = securityBad || pt.level === 'error';
    }
  }
  const refs = scan(otherSDKRefs, code.filter((c) => !c.path.endsWith('gamesdk.js')), 20);
  if (refs && !adsLoaded) {
    add('warn', 'security', `Found adapter code for other platforms (${refs}). The site never loads those SDKs, so it doesn't block publishing; we suggest removing it and using the site's GameSDK for ads`);
  }
  for (const c of code) {
    for (const m of c.text.matchAll(extFetchRe)) if (!m[2].includes('gamesdk')) extHosts.add(m[2].toLowerCase());
    obf += (c.text.match(obfuscRe) || []).length;
  }
  if (extHosts.size) add('warn', 'security', `Connects to outside servers: ${[...extHosts].sort().slice(0, 6).join(', ')} (explain anything beyond multiplayer / leaderboards; the play test is offline)`);
  if (obf > 300) add('warn', 'security', 'The code is heavily obfuscated and hard to review');
  if (!securityBad && !extHosts.size) add('ok', 'security', "No mining, redirects or other platforms' ads found");
  if (own.some((c) => alertRe.test(c.text))) add('warn', 'package', 'Uses alert / confirm / prompt: the guide asks for none (they block the page in the site frame); draw your own dialogs');

  // --- SDK calls (sdkChecks), with aliases like "var SDK = window.GameSDK" ---
  if (own.some((c) => c.text.includes('GameSDK'))) {
    const names = new Set(['GameSDK']);
    for (const c of own) for (const m of c.text.matchAll(sdkAliasRe)) names.add(m[1]);
    for (let round = 0; round < 3; round++) {
      const alts = [...names].filter((n) => n !== 'GameSDK').map((n) => n.replace(/[$]/g, '\\$'));
      if (!alts.length) break;
      const re = new RegExp(`([A-Za-z_$][\\w$]*)\\s*=[^=;\\n]{0,120}?\\b(?:${alts.join('|')})\\b`, 'g');
      const before = names.size;
      for (const c of own) for (const m of c.text.matchAll(re)) names.add(m[1]);
      if (names.size === before) break;
    }
    const who = `(?:\\b(?:${[...names].map((n) => n.replace(/[$]/g, '\\$')).sort().join('|')}))`;
    const have = [];
    for (const call of SDK_CALLS) {
      const re = new RegExp(call.re.replaceAll('%s', who));
      if (own.some((c) => re.test(c.text))) { have.push(call.key); continue; }
      const level = call.key === 'init' && requireSDK ? 'error' : call.level;
      add(level, 'sdk', call.msg);
    }
    if (have.length) add('ok', 'sdk', `SDK features used: ${have.join(', ')}`);
  }

  // --- meta.json ---
  let meta = null;
  const metaFile = fileOf(path.posix.join(path.posix.dirname(b.entry || 'index.html'), 'meta.json').replace(/^\.\//, ''));
  if (metaFile) {
    try {
      meta = JSON.parse(read(metaFile).toString('utf8').replace(/^﻿/, ''));
      if (!meta || typeof meta !== 'object' || Array.isArray(meta)) throw new Error('not an object');
    } catch (e) {
      add('error', 'meta', `meta.json is not valid JSON (${e.message}); the site would ignore it`);
      meta = null;
    }
  } else {
    add('warn', 'meta', 'No meta.json: pass title, description, instructions, category and cover to submit_game_for_review (or add meta.json, see get_game_sdk_template)');
  }

  // --- features (featureChecks) ---
  const any = (re) => own.some((c) => re.test(c.text));
  const lb = any(lbSubmitRe), lbAny = lb || any(lbTopRe), lbKit = any(lbKitRe) || /\blb\.js\b/.test(html), login = any(loginRe);
  const mp = any(mpJoinRe);
  if (lb) add('ok', 'sdk', 'Uses leaderboards (GameSDK.leaderboard)');
  if (lbAny && !lbKit && !login) {
    add('warn', 'sdk', 'Uses leaderboards but never asks guests to log in: when submit / top return r.guest, show "Log in to get on the leaderboard" and call GameSDK.login(), or use the official /sdk/v1/lb.js');
  }
  // the live score (scorelive.go): required for a new game that ranks a score
  const metaText = metaFile && meta ? [{ path: 'meta.json', text: JSON.stringify(meta) }] : [];
  const live = scoreFinding(scanScore([...code, ...metaText], files.some((f) => weakFile(f.name, f.size))), { update: opts.update === true });
  if (live) add(live.level, 'sdk', live.message);
  const tagText = [meta?.category, ...(Array.isArray(meta?.tags) ? meta.tags : [])].filter(Boolean).join(' ');
  if (mp && !any(mpLeaveRe) && !any(mpCloseRe)) add('warn', 'sdk', "Uses multiplayer (GameSDK.mp) but doesn't handle a player leaving (room.on('leave') / 'close')");
  else if (mp) add('ok', 'sdk', 'Uses multiplayer (GameSDK.mp) and handles players leaving');
  else if (multiWordRe.test(tagText)) add('warn', 'sdk', 'Marked as multiplayer, but the code never uses GameSDK.mp (fine for same-screen two-player games)');
  if (mp && !any(mpTickRe)) add('warn', 'sdk', "Latency: the host's game isn't driven by GameSDK.mp.tick (or a Web Worker timer); it freezes for everyone when the host's page is hidden (fine for turn-based games)");
  if (mp && !any(mpPredictRe)) add('warn', 'sdk', 'Latency: no prediction or interpolation found (predict / interpolate / lerp / smooth); test with ?gamesdk_lag=300 (fine for turn-based games)');
  const mobile = meta?.mobile === true;
  if (b.entry && !viewportRe.test(html)) {
    add(mobile ? 'warn' : 'ok', 'package', mobile ? 'Says it works on phones, but index.html has no <meta name="viewport">; it may show tiny on phones'
      : 'No <meta name="viewport"> (add one if the game should work on phones)');
  }
  if (mobile && !any(touchRe)) add('warn', 'package', 'Says it works on phones, but no touch or click handling was found in the code');

  // --- language (langChecks, English-first sites) ---
  if (englishFirst) {
    let cjk = 0, switched = false;
    for (const c of own) {
      const base = path.posix.basename(c.path).toLowerCase();
      if (base === 'lb.js') continue;
      cjk += (c.text.match(cjkRe) || []).length;
      switched = switched || langSwitchRe.test(c.text);
    }
    if (cjk >= 30 && !switched) {
      add('warn', 'info', `The game has Chinese text (${cjk} characters) but no language switching was found: English visitors would see Chinese. Switch with the lang from GameSDK.init() (?lang=en / ?lang=zh to test)`);
    } else if (cjk >= 30) add('ok', 'info', 'The game has Chinese text and switches language');
  }

  // --- listing (meta.json → what submit needs; infoChecks) ---
  const listing = { title: '', description: '', instructions: '', category: '', cover: '', screenshots: [], tags: [] };
  if (meta) {
    const titleEn = pickText(meta.title, 'en'), titleZh = typeof meta.title === 'object' ? pickText(meta.title?.zh, 'zh') : '';
    const descEn = pickText(meta.description, 'en');
    const instr = pickText(meta.instructions ?? meta.controls, 'en');
    Object.assign(listing, { title: titleEn, description: descEn, instructions: instr, category: String(meta.category || ''),
      tags: Array.isArray(meta.tags) ? meta.tags : [] });
    if (!titleEn) add('warn', 'meta', 'meta.json has no title (required: pass title to submit_game_for_review)');
    else if (englishFirst && !mostlyEnglish(titleEn)) add('warn', 'meta', `The title "${clip(titleEn, 40)}" isn't English: the site is English-first, write {"en": "…", "zh": "…"}`);
    else add('ok', 'meta', `Title: ${clip(titleEn, 60)}`);
    const descLen = [...plainText(descEn)].length;
    if (descLen < 20) add('warn', 'meta', `The description is ${descLen ? 'too short (' + descLen + ' characters, at least 20)' : 'missing'} (required: at least 20 characters, 60+ recommended)`);
    else if (englishFirst && !mostlyEnglish(plainText(descEn))) add('warn', 'meta', 'The description isn\'t English: the site is English-first, write {"en": "…", "zh": "…"}');
    else if (descLen < 60) add('warn', 'meta', `The description is short (${descLen} characters); explain the goal, how to play and what is special`);
    else add('ok', 'meta', `Description: ${descLen} characters`);
    if (typeof meta.title !== 'object' || !titleZh || typeof meta.description !== 'object' || !pickText(meta.description?.zh, 'zh')) {
      add('warn', 'meta', 'No Chinese title / description: add "zh" to title and description in meta.json so Chinese pages show your game in Chinese');
    }
    if (!instr) add('warn', 'meta', 'No controls / how-to-play text (meta.json "instructions")');
    if (!listing.category) add('warn', 'meta', 'No category in meta.json (required: pass category to submit_game_for_review; see list_categories)');
    if (!listing.tags.length) add('warn', 'meta', 'No tags');
    const desc = plainText(descEn) + '\n' + instr;
    const contact = desc.match(contactRe);
    if (contact) add('warn', 'content', `The texts contain contact details or links (${clip(contact[0], 40)}); promotion is not allowed`);
    if (meta.orientation && !['landscape', 'portrait', 'any'].includes(meta.orientation)) add('warn', 'meta', `orientation must be landscape, portrait or any (got ${meta.orientation})`);
  }

  // --- images: cover (16:9, ≥1280×720), screenshots, optional icon ---
  let cover = meta ? String(meta.thumbnail || meta.cover || '') : '';
  if (!cover) {
    const guess = ['cover.png', 'cover.jpg', 'cover.jpeg', 'cover.webp'].find((n) => byName.has(n));
    if (guess) { cover = guess; add('ok', 'image', `Using ${guess} as the cover (meta.json has no "cover")`); }
  }
  listing.cover = cover;
  if (!cover) {
    add('warn', 'image', 'No cover image (required): add a 1280×720 cover.png and "cover": "cover.png" in meta.json');
  } else if (/^https?:\/\//.test(cover)) {
    add('ok', 'image', 'Cover is an outside URL (checked by the site)');
  } else {
    const f = fileOf(cover);
    const sz = f ? imageSize(read(f)) : null;
    if (!f) add('error', 'image', `The cover "${cover}" is not in the package`);
    else if (!sz || sz.type === 'svg') {
      add(sz ? 'warn' : 'error', 'image', sz ? 'The cover is an SVG; use a 1280×720 JPG / PNG / WebP' : `The cover "${cover}" can't be opened (not an image)`);
    } else if (sz.width < 1280 || sz.height < 720) add('warn', 'image', `The cover is small (${sz.width}×${sz.height}); use at least 1280×720`);
    else if (Math.abs(sz.width / sz.height - 16 / 9) > 0.05) add('warn', 'image', `The cover is ${sz.width}×${sz.height}; use 16:9 (e.g. 1280×720)`);
    else add('ok', 'image', `Cover ${sz.width}×${sz.height}`);
  }
  const shots = Array.isArray(meta?.screenshots) ? meta.screenshots : [];
  listing.screenshots = shots;
  if (!shots.length) add('warn', 'image', 'No screenshots (meta.json "screenshots"); 2–4 screenshots help the listing');
  for (const s of shots) {
    if (/^https?:\/\//.test(s)) continue;
    const f = fileOf(s);
    if (!f || !imageSize(read(f))) add('warn', 'image', `A screenshot can't be opened: ${clip(s, 80)}`);
  }
  const icon = meta?.icon || (byName.has('icon.png') ? 'icon.png' : '');
  if (icon) {
    const f = fileOf(icon);
    const sz = f ? imageSize(read(f)) : null;
    if (!sz) add('warn', 'image', `The icon "${icon}" can't be opened`);
    else if (sz.type !== 'svg' && (sz.width !== sz.height || sz.width < 256)) add('warn', 'image', `The icon is ${sz.width}×${sz.height}; use a square image of at least 512×512`);
    else add('ok', 'image', `Icon ${sz.width}×${sz.height}`);
  }
  if (meta?.video && !/^https?:\/\//.test(meta.video) && !fileOf(meta.video)) add('warn', 'image', `The preview video "${meta.video}" is not in the package`);

  return done({ path: b.path, kind: b.kind, entry: b.entry, files: files.length, bytes: total, meta, listing });
}

/** Render a result as a short text report (for people and AIs). */
export function formatReport(r) {
  const mark = { error: '✗ ERROR', warn: '! WARN ', ok: '✓ OK   ' };
  const lines = [r.summary];
  if (r.path) lines.push(`Package: ${r.path}${r.entry ? ` (entry ${r.entry}, ${r.files} files)` : ''}`);
  for (const i of r.items) lines.push(`${mark[i.level]} [${i.area}] ${i.message}`);
  return lines.join('\n');
}
