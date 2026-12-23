import { HttpStatus } from '@goodnight-dev/http';
import type { ErrorEvent, NodeOptions } from '@sentry/node';
import * as Sentry from '@sentry/node';
import { once } from 'node:events';
import type { Server } from 'node:http';
import { createServer } from 'node:http';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { clearCache } from './api.js';
import { createApp } from './app.js';
import { tryInitMonitoring } from './monitoring.js';

const envelopes = vi.hoisted((): string[] => []);
const FLUSH_TIMEOUT_MS = 2_000;
// an envelope item is a header line, then its payload
const LINES_PER_ITEM = 2;

// the real SDK with an in-memory transport, so nothing leaves the machine
vi.mock(import('@sentry/node'), async (importOriginal) => {
  const actual = await importOriginal<typeof Sentry>();
  return {
    ...actual,
    init: (options?: NodeOptions) =>
      actual.init({
        ...options,
        transport: (transportOptions) =>
          actual.createTransport(transportOptions, async (request) => {
            envelopes.push(
              typeof request.body === 'string'
                ? request.body
                : new TextDecoder().decode(request.body),
            );
            await Promise.resolve();
            return { statusCode: HttpStatus.OK };
          }),
      }),
  };
});

const secrets = {
  cookie: 'secret-cookie-value',
  header: 'secret-header-value',
  param: 'secret-query-param',
  query: 'secret-search-term',
};

// monster lookups 404, monster searches 503, everything else is a non-JSON page
function upstreamReply(path: string): [number, string, string] {
  if (path.startsWith('/v1/monsters/')) {
    return [
      HttpStatus.NOT_FOUND,
      'application/json',
      '{"userMessage":"Monster not found."}',
    ];
  }
  if (path.startsWith('/v1/monsters')) {
    return [
      HttpStatus.SERVICE_UNAVAILABLE,
      'application/json',
      '{"userMessage":"Upstream is down."}',
    ];
  }
  return [
    HttpStatus.OK,
    'text/html',
    '<!doctype html><title>Bad gateway</title>',
  ];
}

const upstream = createServer((request, response) => {
  const [status, type, body] = upstreamReply(
    new URL(request.url ?? '/', 'http://upstream').pathname,
  );
  response.writeHead(status, { 'Content-Type': type }).end(body);
});
const handler = createApp();
const app = createServer((request, response) => {
  handler(request, response);
});

function appUrl(): string {
  return serverUrl(app);
}

async function listen(server: Server): Promise<string> {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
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
  vi.stubEnv('DELVEMOAR_API_URL', await listen(upstream));
  await listen(app);
  await tryInitMonitoring({
    SENTRY_DSN: 'https://public@example.test/1',
    SENTRY_ENVIRONMENT: 'test',
  });
});

beforeEach(() => {
  envelopes.length = 0;
  clearCache();
});

afterAll(async () => {
  app.close();
  upstream.close();
  vi.unstubAllEnvs();
  await Sentry.close();
});

async function callTool(
  name: string,
  args: Record<string, unknown>,
): Promise<string> {
  const response = await fetch(`${appUrl()}/mcp?probe=${secrets.param}`, {
    body: JSON.stringify({
      id: 1,
      jsonrpc: '2.0',
      method: 'tools/call',
      params: { arguments: args, name },
    }),
    headers: {
      Accept: 'application/json, text/event-stream',
      'Content-Type': 'application/json',
      Cookie: `probe=${secrets.cookie}`,
      'X-Probe': secrets.header,
    },
    method: 'POST',
  });
  const text = await response.text();
  await Sentry.flush(FLUSH_TIMEOUT_MS);
  return text;
}

// an error event as the SDK sends one: an object whose type is unset
function isErrorEvent(value: unknown): value is ErrorEvent {
  return (
    typeof value === 'object' &&
    value !== null &&
    (!('type' in value) || value.type === undefined)
  );
}

function onlyEvent(): ErrorEvent {
  const events = sentEvents();
  const [event] = events;
  if (event === undefined || events.length > 1) {
    throw new Error(`expected one event, got ${String(events.length)}`);
  }
  return event;
}

function sentEvents(): ErrorEvent[] {
  const events: ErrorEvent[] = [];
  for (const envelope of envelopes) {
    const [, ...items] = envelope.split('\n');
    for (let index = 0; index + 1 < items.length; index += LINES_PER_ITEM) {
      const header: unknown = JSON.parse(items[index] ?? '{}');
      const payload: unknown = JSON.parse(items[index + 1] ?? '{}');
      const isEvent =
        typeof header === 'object' &&
        header !== null &&
        'type' in header &&
        header.type === 'event';
      if (isEvent && isErrorEvent(payload)) events.push(payload);
    }
  }
  return events;
}

describe('error tracking with a DSN', () => {
  // one call: the SDK's dedupe drops a repeat of the event just sent
  describe('an upstream failure', () => {
    let result: string;
    let event: ErrorEvent;
    let sent: string;

    beforeAll(async () => {
      envelopes.length = 0;
      clearCache();
      result = await callTool('search_monsters', { query: secrets.query });
      event = onlyEvent();
      sent = envelopes.join('\n');
    });

    it('is reported, tagged with the tool', () => {
      expect(result).toContain('"isError":true');
      expect(event.tags).toMatchObject({ tool: 'search_monsters' });
      expect(event.environment).toBe('test');
      expect(event.exception?.values?.[0]?.value).toBe(
        'API 503: Upstream is down.',
      );
      expect(event.request?.url).toBe(`${appUrl()}/mcp`);
    });

    it("carries none of the caller's data", () => {
      expect(event.request?.data).toBeUndefined();
      expect(event.request?.query_string).toBeUndefined();
      expect(event.user?.ip_address).toBeUndefined();
      expect(
        event.breadcrumbs?.filter((crumb) => crumb.category === 'http') ?? [],
      ).toStrictEqual([]);
      for (const secret of Object.values(secrets)) {
        expect(sent).not.toContain(secret);
      }
    });
  });

  it('reports a malformed upstream response', async () => {
    await callTool('search_spells', { query: 'fire' });

    const event = onlyEvent();
    expect(event.tags).toMatchObject({ tool: 'search_spells' });
    expect(event.exception?.values?.[0]?.type).toBe('SyntaxError');
  });

  it("sends nothing for the caller's own mistake", async () => {
    const result = await callTool('get_monster', { slug: 'missing' });

    expect(result).toContain('API 404: Monster not found.');
    expect(sentEvents()).toStrictEqual([]);
  });
});
