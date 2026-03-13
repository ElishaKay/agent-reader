import { promises as fs } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { startStaticServer } from '../../src/utils/server.js';

describe('startStaticServer', () => {
  it('falls back to next port when preferred one is occupied', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'server-test-'));
    await fs.writeFile(path.join(dir, 'index.html'), '<h1>hello</h1>');

    const blocker = net.createServer();
    await new Promise((resolve) => blocker.listen({ host: '127.0.0.1', port: 3100, exclusive: true }, resolve));

    const server = await startStaticServer(dir, { host: '127.0.0.1', port: 3100 });

    expect(server.port).toBe(3101);

    await server.close();
    await new Promise((resolve) => blocker.close(resolve));
  });

  it('returns validation error for api/export without format', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'server-test-'));
    await fs.writeFile(path.join(dir, 'index.html'), '<h1>hello</h1>');

    const server = await startStaticServer(dir, { host: '127.0.0.1', port: 3200 });
    const response = await fetch(`${server.url}/api/export`);
    const payload = await response.json();

    expect(response.status).toBe(400);
    expect(payload).toEqual({ error: 'missing or invalid export format' });

    await server.close();
  });
});
