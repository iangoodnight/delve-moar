import { HttpStatus } from '@goodnight-dev/http';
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

export function createApp(): Express {
  const app = express();
  app.use(express.json());

  app.get('/health', (_request, response) => {
    response.json({ status: 'ok' });
  });

  app.post('/mcp', hostHeaderValidation(ALLOWED_HOSTS), (request, response) => {
    void handleMcp(request, response).catch((error: unknown) => {
      console.error(error);
      captureError(error);
      if (!response.headersSent) {
        response
          .status(HttpStatus.INTERNAL_SERVER_ERROR)
          .json({ error: 'internal server error' });
      }
    });
  });

  return app;
}

async function handleMcp(request: Request, response: Response): Promise<void> {
  // Stateless: a fresh server + transport per request, torn down on close.
  // Omitting sessionIdGenerator is what selects stateless mode.
  const server = createServer();
  const transport = new StreamableHTTPServerTransport();
  response.on('close', () => {
    transport.close();
    server.close();
  });
  await server.connect(transport);
  const body: unknown = request.body;
  await transport.handleRequest(request, response, body);
}
