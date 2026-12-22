import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../src/server.js';
import { SiteClient } from '../src/site.js';
import { tmpDir, makeFolder, BAD_BUNDLE } from './helpers.js';

async function connect(fake, { key = fake?.key } = {}) {
  const client = new SiteClient({ site: fake.site, key, fetchImpl: fake.fetchImpl });
  const server = createServer({ env: { AXIS_SITE: fake.site }, client, log: () => {} });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const c = new Client({ name: 'test', version: '1' });
  await Promise.all([server.connect(a), c.connect(b)]);
  const call = async (name, args = {}) => {
    const r = await c.callTool({ name, arguments: args });
    const text = r.content.map((x) => x.text).join('');
    let data; try { data = JSON.parse(text); } catch { data = null; }
    return { isError: !!r.isError, text, data };
  };
  return { c, call };
}

const { fakeSite } = await import('./fakesite.js');

test('lists the four main tools and the pass-throughs', async () => {
  const { c } = await connect(fakeSite());
  const names = (await c.listTools()).tools.map((t) => t.name).sort();
  assert.deepEqual(names, ['check_review_status', 'get_account', 'get_game_sdk_template', 'list_categories', 'list_tags', 'submit_game_for_review', 'validate_game_bundle']);
});

test('template: written to a folder, with the site guide (or the bundled one)', async () => {
  const fake = fakeSite();
  const { call } = await connect(fake);
  const dir = path.join(tmpDir(), 'game');
  const r = await call('get_game_sdk_template', { write_to: dir });
  assert.equal(r.isError, false, r.text);
  assert.match(r.text, /Written to/);
  assert.match(r.text, /cover\.png/);
  assert.match(r.text, /# Fake guide/);
  const again = await call('get_game_sdk_template', { write_to: dir });
  assert.equal(again.isError, true);
  assert.match(again.text, /overwrite: true/);
  const inline = await call('get_game_sdk_template', { guide: 'summary' });
  assert.match(inline.text, /## game\.js/);
  assert.match(inline.text, /GameSDK rules \(summary/);
  // unreachable site → bundled rules
  const offline = fakeSite();
  offline.fetchImpl = async () => { throw new Error('ECONNREFUSED'); };
  const o = await connect(offline);
  const r2 = await o.call('get_game_sdk_template', { source: 'site_example' });
  assert.match(r2.text, /bundled starter template \(.*not reachable\)/);
  assert.match(r2.text, /not reachable; bundled summary below/);
});

test('validate tool reports pass / errors', async () => {
  const { call } = await connect(fakeSite());
  const dir = path.join(tmpDir(), 'g');
  await call('get_game_sdk_template', { write_to: dir, guide: 'none' });
  const ok = await call('validate_game_bundle', { path: dir });
  assert.match(ok.text, /^PASS/);
  const bad = await call('validate_game_bundle', { path: makeFolder(BAD_BUNDLE) });
  assert.match(bad.text, /^FAIL/);
  assert.match(bad.text, /✗ ERROR \[security\]/);
});

test('submit: full flow, category resolved, zh texts, waits for the review', async () => {
  const fake = fakeSite();
  const { call } = await connect(fake);
  const dir = path.join(tmpDir(), 'g');
  await call('get_game_sdk_template', { write_to: dir, guide: 'none' });
  const r = await call('submit_game_for_review', { path: dir, category: 'action', title_zh: '星际躲避', wait_seconds: 5 });
  assert.equal(r.isError, false, r.text);
  assert.equal(r.data.game_id, 1);
  assert.equal(r.data.version, 1);
  assert.equal(r.data.status, 'pending');
  const names = fake.calls.map((x) => x.name);
  // update_game_info submits it (auto_submit; the sign-up agreement covers it): no submit_for_review, no confirmations asked
  assert.deepEqual(names.slice(0, 6), ['create_game', 'get_upload_url', 'get_game', 'list_categories', 'update_game_info', 'get_review_status']);
  assert.equal(fake.calls.find((x) => x.name === 'get_upload_url').args.auto_submit, false);
  const upd = fake.calls.find((x) => x.name === 'update_game_info').args;
  assert.equal(upd.confirm_terms, undefined);
  assert.equal(upd.category_id, 4);
  assert.equal(upd.i18n.zh.title, '星际躲避');
  assert.ok(fake.games.get(1).versions[0].files.includes('index.html'));
});

test('submit refuses on local errors (no confirmations needed)', async () => {
  const fake = fakeSite();
  const { call } = await connect(fake);
  const r2 = await call('submit_game_for_review', { path: makeFolder(BAD_BUNDLE) });
  assert.equal(r2.isError, true);
  assert.equal(r2.data.stage, 'validate');
  assert.equal(fake.calls.length, 0, 'nothing was sent to the site');
});

test('rejected: check_review_status returns the fix list; resubmit with game_id makes version 2', async () => {
  const fake = fakeSite({ reviewResult: 'rejected', reviewNote: 'Please remove the redirect' });
  const { call } = await connect(fake);
  const dir = path.join(tmpDir(), 'g');
  await call('get_game_sdk_template', { write_to: dir, guide: 'none' });
  const r = await call('submit_game_for_review', { path: dir, wait_seconds: 0 });
  assert.equal(r.data.status, 'reviewing');
  const s = await call('check_review_status', { game_id: r.data.game_id, wait_seconds: 10 });
  assert.equal(s.data.status, 'rejected');
  assert.equal(s.data.fix_list[0].message, 'Please remove the redirect');
  assert.ok(s.data.fix_list.some((x) => /whole page/.test(x.message)));
  assert.match(s.data.next, /same game_id/);
  const again = await call('submit_game_for_review', { path: dir, game_id: r.data.game_id, wait_seconds: 0, changelog: 'Removed the redirect' });
  assert.equal(again.data.version, 2);
  assert.equal(fake.calls.filter((x) => x.name === 'create_game').length, 1);
  const list = await call('check_review_status', {});
  assert.equal(list.data.games.length, 1);
});

test('missing / wrong key: clear message, key never echoed', async () => {
  const fake = fakeSite();
  const none = await connect(fake, { key: '' });
  const r = await none.call('check_review_status', { game_id: 1 });
  assert.equal(r.isError, true);
  assert.match(r.text, /AXIS_API_KEY is not set/);
  const wrongKey = 'gk_1_' + 'cd'.repeat(24);
  const wrong = await connect(fake, { key: wrongKey });
  const r2 = await wrong.call('list_categories');
  assert.equal(r2.isError, true);
  assert.match(r2.text, /refused the API key/);
  assert.ok(!r2.text.includes(wrongKey));
});

test('SiteClient.scrub hides keys in any message', () => {
  const k = 'gk_2_' + '0f'.repeat(24);
  const c = new SiteClient({ site: 'http://x', key: k });
  assert.equal(c.scrub(`boom ${k} and gk_9_${'aa'.repeat(10)}`), 'boom gk_*** and gk_***');
});

test('upload refuses a URL on another host', async () => {
  const c = new SiteClient({ site: 'https://www.xykao.com', key: 'k', fetchImpl: async () => { throw new Error('should not fetch'); } });
  await assert.rejects(c.upload('https://evil.example/api/dev/upload/x', Buffer.alloc(1)), /not the configured site/);
});
