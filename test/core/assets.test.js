import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { processAssets } from '../../src/core/assets.js';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('processAssets', () => {
  it('inlines local small images', async () => {
    const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), 'assets-test-'));
    await fs.writeFile(path.join(baseDir, 'small.png'), Buffer.alloc(1024, 1));

    const result = await processAssets('<img src="./small.png">', {
      baseDir,
      inlineAll: false,
      fetchRemote: false,
      outDir: baseDir,
    });

    expect(result.html).toContain('data:image/png;base64,');
  });

  it('copies local large images into assets dir', async () => {
    const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), 'assets-test-'));
    const outDir = await fs.mkdtemp(path.join(os.tmpdir(), 'assets-out-'));
    await fs.writeFile(path.join(baseDir, 'large.png'), Buffer.alloc(260 * 1024, 2));

    const result = await processAssets('<img src="./large.png">', {
      baseDir,
      inlineAll: false,
      fetchRemote: false,
      outDir,
    });

    expect(result.html).toMatch(/assets\/.+\.png/);
    expect(result.assets.length).toBe(1);
  });

  it('forces inline with inlineAll', async () => {
    const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), 'assets-test-'));
    await fs.writeFile(path.join(baseDir, 'large.png'), Buffer.alloc(260 * 1024, 2));

    const result = await processAssets('<img src="./large.png">', {
      baseDir,
      inlineAll: true,
      fetchRemote: false,
      outDir: baseDir,
    });

    expect(result.html).toContain('data:image/png;base64,');
  });

  it('warns when baseDir is missing for relative images', async () => {
    const result = await processAssets('<img src="./missing.png">', {
      inlineAll: false,
      fetchRemote: false,
    });

    expect(result.warnings.some((item) => item.includes('without baseDir'))).toBe(true);
  });

  it('blocks local path traversal for relative image source', async () => {
    const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'assets-traversal-'));
    const baseDir = path.join(rootDir, 'base', 'nested');
    await fs.mkdir(baseDir, { recursive: true });
    await fs.writeFile(path.join(rootDir, 'outside.png'), Buffer.alloc(1024, 1));
    const result = await processAssets('<img src="../../outside.png">', {
      baseDir,
      inlineAll: false,
      fetchRemote: false,
      outDir: baseDir,
    });

    expect(result.warnings.some((item) => item.includes('path traversal blocked'))).toBe(true);
  });

  it('blocks SSRF for internal IP remote image', async () => {
    const result = await processAssets('<img src="http://127.0.0.1:65535/test.png">', {
      inlineAll: false,
      fetchRemote: true,
      outDir: await fs.mkdtemp(path.join(os.tmpdir(), 'assets-out-')),
    });

    expect(result.warnings.some((item) => item.includes('blocked host'))).toBe(true);
  });

  it('skips remote non-image mime responses', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue(
      new Response('not image', {
        status: 200,
        headers: { 'content-type': 'text/plain' },
      }),
    );

    const result = await processAssets('<img src="https://example.com/x">', {
      inlineAll: false,
      fetchRemote: true,
      outDir: await fs.mkdtemp(path.join(os.tmpdir(), 'assets-out-')),
    });

    expect(result.warnings.some((item) => item.includes('content-type'))).toBe(true);
  });
});
