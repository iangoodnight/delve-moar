import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { Request, Response } from 'express';
import express from 'express';

import { createServer } from './server.js';

const PORT = Number(process.env['PORT'] ?? '8080');

// Host allowlist for DNS-rebinding protection, enforced as middleware on /mcp
// (the SDK deprecated the transport's built-in host check). Set ALLOWED_HOSTS to
// the public host in prod (e.g. mcp.delvemoar.com); localhost covers local runs.
const ALLOWED_HOSTS = (process.env['ALLOWED_HOSTS'] ?? 'localhost,127.0.0.1')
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

const app = express();
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.post('/mcp', (req, res) => {
  // DNS-rebinding protection: reject a Host header we don't serve before
  // handing off (replaces the transport's deprecated built-in check).
  const host = req.headers.host;
  if (host === undefined || !ALLOWED_HOSTS.includes(host)) {
    res.status(403).json({ error: 'forbidden host' });
    return;
  }
  void handleMcp(req, res).catch((error: unknown) => {
    console.error(error);
    if (!res.headersSent) {
      res.status(500).json({ error: 'internal server error' });
    }
  });
});

app.listen(PORT, () => {
  console.log(`delve-moar-mcp (http) listening on :${String(PORT)}`);
});
