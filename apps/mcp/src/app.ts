import { hostHeaderValidation } from '@modelcontextprotocol/sdk/server/middleware/hostHeaderValidation.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { Express, Request, Response } from 'express';
import express from 'express';

import { captureError } from './monitoring.js';
import { createServer } from './server.js';

// Hostname allowlist for DNS-rebinding protection, enforced as middleware on
// /mcp (the SDK deprecated the transport's built-in host check). Hostnames
// only: the check ignores the port, so localhost covers local runs on any port.
// Set ALLOWED_HOSTS to the public host in prod (e.g. mcp.delvemoar.com).
const ALLOWED_HOSTS = (
  process.env['ALLOWED_HOSTS'] ?? 'localhost,127.0.0.1,[::1]'
)
  .split(',')
  .map((host) => host.trim())
  .filter((host) => host.length > 0);

async function handleMcp(req: Request, res: Response): Promise<void> {
  // Stateless: a fresh server + transport per request, torn down on close.
  // Omitting sessionIdGenerator is what selects stateless mode.
  const server = createServer();
  const transport = new StreamableHTTPServerTransport();
  res.on('close', () => {
    void transport.close();
    void server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body as unknown);
}

export function createApp(): Express {
  const app = express();
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.post('/mcp', hostHeaderValidation(ALLOWED_HOSTS), (req, res) => {
    void handleMcp(req, res).catch((error: unknown) => {
      console.error(error);
      captureError(error);
      if (!res.headersSent) {
        res.status(500).json({ error: 'internal server error' });
      }
    });
  });

  return app;
}
