# Contributing

Thanks for helping make AI-assisted game publishing better.

## Ways to help

- **Bug reports**: open an issue with the AI tool you use, the tool call, what you expected and what happened. Never paste your API key; replace it with `gk_xxx`.
- **Docs for more AI tools**: if you got the server running in a tool that is not in the README, send the config.
- **Local checks** (`src/validate.js`): new checks should match what the platform's automatic review reports. Add a test in `test/validate.test.js` for each.
- **Examples**: small, original games (no brands, no copied games) that follow the content standard and use the platform's components.

## Development

```bash
npm install
npm test
```

Tests run against a fake site (`test/fakesite.js`) and need no network. The end-to-end test (`test/e2e.test.js`) only runs against a local test server you start yourself and refuses production sites.

## Pull requests

- One topic per pull request; keep the diff small.
- `npm test` must pass (CI runs it on Node 18, 20 and 22).
- Plain JavaScript (ES modules), no build step, no new dependencies unless really needed.
- Update `CHANGELOG.md` and the README (both languages if you can; a short English note is fine, we translate).
- Never commit keys, tokens or personal data.

By contributing you agree that your contribution is licensed under the MIT License.
