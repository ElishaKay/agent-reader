import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { openTarget } from '../../src/core/opener.js';

describe('openTarget', () => {
  it('opens markdown with web mode by default', async () => {
    const outDir = await fs.mkdtemp(path.join(os.tmpdir(), 'opener-test-'));
    const result = await openTarget('test/fixtures/basic.md', {
      mode: 'auto',
      defaultMode: 'web',
      outDir,
    });

    expect(result.format).toBe('html');
    expect(result.path).toContain('.html');
    expect(result.resolved_mode).toBe('web');
  });

  it('falls back to ppt for image directory', async () => {
    const outDir = await fs.mkdtemp(path.join(os.tmpdir(), 'opener-test-'));
    const result = await openTarget('test/fixtures/images', {
      mode: 'pdf',
      outDir,
    });

    expect(result.format).toBe('html');
    expect(result.resolved_mode).toBe('ppt');
    expect(result.warnings.some((item) => item.includes('fallback_ppt'))).toBe(true);
  });

  it('returns content for html file when requested', async () => {
    const outDir = await fs.mkdtemp(path.join(os.tmpdir(), 'opener-test-'));
    const htmlPath = path.join(outDir, 'demo.html');
    await fs.writeFile(htmlPath, '<h1>Hello</h1>', 'utf8');

    const result = await openTarget(htmlPath, {
      returnContent: true,
      maxContentBytes: 1024,
    });

    expect(result.format).toBe('html');
    expect(result.content_data).toContain('Hello');
  });
});
