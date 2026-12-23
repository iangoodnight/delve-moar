import { HttpStatus } from '@goodnight-dev/http';
import { once } from 'node:events';
import type { Server } from 'node:http';
import { createServer, request } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from './app.js';

const app = createApp();
const server = createServer((incoming, response) => {
  app(incoming, response);
});

function baseUrl(): string {
  return serverUrl(server);
}

// where a listening server took its port, as a URL; node reports a TCP
// server's address as an object
function serverUrl(listener: Server): string {
  const address = listener.address();
  if (address === null || typeof address === 'string') {
    throw new TypeError('expected the server to listen on a TCP port');
  }
  return `http://127.0.0.1:${String(address.port)}`;
}

beforeAll(async () => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
});

afterAll(() => {
  server.close();
});

const mcpHeaders = {
  Accept: 'application/json, text/event-stream',
  'Content-Type': 'application/json',
};
const toolsList = JSON.stringify({
  id: 1,
  jsonrpc: '2.0',
  method: 'tools/list',
});

// `node:http`, since fetch overrides a Host header with the URL's host
async function postMcpStatus(host: string): Promise<number | undefined> {
  return await new Promise((resolve, reject) => {
    const clientRequest = request(
      `${baseUrl()}/mcp`,
      { headers: { ...mcpHeaders, Host: host }, method: 'POST' },
      (response) => {
        response.resume();
        resolve(response.statusCode);
      },
    );
    clientRequest.on('error', reject);
    clientRequest.end(toolsList);
  });
}

describe('createApp', () => {
  it('answers the health check', async () => {
    const response = await fetch(`${baseUrl()}/health`);

    expect(response.status).toBe(HttpStatus.OK);
    await expect(response.json()).resolves.toStrictEqual({ status: 'ok' });
  });

  it('serves the tools over the Streamable HTTP transport', async () => {
    const response = await fetch(`${baseUrl()}/mcp`, {
      body: toolsList,
      headers: mcpHeaders,
      method: 'POST',
    });

    expect(response.status).toBe(HttpStatus.OK);
    await expect(response.text()).resolves.toContain('search_monsters');
  });

  it('rejects a Host outside the allowlist', async () => {
    await expect(postMcpStatus('attacker.example')).resolves.toBe(
      HttpStatus.FORBIDDEN,
    );
  });
});
