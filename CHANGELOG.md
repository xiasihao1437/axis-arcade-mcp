# Changelog

## 0.2.0 (2026-12-22)

- Open-source release as `axis-arcade-mcp` on GitHub (install with `npx -y github:xiasihao1437/axis-arcade-mcp`).
- README: no-sign-up quick start, `check_game` and points-item tools of the remote server, store text (SEO) standard, FAQ.
- `server.json` for the official MCP Registry.
- Environment variables `AXIS_API_KEY`, `AXIS_SITE`, `AXIS_TIMEOUT_MS` (the older `XYKAO_*` names still work).
- Bundled rules summary: automatic leaderboards (`GameSDK.leaderboard.auto` + `lb.js`), the official multiplayer lobby (`lobby.js`), "use the platform's features" and the store text standard.
- Examples: single-player game with automatic leaderboards, two-player game on the lobby component.

## 0.1.0

- First version: `get_game_sdk_template`, `validate_game_bundle`, `submit_game_for_review`, `check_review_status`, `list_categories`, `list_tags`, `get_account`.
