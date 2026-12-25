# Publishing

Maintainer notes.

- GitHub: https://github.com/xiasihao1437/axis-arcade-mcp (public). The source of truth is `tools/mcp-open/` in the private main repo; `scripts/mcp-open-push.sh "message"` copies it into a separate clone (`~/axis-arcade-mcp`), commits and pushes, so the main repo's history never reaches the public one.
- Release: bump `version` in `package.json`, `server.json` and `CHANGELOG.md`, push, then `scripts/mcp-open-push.sh --release` tags `v<version>` and creates a GitHub release from the changelog section.
- Secret check before every push (the script runs it too):

```bash
grep -rnE 'gk_[A-Za-z0-9_]{16,}|github_pat_[A-Za-z0-9_]{20,}|ghp_[A-Za-z0-9]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY' --exclude-dir=node_modules . || echo clean
```

## Directory listings (2026-12-22)

| Directory | Status |
|---|---|
| Glama | Listed automatically: https://glama.ai/mcp/servers/xiasihao1437/axis-arcade-mcp (badge + "On Glama" section in the README) |
| punkpeye/awesome-mcp-servers | PR #24352 open (2026-12-22). Branch `add-axis-arcade-mcp` on the fork `xiasihao1437/awesome-mcp-servers` (one line in Gaming). A fine-grained token cannot open a PR on someone else's repo: the owner clicks "Create pull request" on the compare page. |
| Official MCP Registry | Published 2026-12-22: `io.github.xiasihao1437/axis-arcade-mcp` 0.2.0 (remote `https://www.xykao.com/mcp`). New version: bump `version` in `server.json`, then `mcp-publisher login github` (device code, the owner approves at github.com/login/device) and `mcp-publisher publish` (tool from github.com/modelcontextprotocol/registry releases). |
| punkpeye/awesome-remote-mcp-servers | Waiting for Glama to create the connector page (https://glama.ai/mcp/connectors/io.github.xiasihao1437/axis-arcade-mcp, 404 on 12-22); entries need its badge. |
| PulseMCP | Imports the official Registry: nothing to submit. |
| Smithery, mcp.so | Not submitted (owner chose to skip for now: English web forms behind a GitHub login). Text below and in the main repo's `dosc/archive/MCP提交文案.md`. |

Text for web forms:

- Name: Axis Arcade MCP
- Repository: https://github.com/xiasihao1437/axis-arcade-mcp
- Remote MCP URL: https://www.xykao.com/mcp (Streamable HTTP; OAuth, or `Authorization: Bearer <key>`)
- Website: https://www.xykao.com/developers/
- Category: Gaming (also Developer Tools)
- Short description: Create the game you've always imagined, zero barrier: say one sentence to your AI, get a real HTML5 game with leaderboards and multiplayer, and publish it on Axis Arcade. Free, no sign-up to start.
- Tags: html5-games, game-development, gamedev, leaderboard, multiplayer, vibe-coding

## Not done yet (needs an account)

- **npm**: `npm login` with an npm account, then `npm publish` (name `axis-arcade-mcp`). After that the README can switch `github:xiasihao1437/axis-arcade-mcp` to `axis-arcade-mcp`, and `server.json` can add an npm `packages` entry.
