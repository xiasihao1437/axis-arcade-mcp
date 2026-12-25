import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scanScore, scoreFinding, weakFile } from '../src/scorelive.js';
import { validateBundle } from '../src/validate.js';
import { bundledTemplate, writeFiles } from '../src/template.js';
import { makeFolder, tmpDir } from './helpers.js';

// the same cases as the check on the site
const cases = JSON.parse(fs.readFileSync(new URL('./score-cases.json', import.meta.url), 'utf8'));
for (const c of cases) {
  test('live score: ' + c.name, () => {
    const s = scanScore(Object.entries(c.files).map(([path, text]) => ({ path, text })), !!c.weak);
    assert.equal(scoreFinding(s)?.level || '', c.level, JSON.stringify(s));
  });
}

test('an update of a live game only gets a reminder', () => {
  const s = scanScore([{ path: 'game.js', text: 'GameSDK.gameOver({score:s})' }]);
  assert.equal(scoreFinding(s).level, 'error');
  assert.equal(scoreFinding(s, { update: true }).level, 'warn');
});

test('engine exports are recognised, physics wasm is not one', () => {
  assert.ok(weakFile('Build/game.wasm.unityweb', 1) && weakFile('Build/x.framework.js', 1) && weakFile('index.pck', 1) && weakFile('cocos-js/cc.js', 1));
  assert.ok(!weakFile('lib/rapier_bg.wasm', 1) && !weakFile('game.js', 1000));
});

test('validateBundle: blocks a new game without it, the template passes', () => {
  const files = { 'index.html': '<!doctype html><script src="/sdk/v1/gamesdk.js"></script><script src="game.js"></script>',
    'game.js': 'GameSDK.init(); GameSDK.ready(); GameSDK.gameStart(); function end(){ GameSDK.gameOver({ score: s }) }' };
  const r = validateBundle(makeFolder(files));
  assert.ok(r.items.some((i) => i.level === 'error' && /GameSDK\.score\(currentTotal\)/.test(i.message)));
  assert.ok(validateBundle(makeFolder(files), { update: true }).items.every((i) => i.level !== 'error'));
  const t = validateBundle(writeFiles(tmpDir() + '/tpl', bundledTemplate()));
  assert.ok(t.items.some((i) => i.level === 'ok' && /Reports the score while playing/.test(i.message)));
});
