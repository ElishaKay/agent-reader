import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import MarkdownIt from 'markdown-it';
import { ExternalHyperlink, TextRun } from 'docx';
import { describe, expect, it } from 'vitest';
import {
  createPandocFallbackWarnings,
  detectContainerEnv,
  exportPDF,
  getPandocInstallHint,
  getSandboxArgs,
  inlineToDocxRuns,
  resolveSandboxMode,
} from '../../src/core/exporter.js';

const parser = new MarkdownIt({ html: false, linkify: true, typographer: true });

function firstInlineToken(markdown) {
  const token = parser.parse(markdown, {}).find((item) => item.type === 'inline');
  if (!token) {
    throw new Error(`no inline token found for: ${markdown}`);
  }
  return token;
}

function runPropertyKeys(run) {
  return run.properties?.root?.map((item) => item.rootKey) || [];
}

function runText(run) {
  const textNode = run.root.find((item) => item.rootKey === 'w:t');
  if (!textNode) {
    return '';
  }
  const maybeText = textNode.root[textNode.root.length - 1];
  return typeof maybeText === 'string' ? maybeText : '';
}

describe('detectContainerEnv', () => {
  it('returns true when CI=true', () => {
    const result = detectContainerEnv({
      env: { CI: 'true' },
      fileExists: () => false,
      getuid: () => 1000,
    });
    expect(result).toBe(true);
  });

  it('returns false when no markers exist', () => {
    const result = detectContainerEnv({
      env: {},
      fileExists: () => false,
      getuid: () => 1000,
    });
    expect(result).toBe(false);
  });

  it('does not crash when getuid is unavailable', () => {
    expect(() => detectContainerEnv({
      env: {},
      fileExists: () => false,
      getuid: undefined,
    })).not.toThrow();
    expect(detectContainerEnv({
      env: {},
      fileExists: () => false,
      getuid: undefined,
    })).toBe(false);
  });
});

describe('sandbox mode and args', () => {
  it('resolves precedence explicit > env > auto', () => {
    expect(resolveSandboxMode('off', { AGENT_READER_SANDBOX: 'on' })).toBe('off');
    expect(resolveSandboxMode(undefined, { AGENT_READER_SANDBOX: 'off' })).toBe('off');
    expect(resolveSandboxMode(undefined, { AGENT_READER_SANDBOX: 'invalid' })).toBe('auto');
  });

  it('returns empty args for sandbox=on', () => {
    expect(getSandboxArgs('on')).toEqual([]);
  });

  it('returns disable args for sandbox=off', () => {
    expect(getSandboxArgs('off')).toEqual([
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
    ]);
  });

  it('returns disable args for sandbox=auto in container', () => {
    const args = getSandboxArgs('auto', {
      env: { CI: 'true' },
      fileExists: () => false,
      getuid: () => 1000,
    });
    expect(args).toEqual([
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
    ]);
  });

  it('returns empty args for sandbox=auto outside container', () => {
    const args = getSandboxArgs('auto', {
      env: {},
      fileExists: () => false,
      getuid: () => 1000,
    });
    expect(args).toEqual([]);
  });
});

describe('inlineToDocxRuns', () => {
  it('maps bold markdown to a bold run', () => {
    const runs = inlineToDocxRuns(firstInlineToken('**bold**'));
    expect(runs).toHaveLength(1);
    expect(runs[0]).toBeInstanceOf(TextRun);
    expect(runPropertyKeys(runs[0])).toContain('w:b');
    expect(runText(runs[0])).toBe('bold');
  });

  it('maps italic markdown to an italic run', () => {
    const runs = inlineToDocxRuns(firstInlineToken('*italic*'));
    expect(runs).toHaveLength(1);
    expect(runPropertyKeys(runs[0])).toContain('w:i');
    expect(runText(runs[0])).toBe('italic');
  });

  it('maps inline code to a monospace run with shading', () => {
    const runs = inlineToDocxRuns(firstInlineToken('`code`'));
    expect(runs).toHaveLength(1);
    expect(runPropertyKeys(runs[0])).toContain('w:rFonts');
    expect(runPropertyKeys(runs[0])).toContain('w:shd');
    expect(runText(runs[0])).toBe('code');
  });

  it('maps markdown links to ExternalHyperlink', () => {
    const runs = inlineToDocxRuns(firstInlineToken('[link](https://example.com)'));
    expect(runs).toHaveLength(1);
    expect(runs[0]).toBeInstanceOf(ExternalHyperlink);
    expect(runs[0].options.link).toBe('https://example.com');
  });

  it('keeps nested bold + code styles', () => {
    const runs = inlineToDocxRuns(firstInlineToken('**bold `code` bold**'));
    const codeRun = runs.find((run) => run instanceof TextRun && runText(run) === 'code');
    expect(codeRun).toBeTruthy();
    expect(runPropertyKeys(codeRun)).toContain('w:rFonts');
    expect(runPropertyKeys(codeRun)).toContain('w:b');
  });

  it('keeps plain text unchanged', () => {
    const runs = inlineToDocxRuns(firstInlineToken('plain text'));
    expect(runs).toHaveLength(1);
    expect(runText(runs[0])).toBe('plain text');
  });
});

describe('pandoc hint helpers', () => {
  it('returns per-platform install hints', () => {
    expect(getPandocInstallHint('darwin')).toContain('brew install pandoc');
    expect(getPandocInstallHint('win32')).toContain('winget install pandoc');
    expect(getPandocInstallHint('linux')).toContain('apt-get install pandoc');
  });

  it('returns machine-readable and human-readable fallback warnings', () => {
    const warnings = createPandocFallbackWarnings('win32');
    expect(warnings[0]).toBe('pandoc_not_found');
    expect(warnings[1]).toContain('winget install pandoc');
  });
});

function createMockPuppeteer({ failOnLaunchCalls = [] } = {}) {
  const launchArgsCalls = [];
  const evaluateCalls = [];
  let launchCount = 0;

  const page = {
    goto: async () => {},
    setContent: async () => {},
    evaluate: async (script) => {
      evaluateCalls.push(typeof script === 'function' ? script.toString() : String(script));
    },
    addStyleTag: async () => {},
    pdf: async ({ path: pdfPath }) => {
      await fs.writeFile(pdfPath, Buffer.from('PDF'));
    },
  };

  const puppeteer = {
    launch: async ({ args }) => {
      launchCount += 1;
      launchArgsCalls.push(args);
      if (failOnLaunchCalls.includes(launchCount)) {
        throw new Error(`launch failed #${launchCount}`);
      }
      return {
        newPage: async () => page,
        close: async () => {},
      };
    },
  };

  return {
    puppeteer,
    launchArgsCalls,
    evaluateCalls,
  };
}

describe('exportPDF sandbox fallback', () => {
  it('retries with no-sandbox once when auto mode fails initially', async () => {
    const outDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pdf-retry-'));
    const mocked = createMockPuppeteer({ failOnLaunchCalls: [1] });

    const result = await exportPDF('<h1>hello</h1>', {
      outDir,
      fileName: 'retry.pdf',
      sandbox: 'auto',
      sandboxRuntime: { env: {}, fileExists: () => false, getuid: () => 1000 },
      puppeteerInstance: mocked.puppeteer,
    });

    expect(mocked.launchArgsCalls).toHaveLength(2);
    expect(mocked.launchArgsCalls[0]).not.toContain('--no-sandbox');
    expect(mocked.launchArgsCalls[1]).toContain('--no-sandbox');
    expect(result.warnings).toContain('sandbox_auto_retry_off');
    expect(result.size).toBeGreaterThan(0);
  });

  it('does not retry when sandbox mode is forced on', async () => {
    const outDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pdf-on-'));
    const mocked = createMockPuppeteer({ failOnLaunchCalls: [1] });

    await expect(exportPDF('<h1>hello</h1>', {
      outDir,
      fileName: 'on.pdf',
      sandbox: 'on',
      sandboxRuntime: { env: {}, fileExists: () => false, getuid: () => 1000 },
      puppeteerInstance: mocked.puppeteer,
    })).rejects.toThrow('launch failed #1');

    expect(mocked.launchArgsCalls).toHaveLength(1);
  });

  it('does not retry when auto mode already selected no-sandbox', async () => {
    const outDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pdf-auto-off-'));
    const mocked = createMockPuppeteer({ failOnLaunchCalls: [1] });

    await expect(exportPDF('<h1>hello</h1>', {
      outDir,
      fileName: 'auto-off.pdf',
      sandbox: 'auto',
      sandboxRuntime: { env: { CI: 'true' }, fileExists: () => false, getuid: () => 1000 },
      puppeteerInstance: mocked.puppeteer,
    })).rejects.toThrow('launch failed #1');

    expect(mocked.launchArgsCalls).toHaveLength(1);
    expect(mocked.launchArgsCalls[0]).toContain('--no-sandbox');
  });
});

describe('exportPDF landscape stability', () => {
  it('does not run landscape image recompression script', async () => {
    const outDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pdf-landscape-'));
    const mocked = createMockPuppeteer();

    const result = await exportPDF('<h1>slides</h1>', {
      outDir,
      fileName: 'slides.pdf',
      landscape: true,
      puppeteerInstance: mocked.puppeteer,
    });

    expect(result.size).toBeGreaterThan(0);
    expect(mocked.launchArgsCalls).toHaveLength(1);
    expect(mocked.launchArgsCalls[0]).toContain('--allow-file-access-from-files');
    expect(mocked.evaluateCalls.length).toBeGreaterThanOrEqual(1);
    expect(mocked.evaluateCalls.join('\n')).not.toContain('toDataURL');
    expect(mocked.evaluateCalls.join('\n')).not.toContain('createElement(\'canvas\')');
  });
});
