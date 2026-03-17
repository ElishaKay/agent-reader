import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execa } from 'execa';
import { describe, expect, it } from 'vitest';

const BIN_PATH = path.resolve('bin/agent-reader.js');

describe('CLI commands', () => {
  it('renders from stdin in agent json mode', async () => {
    const outDir = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-reader-cli-'));

    const result = await execa('node', [
      BIN_PATH,
      'render',
      '--stdin',
      '--base-dir',
      process.cwd(),
      '--profile',
      'agent',
      '--json',
      '--out-dir',
      outDir,
      '--pre-export',
      'none',
    ], {
      input: '# Hello',
      reject: false,
    });

    expect(result.exitCode).toBe(0);
    const payload = JSON.parse(result.stdout.trim());
    expect(payload.format).toBe('html');
    expect(payload.path).toContain(outDir);
  });

  it('doctor returns json status', async () => {
    const result = await execa('node', [BIN_PATH, 'doctor', '--json', '--profile', 'agent']);
    const payload = JSON.parse(result.stdout.trim());
    expect(Array.isArray(payload.checks)).toBe(true);
  });

  it('open command follows setup preference', async () => {
    const homeDir = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-reader-home-'));
    const sharedEnv = {
      ...process.env,
      HOME: homeDir,
    };

    await execa('node', [
      BIN_PATH,
      'setup',
      '--default-open',
      'word',
      '--profile',
      'agent',
      '--json',
    ], { env: sharedEnv });

    const result = await execa('node', [
      BIN_PATH,
      'open',
      'test/fixtures/basic.md',
      '--profile',
      'agent',
      '--json',
      '--no-open',
    ], { env: sharedEnv });

    const payload = JSON.parse(result.stdout.trim());
    expect(payload.format).toBe('docx');
    expect(payload.resolved_mode).toBe('word');
  });
});
