// The game template and the SDK rules. The template is bundled (templates/starter
// + generated cover / icon); the site's own example and integration guide are
// fetched from AXIS_SITE when reachable, with the bundled copy as fallback.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { placeholderArt } from './image.js';
import { readZip } from './zip.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const TEMPLATE_DIR = path.join(HERE, '..', 'templates', 'starter');

export const RULES_SUMMARY = `# GameSDK rules (summary, bundled with axis-arcade-mcp)

The full, current guide is at <site>/sdk/v1/README.md (get_game_sdk_template with guide "full").

## Package
- index.html at the top of the zip (or inside the package's only folder); relative paths everywhere (js/game.js, never /js/game.js).
- Front-end only: no .exe .dll .bat .cmd .sh .php .py .jsp .asp .msi .apk .so.
- Recommended at most 50 MB and 1500 files (warnings above); hard limits 10,000 files / 1 GB unpacked and the site's upload limit.
- Engines: load the site-hosted builds instead of bundling them (one shared, year-cached copy; list with sizes and SRI at /sdk/engines/index.json):
  <script src="/sdk/engines/phaser/3.90.0/phaser.min.js"></script> (Phaser 4: /sdk/engines/phaser/4.2.1/), /sdk/engines/pixi/8.23.0/pixi.min.js (v7: 7.4.3),
  /sdk/engines/howler/2.2.4/howler.min.js, /sdk/engines/matter/0.20.0/matter.min.js; Three.js is ES modules only — use an importmap:
  {"imports":{"three":"/sdk/engines/three/0.187.0/three.module.js","three/addons/":"/sdk/engines/three/0.187.0/addons/"}} (addons: OrbitControls, GLTFLoader, BufferGeometryUtils, SkeletonUtils).
  Other libraries go in the package; external scripts from other hosts get a closer look and the review's play test is offline.
- Runs in an iframe: fit any window size (listen to resize), support mouse and touch, no alert / confirm, no pop-ups, no links to other sites.
- meta.json (optional, pre-fills the listing): title / description / instructions as "text" or {"en","zh"}, category, tags, engine, mobile, orientation (landscape|portrait|any), width/height ratio, cover (16:9, 1280×720), screenshots, video.
- English-first sites (www.xykao.com): title and description must be English (Chinese goes in "zh"); the game's own text should switch language with the lang from GameSDK.init().

## SDK (required parts)
- <script src="/sdk/v1/gamesdk.js"></script> in index.html before the game code — exactly this address.
- GameSDK.init() first (→ {lang, muted, inSite, device, country}); GameSDK.ready() when loaded.
- GameSDK.gameStart() when a round starts, GameSDK.gameOver({score}) when it ends; gameplayStop()/gameplayStart() around menus and pause screens.
- GameSDK.score(currentTotal) on EVERY score change during a round — required when the main board ranks a score (higher is better); a new game without it is rejected. Report 0 at the start, the running total (not the points just added) in the same unit as the main board, and finish with the same number as gameOver({ score }). The SDK throttles and drops repeats: calling it every frame is fine. It drives "12 more to pass #3" on the page.
  function setScore(n) { score = n; GameSDK.score(n); }   // the one place where the score changes
  Not needed: no leaderboard, or a main board of times (asc) / totals (sum); /sdk/v1/kit.js games report game.score by themselves. No score during a round (a board game's result, a value only known at the end): declare GameSDK.leaderboard.auto({ …, live: false }), or "leaderboards": { "live": false } in meta.json, or submit(value, { live: false }) — never report made-up numbers.
- GameSDK.on('pause'|'resume'|'mute'|'unmute', fn): stop the game and sound when the site asks.
- Leaderboards (only through the SDK, never your own server): GameSDK.leaderboard.auto({ … }) once at start (or "leaderboards" in meta.json) and end every round with GameSDK.gameOver({ score, level, won, time, distance, mode }) — pass an object (a bare number only counts as the score, the other boards stay empty); show the boards with the official /sdk/v1/lb.js (GameLB.setup({ button, result })), which also asks guests to log in.
- Ads (only through the SDK): GameSDK.showInterstitial() at natural breaks; a rewarded button only when GameSDK.adsAvailable('rewarded') resolves true, reward only when GameSDK.showRewarded() resolves 'completed'; the game must go on whatever happens. No other ad networks or analytics scripts.
- Saves: GameSDK.data.getItem / setItem (strings).
- Multiplayer (only through GameSDK.mp, never Firebase / Photon / socket.io / your own WebSocket server): easiest is the official lobby /sdk/v1/lobby.js (GameLobby.setup({ max, onStart(room, info) }), GameLobby.open()). Own lobby: GameSDK.mp.join(...) with .catch showing e.text, GameSDK.mp.invited() at start, room.send / room.on('message', (from, data) => …) (there is no room.broadcast), room.isHost() is a function, handle room.on('leave'/'close'), host simulation in GameSDK.mp.tick, predict on guests, test with ?gamesdk_lag=300.
- Let the platform do the shared parts: pause / mute (site buttons → events), loading progress (GameSDK.loading), language (lang from init + 'lang' event), leaderboard panel (lb.js), invites and room links (lobby.js / mp.inviteLink), log-in (GameSDK.login). Don't build your own versions.

## Store texts
- Title: the game's own name, 2–40 characters; no keyword lists, no "Free Online Game", no bracketed suffixes like "(Multiplayer)", no emoji or ALL CAPS.
- Description: 2–3 short paragraphs — goal, how a round plays, what is special. Facts only: no "best game ever", no links, contact details, prices or other platforms.
- How to play: one step per line, the real keys / taps.
- Tags: 3–10 lowercase genre / mechanic words from list_tags.
- English + Chinese is recommended, not required; a translation must be natural and say the same thing. The site polishes and translates the texts players see.

## Review
Automatic review first (package, security — mining / top.location / other platforms' ad SDKs are rejected —, SDK use, listing, content rules, optional headless play test and AI review), then a person confirms. Rejections come with reasons: read them with check_review_status, fix, and submit again.

## Testing locally
?lang=zh / ?lang=en switches the language, ?gamesdk_debug=1 logs SDK calls, ?gamesdk_ad=shown simulates an ad. Check 844×390 and 390×844 (phone sideways / upright): nothing may be cut off.
`;

/** Bundled template files: [{name, data}]. Cover 1280×720 and icon 512×512 are drawn here. */
export function bundledTemplate() {
  const files = [];
  for (const name of fs.readdirSync(TEMPLATE_DIR).sort()) {
    files.push({ name, data: fs.readFileSync(path.join(TEMPLATE_DIR, name)) });
  }
  files.push({ name: 'cover.png', data: placeholderArt(1280, 720) });
  files.push({ name: 'icon.png', data: placeholderArt(512, 512, { seed: 3 }) });
  return files;
}

/** The site's own example game (example.zip), or null. */
export async function siteExample(client) {
  try {
    const zip = await client.get('/sdk/v1/example.zip');
    return readZip(zip).filter((e) => !e.isDir).map((e) => ({ name: e.name, data: e.read() }));
  } catch {
    return null;
  }
}

/** The site's integration guide (Markdown) in lang, or null. */
export async function siteGuide(client, lang = 'en') {
  try {
    const b = await client.get('/sdk/v1/README.md?lang=' + (lang === 'zh' ? 'zh' : 'en'));
    const text = b.toString('utf8');
    return text.includes('GameSDK') ? text : null;
  } catch {
    return null;
  }
}

/** Write files into dir (created if needed); refuses to overwrite unless overwrite. */
export function writeFiles(dir, files, { overwrite = false } = {}) {
  const abs = path.resolve(dir);
  fs.mkdirSync(abs, { recursive: true });
  const existing = files.filter((f) => fs.existsSync(path.join(abs, f.name)));
  if (existing.length && !overwrite) {
    throw new Error(`${abs} already has ${existing.map((f) => f.name).join(', ')}; pass overwrite: true or choose an empty folder`);
  }
  for (const f of files) {
    const target = path.join(abs, f.name);
    if (!target.startsWith(abs + path.sep)) throw new Error('bad file name ' + f.name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, f.data);
  }
  return abs;
}

export function isText(name) {
  return /\.(html?|js|mjs|css|json|md|txt|svg)$/i.test(name);
}
