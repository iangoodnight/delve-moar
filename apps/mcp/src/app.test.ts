import { once } from 'node:events';
import type { Server } from 'node:http';
import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from './app.js';

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${String(port)}`;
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

// node:http, since fetch overrides a Host header with the URL's host
function postMcpStatus(host: string): Promise<number | undefined> {
  return new Promise((resolve, reject) => {
    const clientRequest = request(
      `${baseUrl}/mcp`,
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
    const response = await fetch(`${baseUrl}/health`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
  });

  it('serves the tools over the Streamable HTTP transport', async () => {
    const response = await fetch(`${baseUrl}/mcp`, {
      body: toolsList,
      headers: mcpHeaders,
      method: 'POST',
    });

    expect(response.status).toBe(200);
    expect(await response.text()).toContain('search_monsters');
  });

  it('rejects a Host outside the allowlist', async () => {
    expect(await postMcpStatus('attacker.example')).toBe(403);
  });
});
