#!/usr/bin/env node
// axis-arcade-mcp — stdio MCP server.
//   AXIS_API_KEY=gk_... npx -y axis-arcade-mcp
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer, VERSION } from '../src/server.js';

const arg = process.argv[2];
if (arg === '--version' || arg === '-v') {
  console.log(VERSION);
  process.exit(0);
}
if (arg === '--help' || arg === '-h') {
  console.log(`axis-arcade-mcp ${VERSION} — MCP server (stdio) for publishing HTML5 games.
Env: AXIS_API_KEY (developer API key, needed to submit / check status; XYKAO_API_KEY also works)
     AXIS_SITE    (default https://www.xykao.com; XYKAO_SITE also works)
Add it to your AI tool as a stdio MCP server: command "npx", args ["-y", "axis-arcade-mcp"].`);
  process.exit(0);
}

const server = createServer();
await server.connect(new StdioServerTransport());
process.stderr.write(`[axis-arcade-mcp] ready (site ${(process.env.AXIS_SITE || process.env.XYKAO_SITE || 'https://www.xykao.com')}, key ${(process.env.AXIS_API_KEY || process.env.XYKAO_API_KEY) ? 'set' : 'not set'})\n`);
