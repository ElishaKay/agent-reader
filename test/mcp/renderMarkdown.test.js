import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockedRenderer = vi.hoisted(() => ({
  renderMarkdown: vi.fn(),
}));

const mockedOutput = vi.hoisted(() => ({
  createOutputDir: vi.fn(),
}));

const mockedPreExport = vi.hoisted(() => ({
  injectManifest: vi.fn((html, manifest) =>
    html.replace('window.__EXPORT_MANIFEST__ = {};', `window.__EXPORT_MANIFEST__ = ${JSON.stringify(manifest)};`)),
  normalizePreExportFormats: vi.fn((formats = []) => [...formats]),
  preExportFiles: vi.fn(),
}));

vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: class {
    registerTool() {}
    async connect() {}
  },
}));

vi.mock('@modelcontextprotocol/sdk/server/stdio.js', () => ({
  StdioServerTransport: class {},
}));

vi.mock('../../src/core/renderer.js', () => mockedRenderer);
vi.mock('../../src/utils/output.js', () => mockedOutput);
vi.mock('../../src/utils/preExport.js', () => mockedPreExport);
vi.mock('../../src/core/exporter.js', () => ({
  exportDOCX: vi.fn(),
  exportPDF: vi.fn(),
  resolveSandboxMode: vi.fn(() => 'auto'),
}));
vi.mock('../../src/core/slideshow.js', () => ({
  createSlideshow: vi.fn(),
}));
vi.mock('../../src/core/opener.js', () => ({
  openTarget: vi.fn(),
}));
vi.mock('../../src/utils/preferences.js', () => ({
  getPreferencesPath: vi.fn(() => '/tmp/preferences.json'),
  loadPreferences: vi.fn(async () => ({ default_open_mode: 'web', default_theme: 'light' })),
  normalizeOpenMode: vi.fn((value) => value),
  updatePreferences: vi.fn(async (updates) => updates),
}));

import { handleRenderMarkdown } from '../../src/mcp/server.js';

const BASE_HTML = '<!doctype html><html><head><script>window.__EXPORT_MANIFEST__ = {};</script></head><body><h1>Title</h1></body></html>';

describe('handleRenderMarkdown', () => {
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

  it('defaults to pre-generating PDF+DOCX for file outputs', async () => {
    const outputDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mcp-render-'));
    mockedOutput.createOutputDir.mockResolvedValue(outputDir);
    mockedPreExport.preExportFiles.mockResolvedValue({
      manifest: { name: 'rendered', pdf: './rendered.pdf', docx: './rendered.docx' },
      warnings: [],
      exportFiles: { pdf: path.join(outputDir, 'rendered.pdf'), docx: path.join(outputDir, 'rendered.docx') },
    });

    const result = await handleRenderMarkdown({ content: '# Hello' });
    const payload = result.structuredContent;
    const finalHtml = await fs.readFile(payload.html_path, 'utf8');

    expect(mockedPreExport.preExportFiles).toHaveBeenCalledWith(
      path.join(outputDir, 'rendered.html'),
      BASE_HTML,
      outputDir,
      ['pdf', 'docx'],
      { sandbox: 'auto' },
    );
    expect(payload.export_files).toEqual({
      pdf: path.join(outputDir, 'rendered.pdf'),
      docx: path.join(outputDir, 'rendered.docx'),
    });
    expect(finalHtml).toContain('"pdf":"./rendered.pdf"');
    expect(finalHtml).toContain('"docx":"./rendered.docx"');
  });

  it('supports explicit pdf+docx pre-export', async () => {
    const outputDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mcp-render-'));
    mockedOutput.createOutputDir.mockResolvedValue(outputDir);
    mockedPreExport.preExportFiles.mockResolvedValue({
      manifest: { name: 'rendered', pdf: './rendered.pdf', docx: './rendered.docx' },
      warnings: [],
      exportFiles: {
        pdf: path.join(outputDir, 'rendered.pdf'),
        docx: path.join(outputDir, 'rendered.docx'),
      },
    });

    const result = await handleRenderMarkdown({
      content: '# Hello',
      pre_export: ['pdf', 'docx'],
    });

    expect(result.structuredContent.export_files).toEqual({
      pdf: path.join(outputDir, 'rendered.pdf'),
      docx: path.join(outputDir, 'rendered.docx'),
    });
    expect(mockedPreExport.preExportFiles.mock.calls[0][3]).toEqual(['pdf', 'docx']);
  });

  it('keeps manifest empty when pre_export is explicitly empty', async () => {
    const outputDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mcp-render-'));
    mockedOutput.createOutputDir.mockResolvedValue(outputDir);

    const result = await handleRenderMarkdown({
      content: '# Hello',
      pre_export: [],
    });
    const payload = result.structuredContent;
    const finalHtml = await fs.readFile(payload.html_path, 'utf8');

    expect(mockedPreExport.preExportFiles).not.toHaveBeenCalled();
    expect(payload.export_files).toEqual({});
    expect(finalHtml).toContain('window.__EXPORT_MANIFEST__ = {};');
  });

  it('preserves inline return_content behavior when pre_export is not set', async () => {
    const result = await handleRenderMarkdown({
      content: '# Hello',
      return_content: true,
    });

    expect(result.structuredContent.content_data).toContain('window.__EXPORT_MANIFEST__ = {};');
    expect(result.structuredContent.export_files).toEqual({});
    expect(mockedPreExport.preExportFiles).not.toHaveBeenCalled();
  });

  it('forces file output when return_content and pre_export are both set', async () => {
    const outputDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mcp-render-'));
    mockedOutput.createOutputDir.mockResolvedValue(outputDir);
    mockedPreExport.preExportFiles.mockResolvedValue({
      manifest: { name: 'rendered', pdf: './rendered.pdf' },
      warnings: [],
      exportFiles: { pdf: path.join(outputDir, 'rendered.pdf') },
    });

    const result = await handleRenderMarkdown({
      content: '# Hello',
      return_content: true,
      pre_export: ['pdf'],
    });

    expect(result.structuredContent.html_path).toBe(path.join(outputDir, 'rendered.html'));
    expect(result.structuredContent.warnings).toContain('pre_export_overrides_return_content');
  });

  it('keeps the main flow alive when pre-export reports warnings', async () => {
    const outputDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mcp-render-'));
    mockedOutput.createOutputDir.mockResolvedValue(outputDir);
    mockedPreExport.preExportFiles.mockResolvedValue({
      manifest: {},
      warnings: ['pre_export_pdf_failed:no browser'],
      exportFiles: {},
    });

    const result = await handleRenderMarkdown({ content: '# Hello' });

    expect(result.structuredContent.html_path).toBe(path.join(outputDir, 'rendered.html'));
    expect(result.structuredContent.warnings).toContain('pre_export_pdf_failed:no browser');
  });
});
