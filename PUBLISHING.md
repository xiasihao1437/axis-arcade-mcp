# Publishing

Maintainer notes.

- GitHub: https://github.com/xiasihao1437/axis-arcade-mcp (public). The source of truth is `tools/mcp-open/` in the private main repo; `scripts/mcp-open-push.sh "message"` copies it into a separate clone (`~/axis-arcade-mcp`), commits and pushes, so the main repo's history never reaches the public one.
- Release: bump `version` in `package.json`, `server.json` and `CHANGELOG.md`, push, then `scripts/mcp-open-push.sh --release` tags `v<version>` and creates a GitHub release from the changelog section.
- Secret check before every push (the script runs it too):

```bash
grep -rnE 'gk_[A-Za-z0-9_]{16,}|github_pat_[A-Za-z0-9_]{20,}|ghp_[A-Za-z0-9]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY' --exclude-dir=node_modules . || echo clean
```

## Not done yet (needs an account)

- **npm**: `npm login` with an npm account, then `npm publish` (name `axis-arcade-mcp`). After that the README can switch `github:xiasihao1437/axis-arcade-mcp` to `axis-arcade-mcp`, and `server.json` can add an npm `packages` entry.
- **Official MCP Registry**: `mcp-publisher login github` (as xiasihao1437) then `mcp-publisher publish` with `server.json`.
- **Directories**: pull requests to awesome lists (e.g. punkpeye/awesome-mcp-servers), Smithery, mcp.so, Glama, PulseMCP.
