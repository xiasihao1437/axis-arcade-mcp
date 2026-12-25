# Axis Arcade MCP: create the game you've always imagined, zero barrier

[![test](https://github.com/xiasihao1437/axis-arcade-mcp/actions/workflows/test.yml/badge.svg)](https://github.com/xiasihao1437/axis-arcade-mcp/actions/workflows/test.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![MCP](https://img.shields.io/badge/MCP-remote%20%2B%20stdio-6E56CF)](https://modelcontextprotocol.io)
[![Glama score](https://glama.ai/mcp/servers/xiasihao1437/axis-arcade-mcp/badges/score.svg)](https://glama.ai/mcp/servers/xiasihao1437/axis-arcade-mcp)
[![Play games](https://img.shields.io/badge/play-www.xykao.com-ff6a00)](https://www.xykao.com)

> **You imagine it. AI builds it.**
>
> Can't code? Fine. No artist? Fine. Never touched a game engine? Even better.
> Say one sentence about the game you want to play, and minutes later it's a real link you can send to your friends.

**[▶ Try it now: no sign-up, one sentence](https://www.xykao.com/developers/)** · [See what people have made](https://www.xykao.com) · [中文说明](README.zh.md)

## One sentence is a game

> "A space game where you dodge meteors that keep getting faster, with a global leaderboard."
>
> "A two-player snake battle where I can invite a friend into a room."
>
> "A cartoon word-matching game for my daughter."

After that one sentence, the AI does the rest: designs the gameplay → writes the code → adds leaderboards, multiplayer and saves → checks its own work → uploads it → hands you a link to play.

All you do is play it and say "make it harder", "change the colors", "add a boss". Keep going until it's the game you had in mind.

## Why build it here

- **Zero barrier**: no engine, no coding, no sign-up. Open a page, copy one line, paste it into your AI, and you're making a game.
- **Real games, not demos**: global leaderboards, multiplayer rooms, cloud saves, pause / mute. The platform handles it all; the AI wires it up in one line.
- **Your idea goes live**: when you're happy, submit it. Once approved it's published on [Axis Arcade](https://www.xykao.com) with its own page, cover and highlight clip, for players to play and chase high scores.
- **Works with the AI you already use**: Claude, ChatGPT, Cursor, Trae, Gemini CLI, Codex, Windsurf, Cline, VS Code …
- **Completely free.**

## Start in three steps (no sign-up)

1. Open **[www.xykao.com/developers](https://www.xykao.com/developers/)** and click **Start creating**.
2. Paste the copied text into your AI and tell it what you want to play.
3. Get two links: **play it now**, and **my games**. When you want to publish, sign up and your games move into your account; the AI connection keeps working.

> No idea yet? Ask your AI: "Give me 5 fun mini game ideas."

## Going further: connect your AI tool with an account


Sign up at **[www.xykao.com/developer](https://www.xykao.com/developer/)** (email, Google or GitHub). Then either use OAuth (web AIs) or create an API key under **API keys** (looks like `gk_…`, shown once).

There are two ways to connect. Both use the same account.

| | Way 1: remote server (recommended) | Way 2: this package (local stdio) |
|---|---|---|
| What runs | Nothing: your AI tool talks to `https://www.xykao.com/mcp` | `npx` runs this package on your computer |
| Needs | An AI tool with remote (Streamable HTTP) MCP | Node.js 18+, git, any stdio MCP client |
| Extras | Every platform tool, always up to date | Local starter template, local package check before upload, one-call "zip + upload + submit" |

### Way 1: remote MCP (no install)

- URL: `https://www.xykao.com/mcp`
- Header: `Authorization: Bearer gk_xxx` (replace `gk_xxx` with your key)

| AI tool | How to add it |
|---|---|
| Claude Code | `claude mcp add --transport http axis-arcade https://www.xykao.com/mcp --header "Authorization: Bearer gk_xxx"` |
| Claude (web / desktop), ChatGPT and other web AIs | Settings → Connectors → Add custom connector, URL `https://www.xykao.com/mcp` only. No key: you sign in with your developer account and approve access (OAuth). |
| Cursor | Settings → MCP → Add new MCP server, or `~/.cursor/mcp.json` with the JSON below |
| Trae | AI chat → Settings → MCP → Add → Configure manually, paste the JSON below |
| Cline / Roo Code | MCP Servers → Configure, paste the JSON below and add `"type": "streamableHttp"` next to `url` |
| Windsurf | `~/.codeium/windsurf/mcp_config.json`, JSON below with `url` renamed to `serverUrl` |
| VS Code (Copilot) | `.vscode/mcp.json`: `{"servers": {"axis-arcade": {"type": "http", "url": "https://www.xykao.com/mcp", "headers": {"Authorization": "Bearer gk_xxx"}}}}` |
| Gemini CLI | `~/.gemini/settings.json`, JSON below with `url` renamed to `httpUrl` |
| Codex CLI | `~/.codex/config.toml`: `[mcp_servers.axis-arcade]`, `url = "https://www.xykao.com/mcp"`, `bearer_token_env_var = "AXIS_API_KEY"`, then set `AXIS_API_KEY=gk_xxx` |
| Tools that only run local (stdio) servers | Way 2 below, or `npx -y mcp-remote https://www.xykao.com/mcp --header "Authorization: Bearer gk_xxx"` |

Common JSON:

```json
{
  "mcpServers": {
    "axis-arcade": {
      "url": "https://www.xykao.com/mcp",
      "headers": { "Authorization": "Bearer gk_xxx" }
    }
  }
}
```

Check the connection by asking the AI to *"call get_account"*: it should return your account name and upload limits.

#### Remote tools

| Tool | What it does |
|---|---|
| `get_integration_guide` | The full integration standard (package format, GameSDK API, content and SEO standard, review rules). Read it first. |
| `get_account` | Account status, the site's upload rules and unread notices to developers |
| `list_categories` / `list_tags` | The site's categories and tags to choose from |
| `list_games` / `get_game` | Your games, their versions, check results and review notes |
| `create_game` | Create a new game |
| `get_upload_url` / `upload_package_base64` | Upload the package (zip, rar, 7z or tar.gz); the reply has the automatic check and what was read from the package |
| `upload_image_base64` | Upload a cover or screenshot |
| `update_game_info` | Title, description, how to play, category, tags, media, translations, changelog. The reply points out texts that break the content or SEO standard. |
| `check_game` | Run every automatic check without submitting: blocking problems, warnings and tips, each with an example fix |
| `new_version_same_package` | New version that keeps the package (text / media changes only) |
| `submit_for_review` / `withdraw_review` | Submit or take a version back (complete uploads are submitted automatically) |
| `get_review_status` | Status, automatic review report, reviewer note, live URL |
| `get_points_config` / `set_points_config` / `save_points_item` / `list_points_orders` / `verify_receipt` | In-game items sold for the platform's points: declare, add items, see orders, verify receipts |

Without an account (quick start) the AI sees the building, uploading and checking tools; submitting asks you to sign up first.

### Way 2: this package (local stdio)

```bash
# Claude Code
claude mcp add axis-arcade --env AXIS_API_KEY=gk_xxx -- npx -y github:xiasihao1437/axis-arcade-mcp
```

Other tools (Claude Desktop, Cursor, Trae, Gemini CLI, Windsurf, Cline …):

```json
{
  "mcpServers": {
    "axis-arcade": {
      "command": "npx",
      "args": ["-y", "github:xiasihao1437/axis-arcade-mcp"],
      "env": { "AXIS_API_KEY": "gk_xxx" }
    }
  }
}
```

On Windows, if `npx` is not found, use `"command": "cmd", "args": ["/c", "npx", "-y", "github:xiasihao1437/axis-arcade-mcp"]`.

| Variable | Default | |
|---|---|---|
| `AXIS_API_KEY` | none | Developer API key. Needed for uploading and status; the template and the local check work without it. |
| `AXIS_SITE` | `https://www.xykao.com` | The site to publish to |
| `AXIS_TIMEOUT_MS` | `120000` | Timeout of one request (uploads get at least 10 minutes) |

(`XYKAO_API_KEY` / `XYKAO_SITE` / `XYKAO_TIMEOUT_MS` are accepted too.) The key is only sent in the `Authorization` header to `AXIS_SITE`. It is never printed or returned to the AI, and upload URLs for any other host are refused.

#### Local tools

| Tool | What it does |
|---|---|
| `get_game_sdk_template` | A complete starter game wired to GameSDK (writes it to a folder), plus the site's current guide |
| `validate_game_bundle` | Checks a folder or zip locally with the site's rules (entry, executables, SDK calls, other platforms' ads, outside scripts, size, meta.json, cover) |
| `submit_game_for_review` | Zips, validates, creates the game or a new version, uploads, fills in the store info and submits, in one call |
| `check_review_status` | Status and a `fix_list` (reviewer note + automatic review problems) to fix and resubmit |
| `list_categories` / `list_tags` / `get_account` | Same as the remote tools |

## Typical flow

1. **Make the game**: pure front end, `index.html` at the root, relative paths, fits any window, mouse + touch.
2. **Add GameSDK**: `<script src="/sdk/v1/gamesdk.js"></script>` before your code, then
   `GameSDK.init()` → `GameSDK.ready()` → `GameSDK.gameStart()` / `GameSDK.score(currentTotal)` on every score change / `GameSDK.gameOver({ score, level, won, time })`,
   `GameSDK.on('pause' | 'resume' | 'mute' | 'unmute', …)`.
   - Leaderboards: `GameSDK.leaderboard.auto({ … })` once at start, report every round with `gameOver({ … })`, show boards with `/sdk/v1/lb.js` (`GameLB.setup({ button, result })`).
   - Live score (required for new games whose main board is better when higher): `GameSDK.score(currentTotal)` on every change, the same number as in `gameOver`; the SDK throttles it. Players see "12 more to pass #3". No score during a round? Declare `GameSDK.leaderboard.auto({ …, live: false })`.
   - Multiplayer: the official lobby `/sdk/v1/lobby.js` (`GameLobby.setup({ max, onStart(room, info) })`, `GameLobby.open()`).
   - Saves: `GameSDK.data`; level funnel: `GameSDK.level.start / complete / fail`; ads: `GameSDK.showInterstitial()` / `GameSDK.showRewarded()`.
3. **Package**: zip the folder, plus `cover.png` (16:9, 1280×720), screenshots, and the required `highlight.webm` (3–5 s of the best moments, about 480 px wide, no sound, ≤ 1 MB).
4. **Upload**: `create_game` → `get_upload_url` + `curl -T game.zip "<url>"` (or `upload_package_base64`).
5. **Store info**: `update_game_info` with title, description, how to play, `category_id`, tags.
6. **Check**: `check_game`, fix every blocking item and warning.
7. **Review**: submit, then poll `get_review_status` until it is no longer `reviewing`. If it is rejected, fix the listed problems and upload again to the **same** game.

See [`examples/`](examples/) for a single-player game with automatic leaderboards and a two-player game on the lobby component.

## Store text standard (short)

The platform checks the store texts when they are saved and submitted. Clear violations block submission with a message that names the field and the fix.

- **Title**: only the game's own name, 2–40 characters. No keyword lists, no "Free Online Game / Play Now", no bracketed suffixes like "(Multiplayer)", no emoji or ALL CAPS.
- **Description**: an opening paragraph, then 3–6 feature points, optionally tips or a short FAQ. Facts only: no "best game ever / #1", no links, contact details, prices or other platforms.
- **How to play**: the goal, then the real keyboard and touch controls, one step per line.
- **Length**: description + how to play together about 120–500 English words (150–600 Chinese characters).
- **Tags**: 3–10 lowercase genre or mechanic words, picked from `list_tags`.
- **Languages**: English + Chinese is recommended, not required. The platform polishes and translates what players see.

## Use the platform's features

Shared features come from the platform, so every game works the same way for players and nothing breaks:

| Feature | Use | Not allowed |
|---|---|---|
| Multiplayer | `GameSDK.mp` (easiest: `/sdk/v1/lobby.js`) | Firebase, Photon, Colyseus, socket.io or your own WebSocket server |
| Leaderboards | `GameSDK.leaderboard` (`auto` + `/sdk/v1/lb.js`) | Your own score server or API |
| Saves | `GameSDK.data` | Cookies, outside storage |
| Ads | `GameSDK.showInterstitial` / `showRewarded` | Other ad networks or platform SDKs |
| Analytics | Built in (play time, rounds, level funnel via `GameSDK.level`) | Google Analytics, Baidu, Yandex and other scripts |
| Pause, mute, loading, language, log-in, invites | Site events, `GameSDK.loading`, `lang`, `GameSDK.login`, `mp.inviteLink` | Your own versions, outside links, redirects |

The full guide: `https://www.xykao.com/sdk/v1/README.md?lang=en` (Chinese: `?lang=zh`). Example downloads: `https://www.xykao.com/sdk/v1/example.zip` and `https://www.xykao.com/sdk/v1/example-multiplayer.zip`.

## FAQ

**Does it cost anything?** No. Making, uploading and publishing games is free.

**Which engines work?** Plain HTML5 / JavaScript, Phaser, PixiJS, Three.js, and web exports from Unity, Cocos, Construct and Godot. See the integration guide for each.

**Who can see my game before review?** Only you, through the preview link. Players see it after it is approved.

**Can I update a live game?** Yes. Upload to the same game; the live version stays until the new one is approved.

## On Glama

Axis Arcade MCP is listed on [Glama](https://glama.ai/mcp/servers/xiasihao1437/axis-arcade-mcp). There you can browse its tools, check its quality score, and try it online with the [MCP Inspector](https://glama.ai/mcp/inspector) before installing anything.

## Development

```bash
npm install
npm test                 # unit + MCP tests against a fake site, no network
# end-to-end against your own local test server (never a production site):
AXIS_E2E_SITE=http://127.0.0.1:8502 AXIS_E2E_KEY_FILE=/path/to/key.txt node --test test/e2e.test.js
```

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md). If this helped you turn an idea into a game, a ⭐ helps the next person find it.

## License

[MIT](LICENSE)
