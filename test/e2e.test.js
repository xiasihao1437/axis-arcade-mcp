// End-to-end against a real site (a throwaway local server, never production):
//   AXIS_E2E_SITE=http://127.0.0.1:8502 AXIS_E2E_KEY_FILE=/path/key.txt \
//   [AXIS_E2E_ADMIN=http://127.0.0.1:8501 AXIS_E2E_ADMIN_TOKEN_FILE=/path/token.txt] node --test test/e2e.test.js
// Spawns the stdio server (bin/) and drives it with the official MCP client:
// template → a tiny game → validate → submit → status, a bad bundle, and
// (with an admin token) reject → fix list → resubmit as version 2.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { tmpDir, makeFolder, BAD_BUNDLE } from './helpers.js';

const SITE = process.env.AXIS_E2E_SITE;
const KEY = process.env.AXIS_E2E_KEY_FILE ? fs.readFileSync(process.env.AXIS_E2E_KEY_FILE, 'utf8').trim() : '';
const skip = !SITE || !KEY ? 'set AXIS_E2E_SITE and AXIS_E2E_KEY_FILE to run' : (/xykao\.com/.test(SITE) ? 'never against production' : false);
const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'axis-arcade-mcp.js');

test('e2e: template → tiny game → validate → submit → status', { skip, timeout: 600000 }, async (t) => {
  let stderr = '';
  const transport = new StdioClientTransport({ command: process.execPath, args: [BIN], env: { ...process.env, AXIS_SITE: SITE, AXIS_API_KEY: KEY }, stderr: 'pipe' });
  transport.stderr.on('data', (d) => { stderr += d; });
  const client = new Client({ name: 'e2e', version: '1' });
  await client.connect(transport);
  t.after(() => client.close());
  const call = async (name, args = {}) => {
    const r = await client.callTool({ name, arguments: args }, undefined, { timeout: 300000 });
    const text = r.content.map((x) => x.text).join('');
    let data; try { data = JSON.parse(text); } catch { data = null; }
    console.log(`\n### ${name} ${JSON.stringify(args).slice(0, 160)}\n${r.isError ? '(isError) ' : ''}${text.slice(0, 1500)}${text.length > 1500 ? '\n…' : ''}`);
    return { isError: !!r.isError, text, data };
  };

  const tools = (await client.listTools()).tools.map((x) => x.name);
  assert.ok(tools.includes('submit_game_for_review'));

  // 1. template from the site (guide fetched from /sdk/v1/README.md)
  const work = tmpDir('e2e-');
  const tpl = path.join(work, 'template');
  const r1 = await call('get_game_sdk_template', { write_to: tpl });
  assert.equal(r1.isError, false);
  assert.match(r1.text, /Integration Standard \(GameSDK v1/, 'guide comes from the site');

  // 2. "the AI writes a tiny game": a new game in its own folder, reusing the template's cover
  const game = path.join(work, 'comet-catch');
  fs.mkdirSync(game, { recursive: true });
  makeFolder({
    'index.html': `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Comet Catch</title><style>html,body{margin:0;height:100%;background:#111a3a;color:#fff;font-family:sans-serif;overflow:hidden}
#c{width:100vw;height:100vh;display:block}#ui{position:fixed;inset:0;display:grid;place-items:center}button{font-size:20px;padding:10px 26px;border-radius:99px;border:0}</style>
<script src="/sdk/v1/gamesdk.js"></script></head><body><canvas id="c"></canvas><div id="ui"><button id="go">Play</button></div><script src="game.js"></script></body></html>`,
    'game.js': `(function(){var T={en:{play:'Play',again:'Again'},zh:{play:'开始',again:'再来'}},t=T.en,c=document.getElementById('c'),x=c.getContext('2d'),ui=document.getElementById('ui'),b=document.getElementById('go');
var W,H,comet,score=0,left=0,playing=false,paused=false,muted=false;function fit(){W=c.width=innerWidth;H=c.height=innerHeight}addEventListener('resize',fit);fit();
function spawn(){comet={x:40+Math.random()*(W-80),y:40+Math.random()*(H-80),r:30}}
GameSDK.on('pause',function(){paused=true});GameSDK.on('resume',function(){paused=false});GameSDK.on('mute',function(){muted=true});GameSDK.on('unmute',function(){muted=false});
c.addEventListener('pointerdown',function(e){if(!playing||paused)return;if(Math.hypot(e.clientX-comet.x,e.clientY-comet.y)<comet.r*1.5){score++;spawn()}});
function start(){score=0;left=20;playing=true;ui.style.display='none';spawn();GameSDK.gameStart()}
function end(){playing=false;GameSDK.gameOver({score:score});GameSDK.leaderboard.submit(score).then(function(r){if(r&&r.guest)b.textContent=t.again+' (log in to rank)'});b.textContent=t.again+' · '+score;ui.style.display='grid';GameSDK.requestAd('midgame')}
b.addEventListener('click',function(){if(/log in/.test(b.textContent))GameSDK.login();start()});
var last=0;function loop(n){var dt=Math.min(.05,(n-last)/1000||0);last=n;if(playing&&!paused){left-=dt;if(left<=0)end()}
x.fillStyle='#111a3a';x.fillRect(0,0,W,H);if(playing){x.fillStyle='#ffd54a';x.beginPath();x.arc(comet.x,comet.y,comet.r,0,7);x.fill();x.fillStyle='#fff';x.font='20px sans-serif';x.fillText(score+'  '+Math.ceil(left)+'s',12,28)}requestAnimationFrame(loop)}
GameSDK.init().then(function(i){t=T[i.lang]||T.en;muted=i.muted;b.textContent=t.play;GameSDK.ready();requestAnimationFrame(loop)})})();`,
    'meta.json': JSON.stringify({
      title: { en: 'Comet Catch', zh: '抓彗星' },
      description: { en: '<p>Tap the comets before they fade away. You have twenty seconds to catch as many as you can and climb the leaderboard.</p>', zh: '<p>在彗星消失前点中它们，二十秒内抓得越多越好，冲上排行榜！</p>' },
      instructions: { en: 'Tap or click the comet.\nCatch as many as you can in 20 seconds.', zh: '点击彗星。\n20 秒内抓得越多越好。' },
      category: 'Casual', tags: ['arcade', 'clicker'], engine: 'HTML5', mobile: true, orientation: 'any', width: 16, height: 9, cover: 'cover.png',
    }),
  }, game);
  fs.copyFileSync(path.join(tpl, 'cover.png'), path.join(game, 'cover.png'));

  // 3. validate
  const v = await call('validate_game_bundle', { path: game });
  assert.match(v.text, /^PASS/, v.text);

  // 4. bad bundle: errors locally, and submit refuses without contacting the site
  const bad = makeFolder(BAD_BUNDLE);
  const vb = await call('validate_game_bundle', { path: bad });
  assert.match(vb.text, /^FAIL/);
  const sb = await call('submit_game_for_review', { path: bad });
  assert.equal(sb.isError, true);
  assert.equal(sb.data.stage, 'validate');

  // 5. categories + account (pass-throughs)
  const cats = await call('list_categories');
  assert.ok(Array.isArray(cats.data.categories));
  const acct = await call('get_account');
  assert.equal(acct.data.developer.status, 'active');

  // 6. submit and wait for the automatic review
  const s = await call('submit_game_for_review', { path: game, tags: ['arcade', 'casual'], wait_seconds: 120 });
  assert.equal(s.isError, false, s.text);
  assert.ok(s.data.game_id > 0);
  assert.equal(s.data.version, 1);
  assert.ok(['pending', 'approved'].includes(s.data.status), 'status ' + s.data.status);

  // 7. status
  const st = await call('check_review_status', { game_id: s.data.game_id });
  assert.equal(st.data.status, s.data.status);
  assert.equal(st.data.title, 'Comet Catch');

  // 8. (with an admin token) the site rejects it → fix list → resubmit as version 2
  const admin = process.env.AXIS_E2E_ADMIN, tokFile = process.env.AXIS_E2E_ADMIN_TOKEN_FILE;
  if (admin && tokFile && st.data.status === 'pending') {
    const tok = fs.readFileSync(tokFile, 'utf8').trim();
    const list = await (await fetch(`${admin}/api/admin/sites/1/dev/versions?status=pending`, { headers: { Authorization: 'Bearer ' + tok } })).json();
    const ver = (list.items || []).find((x) => x.title === 'Comet Catch' || x.dev_game_id === s.data.game_id);
    assert.ok(ver, 'pending version found in the admin list: ' + JSON.stringify(list).slice(0, 300));
    const rej = await fetch(`${admin}/api/admin/sites/1/dev/versions/${ver.id}/reject`, { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify({ note: 'Please add at least two screenshots and make the comets fade out.' }) });
    assert.equal(rej.status, 200, await rej.text());
    const rs = await call('check_review_status', { game_id: s.data.game_id });
    assert.equal(rs.data.status, 'rejected');
    assert.match(rs.data.fix_list[0].message, /screenshots/);
    // the AI "fixes" it: two screenshots
    fs.copyFileSync(path.join(tpl, 'cover.png'), path.join(game, 'shot1.png'));
    fs.copyFileSync(path.join(tpl, 'cover.png'), path.join(game, 'shot2.png'));
    const again = await call('submit_game_for_review', { path: game, game_id: s.data.game_id, screenshots: ['shot1.png', 'shot2.png'], changelog: 'Added screenshots; comets fade out.', wait_seconds: 120 });
    assert.equal(again.isError, false, again.text);
    assert.equal(again.data.version, 2);
    assert.ok(['pending', 'approved'].includes(again.data.status));
  }
  assert.ok(!stderr.includes(KEY), 'the key never appears in the server log');
  console.log('\n### server stderr\n' + stderr);
});
