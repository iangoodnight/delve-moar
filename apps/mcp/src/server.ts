import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

import { registerTools } from './tools.js';

// A fresh server per call keeps the stateless HTTP transport safe under
// concurrent requests; stdio builds one and keeps it.
export function createServer(): McpServer {
  const server = new McpServer({
    name: 'delve-moar-mcp',
    version: '0.1.0',
  });
  registerTools(server);
  return server;
}
