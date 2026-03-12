import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { cleanOldOutputs, createOutputDir } from '../../src/utils/output.js';

describe('output utils', () => {
  it('creates unique output directories', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'output-util-'));
    const dirs = await Promise.all([
      createOutputDir('demo', root),
      createOutputDir('demo', root),
      createOutputDir('demo', root),
    ]);

    expect(new Set(dirs).size).toBe(3);
  });

  it('cleans only expired directories', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'output-util-'));
    const expired = await createOutputDir('expired', root);
    const fresh = await createOutputDir('fresh', root);

    const oldDate = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
    await fs.utimes(expired, oldDate, oldDate);

    const result = await cleanOldOutputs(7, root);

    expect(result.deletedCount).toBe(1);
    await expect(fs.stat(fresh)).resolves.toBeTruthy();
    await expect(fs.stat(expired)).rejects.toThrow();
  });
});
