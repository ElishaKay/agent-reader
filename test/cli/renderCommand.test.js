import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockedRenderer = vi.hoisted(() => ({
  renderMarkdown: vi.fn(),
}));

const mockedOutput = vi.hoisted(() => ({
  cleanOldOutputs: vi.fn(),
  createOutputDir: vi.fn(),
}));

const mockedPreExport = vi.hoisted(() => ({
  injectManifest: vi.fn((html, manifest) =>
    html.replace('window.__EXPORT_MANIFEST__ = {};', `window.__EXPORT_MANIFEST__ = ${JSON.stringify(manifest)};`)),
  normalizePreExportFormats: vi.fn((formats = []) => {
    const normalized = formats.map((item) => String(item).trim().toLowerCase()).filter(Boolean);
    for (const format of normalized) {
      if (!['pdf', 'docx'].includes(format)) {
        throw new Error(`unsupported pre-export format: ${format}`);
      }
    }
    return normalized;
  }),
  preExportFiles: vi.fn(),
}));

vi.mock('../../src/core/renderer.js', () => mockedRenderer);
vi.mock('../../src/utils/output.js', () => mockedOutput);
vi.mock('../../src/utils/preExport.js', () => mockedPreExport);
vi.mock('../../src/core/exporter.js', () => ({
  checkPandoc: vi.fn(),
  checkPuppeteer: vi.fn(),
  exportDOCX: vi.fn(),
  exportDOCXFromHTML: vi.fn(),
  exportPDF: vi.fn(),
  resolveSandboxMode: vi.fn(() => 'auto'),
}));
vi.mock('../../src/core/opener.js', () => ({
  openTarget: vi.fn(),
}));
vi.mock('../../src/utils/logger.js', () => ({
  createLogger: vi.fn(() => ({
    patchConsole: () => () => {},
    json: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
  })),
}));
vi.mock('../../src/utils/preferences.js', () => ({
  getPreferencesPath: vi.fn(() => '/tmp/preferences.json'),
  loadPreferences: vi.fn(async () => ({ default_open_mode: 'web', default_theme: 'light' })),
  normalizeOpenMode: vi.fn((value) => value),
  savePreferences: vi.fn(),
  updatePreferences: vi.fn(),
}));
vi.mock('../../src/utils/server.js', () => ({
  startStaticServer: vi.fn(),
  waitForServerExit: vi.fn(),
}));

import { renderCommand } from '../../src/cli/commands.js';

const BASE_HTML = '<!doctype html><html><head><script>window.__EXPORT_MANIFEST__ = {};</script></head><body>Hello</body></html>';

describe('renderCommand pre-export', () => {
  beforeEach(() => {
    mockedRenderer.renderMarkdown.mockReset();
    mockedOutput.createOutputDir.mockReset();
    mockedPreExport.preExportFiles.mockReset();
    mockedPreExport.injectManifest.mockClear();
    mockedPreExport.normalizePreExportFormats.mockClear();

    mockedRenderer.renderMarkdown.mockResolvedValue({
      html: BASE_HTML,
      warnings: [],
      assets: [],
      toc: [],
    });
  });

  it('pre-generates requested formats when --pre-export is provided', async () => {
    const sourceDir = await fs.mkdtemp(path.join(os.tmpdir(), 'render-cli-src-'));
    const outDir = await fs.mkdtemp(path.join(os.tmpdir(), 'render-cli-out-'));
    const sourcePath = path.join(sourceDir, 'report.md');
    await fs.writeFile(sourcePath, '# Hello', 'utf8');

    mockedOutput.createOutputDir.mockResolvedValue(outDir);
    mockedPreExport.preExportFiles.mockImplementation(async (htmlPath) => {
      await expect(fs.access(htmlPath)).resolves.toBeUndefined();
      return {
        manifest: { name: 'report', pdf: './report.pdf', docx: './report.docx' },
        warnings: [],
        exportFiles: {
          pdf: path.join(outDir, 'report.pdf'),
          docx: path.join(outDir, 'report.docx'),
        },
      };
    });

    const payload = await renderCommand(sourcePath, {
      open: false,
      serve: false,
      fetchRemote: false,
      preExport: 'pdf,docx',
    });

    expect(mockedPreExport.preExportFiles).toHaveBeenCalledWith(
      path.join(outDir, 'report.html'),
      BASE_HTML,
      outDir,
      ['pdf', 'docx'],
      expect.objectContaining({ sandbox: 'auto' }),
    );
    expect(payload.export_files).toEqual({
      pdf: path.join(outDir, 'report.pdf'),
      docx: path.join(outDir, 'report.docx'),
    });
  });

  it('rejects invalid --pre-export values', async () => {
    const sourceDir = await fs.mkdtemp(path.join(os.tmpdir(), 'render-cli-src-'));
    const outDir = await fs.mkdtemp(path.join(os.tmpdir(), 'render-cli-out-'));
    const sourcePath = path.join(sourceDir, 'report.md');
    await fs.writeFile(sourcePath, '# Hello', 'utf8');

    mockedOutput.createOutputDir.mockResolvedValue(outDir);

    await expect(renderCommand(sourcePath, {
      open: false,
      serve: false,
      fetchRemote: false,
      preExport: 'invalid',
    })).rejects.toThrow('unsupported pre-export format: invalid');
  });

  it('pre-generates pdf+docx by default when --pre-export is omitted', async () => {
    const sourceDir = await fs.mkdtemp(path.join(os.tmpdir(), 'render-cli-src-'));
    const outDir = await fs.mkdtemp(path.join(os.tmpdir(), 'render-cli-out-'));
    const sourcePath = path.join(sourceDir, 'report.md');
    await fs.writeFile(sourcePath, '# Hello', 'utf8');

    mockedOutput.createOutputDir.mockResolvedValue(outDir);
    mockedPreExport.preExportFiles.mockResolvedValue({
      manifest: { name: 'report', pdf: './report.pdf', docx: './report.docx' },
      warnings: [],
      exportFiles: { pdf: path.join(outDir, 'report.pdf'), docx: path.join(outDir, 'report.docx') },
    });

    const payload = await renderCommand(sourcePath, {
      open: false,
      serve: false,
      fetchRemote: false,
    });

    expect(mockedPreExport.preExportFiles).toHaveBeenCalled();
    expect(payload.export_files).toEqual({
      pdf: path.join(outDir, 'report.pdf'),
      docx: path.join(outDir, 'report.docx'),
    });
  });
});
