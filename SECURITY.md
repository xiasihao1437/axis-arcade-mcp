# Security

- Your developer API key (`gk_…`) gives full access to your games. Keep it in your AI tool's MCP settings or an environment variable, never in a repository, issue or chat log. If a key leaks, delete it in the developer portal (API keys) and create a new one.
- This server only sends the key in the `Authorization` header to the configured site, scrubs it from error messages and refuses upload URLs for other hosts.

## Reporting a vulnerability

Please do not open a public issue. Use GitHub's private vulnerability reporting ("Report a vulnerability" on the repository's Security tab). We reply within a few working days.
