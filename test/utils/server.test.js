import { promises as fs } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockedExporter = vi.hoisted(() => ({
  exportPDF: vi.fn(),
  exportDOCXFromHTML: vi.fn(),
  resolveSandboxMode: vi.fn((mode, env = {}) => {
    const normalized = typeof mode === 'string' ? mode.trim().toLowerCase() : '';
    if (normalized === 'auto' || normalized === 'on' || normalized === 'off') {
      return normalized;
    }
    const fromEnv = typeof env.AGENT_READER_SANDBOX === 'string'
      ? env.AGENT_READER_SANDBOX.trim().toLowerCase()
      : '';
    if (fromEnv === 'auto' || fromEnv === 'on' || fromEnv === 'off') {
      return fromEnv;
    }
    return 'auto';
  }),
}));

vi.mock('../../src/core/exporter.js', () => mockedExporter);

import { startStaticServer } from '../../src/utils/server.js';

describe('startStaticServer', { timeout: 15000 }, () => {
  beforeEach(() => {
    mockedExporter.exportPDF.mockReset();
    mockedExporter.exportDOCXFromHTML.mockReset();

    mockedExporter.exportPDF.mockImplementation(async (_html, options = {}) => {
      const output = path.join(path.resolve(options.outDir), options.fileName || 'export.pdf');
      await fs.writeFile(output, Buffer.from('pdf'));
      return { pdfPath: output, size: 3, warnings: [] };
    });
    mockedExporter.exportDOCXFromHTML.mockImplementation(async (_html, options = {}) => {
      const output = path.join(path.resolve(options.outDir), options.fileName || 'export.docx');
      await fs.writeFile(output, Buffer.from('docx'));
      return { docxPath: output, size: 4, warnings: [] };
    });
  });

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

  it('passes resolved sandbox mode to /api/export pdf path', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'server-test-'));
    await fs.writeFile(path.join(dir, 'index.html'), '<h1>hello</h1>');

    const server = await startStaticServer(dir, { host: '127.0.0.1', port: 3201, sandbox: 'off' });
    const response = await fetch(`${server.url}/api/export?format=pdf&source=/index.html`);

    expect(response.status).toBe(200);
    expect(mockedExporter.exportPDF).toHaveBeenCalledTimes(1);
    expect(mockedExporter.exportPDF.mock.calls[0][1]).toMatchObject({ sandbox: 'off' });

    await server.close();
  });
});
