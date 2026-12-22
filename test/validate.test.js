import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { validateBundle, formatReport } from '../src/validate.js';
import { bundledTemplate, writeFiles } from '../src/template.js';
import { zipFolder, createZip } from '../src/zip.js';
import { tmpDir, makeFolder, BAD_BUNDLE } from './helpers.js';

const has = (r, level, re) => r.items.some((i) => i.level === level && re.test(i.message));

test('the bundled template passes with no errors', () => {
  const dir = writeFiles(path.join(tmpDir(), 'tpl'), bundledTemplate());
  const r = validateBundle(dir);
  assert.equal(r.errors, 0, formatReport(r));
  assert.ok(has(r, 'ok', /Cover 1280×720/));
  assert.ok(has(r, 'ok', /SDK features used: init, ready, gameplayStart, gameplayStop, gameOver, pause, mute/));
  assert.ok(has(r, 'ok', /Uses leaderboards/));
  assert.ok(!has(r, 'warn', /never asks guests to log in/));
  assert.equal(r.listing.title, 'Star Dodger');
});

test('the template also passes as a zip with a single top folder', () => {
  const dir = writeFiles(path.join(tmpDir(), 'my-game'), bundledTemplate());
  const files = fs.readdirSync(dir).map((n) => ({ name: 'my-game/' + n, data: fs.readFileSync(path.join(dir, n)) }));
  const zip = path.join(tmpDir(), 'g.zip');
  fs.writeFileSync(zip, createZip(files));
  const r = validateBundle(zip);
  assert.equal(r.entry, 'index.html');
  assert.equal(r.errors, 0, formatReport(r));
});

test('a bad bundle gets every expected error and warning', () => {
  const r = validateBundle(makeFolder(BAD_BUNDLE));
  const text = formatReport(r);
  assert.equal(r.ok, false);
  assert.ok(has(r, 'error', /Executables and server scripts.*server\.php/), text);
  assert.ok(has(r, 'error', /GameSDK is missing/), text);
  assert.ok(has(r, 'error', /crypto-mining/i), text);
  assert.ok(has(r, 'error', /top\.location/), text);
  assert.ok(has(r, 'error', /another platform's ads.*main\.js line 3/), text);
  assert.ok(has(r, 'error', /refers to files that are not in the package: missing\.js/), text);
  assert.ok(has(r, 'warn', /external scripts: cdn\.example\.com/), text);
  assert.ok(has(r, 'warn', /Absolute paths starting with \/.*\/js\/main\.js/), text);
  assert.ok(has(r, 'warn', /cookies/), text);
  assert.ok(has(r, 'warn', /outside servers: api\.tracker\.example/), text);
  assert.ok(has(r, 'warn', /alert/), text);
  assert.ok(has(r, 'warn', /title .* isn't English/), text);
  assert.ok(has(r, 'warn', /description is too short/), text);
  assert.ok(has(r, 'warn', /cover is an SVG/), text);
  assert.ok(has(r, 'warn', /No category/), text);
  assert.ok(r.items.findIndex((i) => i.level !== 'error') > r.items.findLastIndex((i) => i.level === 'error'), 'errors come first');
});

test('missing index.html and a broken meta.json', () => {
  const r = validateBundle(makeFolder({ 'main.html': '<p>hi</p>', 'meta.json': '{oops' }));
  assert.ok(has(r, 'error', /No index\.html/));
});

test('SDK aliases count as calls; missing pause / mute are warnings', () => {
  const r = validateBundle(makeFolder({
    'index.html': '<meta name="viewport" content="width=device-width"><script src="/sdk/v1/gamesdk.js"></script><script src="g.js"></script>',
    'g.js': 'var SDK = window.GameSDK; SDK.init().then(function(){ SDK.ready(); }); function go(){ SDK.gameStart(); }',
  }));
  assert.equal(r.errors, 0, formatReport(r));
  assert.ok(has(r, 'ok', /SDK features used: init, ready, gameplayStart/));
  assert.ok(has(r, 'warn', /No pause handler/));
  assert.ok(has(r, 'warn', /No mute handler/));
  assert.ok(has(r, 'warn', /No meta\.json/));
});

test('an SDK loaded from a full address, multiplayer without leave / tick / prediction', () => {
  const r = validateBundle(makeFolder({
    'index.html': '<script src="https://www.xykao.com/sdk/v1/gamesdk.js"></script><script src="g.js"></script>',
    'g.js': 'GameSDK.init(); GameSDK.ready(); GameSDK.on("pause",p); GameSDK.on("mute",m); GameSDK.gameStart(); GameSDK.mp.join({max:2}).then(r=>r.send(1)); GameSDK.leaderboard.top();',
  }));
  assert.ok(has(r, 'warn', /full address/));
  assert.ok(has(r, 'warn', /doesn't handle a player leaving/));
  assert.ok(has(r, 'warn', /mp\.tick/));
  assert.ok(has(r, 'warn', /prediction or interpolation/));
  assert.ok(has(r, 'warn', /never asks guests to log in/));
});

test('Chinese-only game text on an English-first site', () => {
  const zh = '这是一个非常好玩的中文游戏，你需要躲避所有的陨石并且获得最高的分数才能赢得比赛';
  const files = { 'index.html': '<script src="/sdk/v1/gamesdk.js"></script><script src="g.js"></script>', 'g.js': `GameSDK.init(); var s = "${zh}";` };
  assert.ok(has(validateBundle(makeFolder(files)), 'warn', /Chinese text/));
  assert.ok(!has(validateBundle(makeFolder(files), { englishFirst: false }), 'warn', /Chinese text/));
});

test('size limit and folder zipping', () => {
  const dir = makeFolder({ 'index.html': '<script src="/sdk/v1/gamesdk.js"></script>', 'data.bin': Buffer.alloc(3 << 20, 7) });
  const r = validateBundle(dir, { maxPackageMB: 1 });
  // a folder is measured unpacked
  assert.ok(has(r, 'error', /over the site's upload limit of 1 MB/), formatReport(r));
  const { buffer, files } = zipFolder(dir);
  assert.equal(files, 2);
  assert.ok(buffer.length < 1 << 20, 'zeros compress');
});

test('unsupported archives are passed on with a warning', () => {
  const p = path.join(tmpDir(), 'game.rar');
  fs.writeFileSync(p, 'Rar!');
  const r = validateBundle(p);
  assert.equal(r.errors, 0);
  assert.ok(has(r, 'warn', /can't be checked locally/));
});

test('a missing path is an error, not a crash', () => {
  const r = validateBundle('/definitely/not/here');
  assert.equal(r.ok, false);
  assert.ok(has(r, 'error', /not found/));
});

test('a dormant multi-platform adapter is a warning with its line, loading another SDK an error', () => {
  const adapter = "function ad(){\n  if (window.PokiSDK) PokiSDK.commercialBreak();\n  else if (window.CrazyGames && CrazyGames.SDK) CrazyGames.SDK.ad.requestAd('midgame');\n}\n";
  const r = validateBundle(makeFolder({ 'g/index.html': '<!doctype html><script src="sdk.js"></script>', 'g/sdk.js': adapter }));
  assert.ok(!has(r, 'error', /another platform/), formatReport(r));
  assert.ok(has(r, 'warn', /adapter code for other platforms.*PokiSDK.*sdk\.js line 2/), formatReport(r));
  const r2 = validateBundle(makeFolder({ 'g/index.html': '<!doctype html>\n<script src="https://game-cdn.poki.com/scripts/v2/poki-sdk.js"></script>', 'g/sdk.js': adapter }));
  assert.ok(has(r2, 'error', /another platform's ads.*index\.html line 2/), formatReport(r2));
  assert.ok(!has(r2, 'warn', /adapter code/), formatReport(r2));
});

test('a bundled copy of a hosted engine gets a hint to use /sdk/engines/', () => {
  const dir = writeFiles(path.join(tmpDir(), 'eng'), bundledTemplate());
  fs.mkdirSync(path.join(dir, 'lib'));
  fs.writeFileSync(path.join(dir, 'lib', 'phaser.min.js'), 'var Phaser={};' + ' '.repeat(40 << 10));
  const r = validateBundle(dir);
  assert.equal(r.errors, 0, formatReport(r));
  assert.ok(has(r, 'warn', /own Phaser \(lib\/phaser\.min\.js.*\/sdk\/engines\/phaser\/3\.90\.0\/phaser\.min\.js/), formatReport(r));
  assert.ok(!has(r, 'warn', /own PixiJS/));
});

test('code that can change after review is a warning, /devpreview/ an error (review.go dynamicPatterns)', () => {
  const r = validateBundle(makeFolder({
    'g/index.html': '<!doctype html><script src="a.js"></script>',
    'g/a.js': "var s=document.createElement('script'); s.src=cfg.url;\nimport(base + '/m.js');\nnavigator.serviceWorker.register('sw.js');\nimg.src='https://cdn.x.test/bg.png';",
  }));
  const text = formatReport(r);
  assert.ok(has(r, 'warn', /Injects scripts at run time/), text);
  assert.ok(has(r, 'warn', /Dynamic import/), text);
  assert.ok(has(r, 'warn', /service worker/), text);
  assert.ok(has(r, 'warn', /from outside servers/), text);
  const ok = validateBundle(makeFolder({ 'g/index.html': '<!doctype html><script src="a.js"></script>', 'g/a.js': "var s=document.createElement('script'); s.src='lv/1.js'; import('./c.js');" }));
  assert.ok(!has(ok, 'warn', /Injects scripts|Dynamic import/), formatReport(ok));
  const bad = validateBundle(makeFolder({ 'g/index.html': '<!doctype html><script src="/devpreview/1-a-b/x.js"></script>' }));
  assert.ok(has(bad, 'error', /devpreview/), formatReport(bad));
});
