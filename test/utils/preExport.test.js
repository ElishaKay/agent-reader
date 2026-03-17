import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockedExporter = vi.hoisted(() => ({
  exportPDF: vi.fn(),
  exportDOCXFromHTML: vi.fn(),
}));

vi.mock('../../src/core/exporter.js', () => mockedExporter);

import { injectManifest, preExportFiles } from '../../src/utils/preExport.js';

describe('preExportFiles', () => {
  beforeEach(() => {
    mockedExporter.exportPDF.mockReset();
    mockedExporter.exportDOCXFromHTML.mockReset();

    mockedExporter.exportPDF.mockImplementation(async (_html, options = {}) => {
      const pdfPath = path.join(path.resolve(options.outDir), options.fileName || 'rendered.pdf');
      await fs.writeFile(pdfPath, Buffer.from('pdf'));
      return { pdfPath, size: 3, warnings: [] };
    });

    mockedExporter.exportDOCXFromHTML.mockImplementation(async (_html, options = {}) => {
      const docxPath = path.join(path.resolve(options.outDir), options.fileName || 'rendered.docx');
      await fs.writeFile(docxPath, Buffer.from('docx'));
      return { docxPath, size: 4, warnings: [] };
    });
  });

  it('builds manifest paths from the html basename', async () => {
    const outDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pre-export-'));
    const htmlPath = path.join(outDir, 'rendered.html');

    const result = await preExportFiles(htmlPath, '<html></html>', outDir, ['pdf', 'docx']);

    expect(result.manifest).toMatchObject({
      name: 'rendered',
      pdf: './rendered.pdf',
      docx: './rendered.docx',
    });
    expect(result.manifest.docxBase64).toBeTruthy();
    expect(result.exportFiles.pdf).toBe(path.join(outDir, 'rendered.pdf'));
    expect(result.exportFiles.docx).toBe(path.join(outDir, 'rendered.docx'));
  });

  it('records warnings and continues when one format fails', async () => {
    const outDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pre-export-'));
    const htmlPath = path.join(outDir, 'report.html');
    mockedExporter.exportPDF.mockRejectedValueOnce(new Error('no browser'));

    const result = await preExportFiles(htmlPath, '<html></html>', outDir, ['pdf', 'docx']);

    expect(result.manifest).toMatchObject({
      name: 'report',
      docx: './report.docx',
    });
    expect(result.manifest.docxBase64).toBeTruthy();
    expect(result.warnings).toContain('pre_export_pdf_failed:no browser');
    expect(result.exportFiles.docx).toBe(path.join(outDir, 'report.docx'));
  });
});

describe('injectManifest', () => {
  it('replaces the template placeholder', () => {
    const html = '<script>window.__EXPORT_MANIFEST__ = {{EXPORT_MANIFEST_JSON}};</script>';
    expect(injectManifest(html, { name: 'rendered', pdf: './rendered.pdf' }))
      .toContain('window.__EXPORT_MANIFEST__ = {"name":"rendered","pdf":"./rendered.pdf"};');
  });

  it('replaces an existing default manifest object', () => {
    const html = '<script>window.__EXPORT_MANIFEST__ = {};</script>';
    expect(injectManifest(html, { name: 'rendered', docx: './rendered.docx' }))
      .toContain('window.__EXPORT_MANIFEST__ = {"name":"rendered","docx":"./rendered.docx"};');
  });

  it('escapes manifest JSON so filenames cannot break out of the inline script', () => {
    const html = '<script>window.__EXPORT_MANIFEST__ = {{EXPORT_MANIFEST_JSON}};</script>';
    const injected = injectManifest(html, {
      name: 'evil</script><script>alert(1)</script>',
      pdf: './evil.pdf',
    });

    expect(injected).not.toContain('</script><script>alert(1)</script>');
    expect(injected).toContain('"name":"evil\\u003C/script\\u003E\\u003Cscript\\u003Ealert(1)\\u003C/script\\u003E"');
  });
});
