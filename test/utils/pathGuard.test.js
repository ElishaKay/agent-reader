import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { assertWithinBase } from '../../src/utils/pathGuard.js';

describe('assertWithinBase', () => {
  it('allows a normal child path', async () => {
    const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), 'guard-base-'));
    const childPath = path.join(baseDir, 'child.txt');
    await fs.writeFile(childPath, 'ok');
    await expect(assertWithinBase(childPath, baseDir)).resolves.toBe(true);
  });

  it('blocks ../../ traversal', async () => {
    const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), 'guard-base-'));
    const target = path.resolve(baseDir, '../../etc/passwd');
    await expect(assertWithinBase(target, baseDir)).resolves.toBe(false);
  });

  it('blocks sibling traversal', async () => {
    const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'guard-root-'));
    const baseDir = path.join(rootDir, 'workspace');
    const siblingDir = path.join(rootDir, 'sibling');
    await fs.mkdir(baseDir);
    await fs.mkdir(siblingDir);
    const target = path.join(siblingDir, 'file.txt');
    await fs.writeFile(target, 'x');
    await expect(assertWithinBase(target, baseDir)).resolves.toBe(false);
  });

  it('blocks same-prefix directories outside base', async () => {
    const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'guard-prefix-'));
    const baseDir = path.join(rootDir, 'workspace');
    const fakeDir = path.join(rootDir, 'workspace_hacked');
    await fs.mkdir(baseDir);
    await fs.mkdir(fakeDir);
    const target = path.join(fakeDir, 'x.txt');
    await fs.writeFile(target, 'x');
    await expect(assertWithinBase(target, baseDir)).resolves.toBe(false);
  });

  it('allows ENOENT targets when nearest existing parent is inside base', async () => {
    const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), 'guard-enoent-'));
    const target = path.join(baseDir, 'nested', 'missing.txt');
    await expect(assertWithinBase(target, baseDir)).resolves.toBe(true);
  });

  it('blocks symlink that points outside base', async () => {
    const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'guard-link-'));
    const baseDir = path.join(rootDir, 'base');
    const outsideDir = path.join(rootDir, 'outside');
    await fs.mkdir(baseDir);
    await fs.mkdir(outsideDir);

    const outsideFile = path.join(outsideDir, 'secret.txt');
    await fs.writeFile(outsideFile, 'secret');
    const symlinkPath = path.join(baseDir, 'outside-link.txt');

    try {
      await fs.symlink(outsideFile, symlinkPath);
    } catch {
      return;
    }

    await expect(assertWithinBase(symlinkPath, baseDir)).resolves.toBe(false);
  });
});
