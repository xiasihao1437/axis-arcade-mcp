import { createRequire } from 'node:module';
// The stdio MCP server: get_game_sdk_template, validate_game_bundle,
// submit_game_for_review, check_review_status and a few read-only pass-throughs.
// stdout carries the protocol; diagnostics go to stderr (never the API key).
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { config, SiteClient } from './site.js';
import { bundledTemplate, siteExample, siteGuide, writeFiles, isText, RULES_SUMMARY } from './template.js';
import { validateBundle, formatReport } from './validate.js';
import { submitGame, reviewStatus } from './publish.js';

export const VERSION = createRequire(import.meta.url)('../package.json').version;

const text = (s) => ({ content: [{ type: 'text', text: s }] });
const json = (v) => text(JSON.stringify(v, null, 2));
const fail = (s) => ({ content: [{ type: 'text', text: s }], isError: true });

export function createServer({ env = process.env, client, log = (m) => process.stderr.write(`[axis-arcade-mcp] ${m}\n`) } = {}) {
  const cfg = config(env);
  client = client || new SiteClient(cfg);
  const site = cfg.site;
  const server = new McpServer({ name: 'axis-arcade-mcp', version: VERSION }, {
    instructions:
      `Publish HTML5 games to ${site}. Flow: get_game_sdk_template (write_to a folder) → build the game in that folder, keeping the GameSDK calls ` +
      '→ validate_game_bundle until there are no errors → submit_game_for_review (uploads and starts the review in one call; the developer agreement accepted at sign-up covers the submission, no confirmation step) ' +
      '→ check_review_status; when rejected, fix every fix_list item and submit again with the same game_id. Use absolute paths.',
  });

  const wrap = (fn) => async (args) => {
    try {
      return await fn(args || {});
    } catch (e) {
      return fail(client.scrub ? client.scrub(e.message || String(e)) : String(e.message || e));
    }
  };

  // ---------- 1. template ----------
  server.registerTool('get_game_sdk_template', {
    title: 'Game template + SDK rules',
    description:
      `A ready HTML5 game template wired to ${site}'s GameSDK (init / ready / gameStart / score / gameOver, leaderboard.submit with guest log-in, ` +
      'pause / resume / mute, midgame + rewarded ads, saves, en / zh via ?lang=, layout that fits any window and phones sideways / upright), ' +
      'with meta.json, a 1280×720 cover and a 512×512 icon, plus the SDK rules (the site\'s current integration guide). ' +
      'Engines (Phaser 3/4, PixiJS 7/8, Three.js, howler, Matter) are hosted by the site at /sdk/engines/<engine>/<version>/ — load them from there, don\'t bundle them. ' +
      'Pass write_to (an absolute folder path) to write the files there, then change the gameplay and texts.',
    inputSchema: {
      write_to: z.string().optional().describe('Absolute folder to write the template into (created if needed)'),
      overwrite: z.boolean().optional().describe('Overwrite files already in write_to (default false)'),
      source: z.enum(['starter', 'site_example']).optional().describe('starter (default): the bundled Star Dodger template; site_example: the site\'s own minimal example.zip'),
      guide: z.enum(['full', 'summary', 'none']).optional().describe('full (default): the site\'s integration guide; summary: a short bundled version; none'),
      lang: z.enum(['en', 'zh']).optional().describe('Language of the guide (default en)'),
    },
    annotations: { readOnlyHint: false, openWorldHint: true },
  }, wrap(async (a) => {
    let files = null, from = 'bundled starter template';
    if (a.source === 'site_example') {
      files = await siteExample(client);
      if (files) from = `${site}/sdk/v1/example.zip`;
      else from = `bundled starter template (${site}/sdk/v1/example.zip was not reachable)`;
    }
    files = files || bundledTemplate();
    const out = [`# Game template (${from})`];
    if (a.write_to) {
      const dir = writeFiles(a.write_to, files, { overwrite: !!a.overwrite });
      out.push(`Written to ${dir}:`, ...files.map((f) => `- ${f.name} (${f.data.length} bytes)`),
        '', 'Next: change game.js / style.css / meta.json for your game (keep the GameSDK calls), replace cover.png with a real 1280×720 screenshot if you can, then validate_game_bundle on this folder.');
    } else {
      out.push('Files (pass write_to to write them, including the generated cover.png / icon.png):');
      for (const f of files) {
        if (isText(f.name)) out.push('', `## ${f.name}`, '```' + (f.name.split('.').pop()), f.data.toString('utf8'), '```');
        else out.push('', `## ${f.name} (binary, ${f.data.length} bytes — written with write_to)`);
      }
    }
    const mode = a.guide || 'full';
    if (mode !== 'none') {
      let guide = mode === 'full' ? await siteGuide(client, a.lang) : null;
      if (mode === 'full' && !guide) guide = `(The site's guide at ${site}/sdk/v1/README.md was not reachable; bundled summary below.)\n\n` + RULES_SUMMARY;
      out.push('', '---', '', guide || RULES_SUMMARY);
    }
    return text(out.join('\n'));
  }));

  // ---------- 2. validate ----------
  server.registerTool('validate_game_bundle', {
    title: 'Validate a game package',
    description:
      'Check a game folder or .zip locally before uploading, with the same rules as the site\'s upload check and automatic review: ' +
      'entry index.html, no executables / server scripts, GameSDK included and called (init, ready, gameStart, pause, mute), GameSDK.score() on every score change when the game ranks a score, no top.location / ' +
      'crypto miners / other platforms\' ad SDKs, external scripts, absolute paths, size and file count, cover / icon sizes, meta.json ' +
      '(title / description in en + zh, controls, category). Returns a pass / warn / error list; errors block submitting.',
    inputSchema: {
      path: z.string().describe('Absolute path of the game folder or .zip'),
      english_first: z.boolean().optional().describe('The site is English-first (default true for www.xykao.com): title / description must be English'),
      require_sdk: z.boolean().optional().describe('A missing GameSDK is an error (default true)'),
      update: z.boolean().optional().describe('true: a new version of a game that is already live (a live game that never reported its score only gets a reminder; default false = a new game)'),
      max_package_mb: z.number().optional().describe('The site\'s upload limit in MB, if known (get it from get_account on the site)'),
    },
    annotations: { readOnlyHint: true },
  }, wrap(async (a) => {
    const r = validateBundle(a.path, { englishFirst: a.english_first, requireSDK: a.require_sdk, maxPackageMB: a.max_package_mb, update: a.update === true });
    const { meta, listing, ...rest } = r;
    return text(formatReport(r) + '\n\n' + JSON.stringify({ ok: rest.ok, errors: rest.errors, warnings: rest.warnings, entry: rest.entry, files: rest.files, bytes: rest.bytes, items: rest.items }, null, 2));
  }));

  // ---------- 3. submit ----------
  server.registerTool('submit_game_for_review', {
    title: 'Package, upload and submit',
    description:
      `Zip a local game folder (or take a .zip / .rar / .7z / .tar.gz), validate it, create the game on ${site} (or a new version when game_id is given), ` +
      'upload it, fill in title / description / controls / category / tags / cover (arguments win over meta.json), and submit it to the review queue - all in this one call: ' +
      'once the local check and the site\'s package check pass, the review starts automatically, no separate submit step. Check errors stop it and are returned (fix and call again). ' +
      'For a live game this adds a new version; the live version stays until the new one is approved. ' +
      'Waits up to wait_seconds for the automatic review and returns game_id, version and status. ' +
      'No confirmation step: the developer agreement accepted at sign-up covers the submission. Needs AXIS_API_KEY.',
    inputSchema: {
      path: z.string().describe('Absolute path of the game folder or archive'),
      confirm_terms: z.boolean().optional().describe('Optional: the developer accepts the site\'s developer agreement (otherwise the agreement accepted at sign-up applies)'),
      confirm_content: z.boolean().optional().describe('Optional: no illegal / adult / gambling content, no other platforms\' ads, the developer owns all rights (otherwise the agreement accepted at sign-up applies)'),
      game_id: z.number().int().optional().describe('Existing game id: upload a new version of it (after a rejection, or an update)'),
      title: z.string().optional().describe('Game name in English (English-first site)'),
      description: z.string().optional().describe('English introduction, at least 20 characters (60+ recommended), no links or contact details; plain text or simple HTML'),
      instructions: z.string().optional().describe('How to play / controls, one step per line'),
      title_zh: z.string().optional().describe('Chinese name'),
      description_zh: z.string().optional().describe('Chinese introduction'),
      instructions_zh: z.string().optional().describe('Chinese controls'),
      category: z.string().optional().describe('Category name (matched to the site\'s categories; see list_categories)'),
      category_id: z.number().int().optional().describe('Category id from list_categories'),
      other_category: z.string().optional().describe('Only when no site category fits: describe the category in a few words'),
      tags: z.array(z.string()).optional().describe('Up to 20 tags (see list_tags)'),
      engine: z.string().optional().describe('HTML5, Phaser, Cocos, Construct, Unity, Godot, PixiJS, Three.js, Other'),
      mobile: z.boolean().optional().describe('Playable on phones (touch)'),
      orientation: z.enum(['landscape', 'portrait', 'any']).optional(),
      cover: z.string().optional().describe('Cover image path inside the package (16:9, 1280×720), e.g. cover.png'),
      screenshots: z.array(z.string()).optional().describe('Screenshot paths inside the package'),
      changelog: z.string().optional().describe('What changed in this version (for the reviewer)'),
      english_first: z.boolean().optional().describe('Validate as an English-first site (default true)'),
      wait_seconds: z.number().int().min(0).max(600).optional().describe('How long to wait for the automatic review (default 90; 0 = return right away)'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  }, wrap(async (a) => {
    const r = await submitGame(client, a, { log });
    return r.ok ? json(r) : { ...json(r), isError: true };
  }));

  // ---------- 4. status ----------
  server.registerTool('check_review_status', {
    title: 'Review status',
    description:
      'The latest status of a game (draft / reviewing / pending / approved / rejected). When rejected (or still a draft) it returns fix_list: ' +
      'the reviewer\'s note and the automatic review\'s problems, errors first, so you can fix the game and submit it again with the same game_id. ' +
      'Without game_id it lists all your games with their status. Needs AXIS_API_KEY.',
    inputSchema: {
      game_id: z.number().int().optional().describe('Game id (from submit_game_for_review); omit to list all games'),
      wait_seconds: z.number().int().min(0).max(600).optional().describe('While the status is "reviewing", wait up to this long for it to change (default 0)'),
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  }, wrap(async (a) => {
    if (!a.game_id) return json({ games: await client.tool('list_games', {}) });
    let s = await reviewStatus(client, a.game_id);
    const until = Date.now() + Math.min(600, a.wait_seconds || 0) * 1000;
    while (s.status === 'reviewing' && Date.now() < until) {
      await new Promise((r) => setTimeout(r, Math.min(5000, until - Date.now())));
      s = await reviewStatus(client, a.game_id);
    }
    return json(s);
  }));

  // ---------- pass-throughs ----------
  server.registerTool('list_categories', {
    title: 'Site categories', description: `${site}'s game categories (id, name). Pass the name or id to submit_game_for_review.`,
    inputSchema: {}, annotations: { readOnlyHint: true, openWorldHint: true },
  }, wrap(async () => json(await client.tool('list_categories', {}))));
  server.registerTool('list_tags', {
    title: 'Site tags', description: `${site}'s tags, most used first.`,
    inputSchema: {}, annotations: { readOnlyHint: true, openWorldHint: true },
  }, wrap(async () => json(await client.tool('list_tags', {}))));
  server.registerTool('get_account', {
    title: 'Developer account', description: 'Your developer account status and the site\'s upload rules (max package size, daily uploads, SDK required).',
    inputSchema: {}, annotations: { readOnlyHint: true, openWorldHint: true },
  }, wrap(async () => json(await client.tool('get_account', {}))));

  return server;
}
