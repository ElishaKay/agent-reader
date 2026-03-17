import { promises as fs } from 'node:fs';
import path from 'node:path';
import { exportDOCXFromHTML, exportPDF } from '../core/exporter.js';

const SUPPORTED_PRE_EXPORT_FORMATS = new Set(['pdf', 'docx']);
const MANIFEST_PLACEHOLDER = '{{EXPORT_MANIFEST_JSON}}';

function serializeManifestForInlineScript(manifest = {}) {
  return JSON.stringify(manifest && Object.keys(manifest).length > 0 ? manifest : {})
    .replace(/</g, '\\u003C')
    .replace(/>/g, '\\u003E')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function normalizePreExportFormats(formats = []) {
  if (!Array.isArray(formats)) {
    throw new Error('pre_export formats must be an array');
  }

  const normalized = [];
  for (const format of formats) {
    const value = String(format || '').trim().toLowerCase();
    if (!value) {
      continue;
    }
    if (!SUPPORTED_PRE_EXPORT_FORMATS.has(value)) {
      throw new Error(`unsupported pre-export format: ${format}`);
    }
    if (!normalized.includes(value)) {
      normalized.push(value);
    }
  }

  return normalized;
}

export async function preExportFiles(htmlPath, html, outputDir, formats, options = {}) {
  const normalizedFormats = normalizePreExportFormats(formats);
  const fileBaseName = path.parse(htmlPath).name;
  const warnings = [];
  const exportFiles = {};
  const manifest = {};

  for (const format of normalizedFormats) {
    const fileName = `${fileBaseName}.${format}`;

    try {
      if (format === 'pdf') {
        const result = await exportPDF(html, {
          pageSize: options.pageSize || 'A4',
          outDir: outputDir,
          fileName,
          htmlPath,
          sandbox: options.sandbox,
        });
        warnings.push(...(result.warnings || []));
        exportFiles.pdf = result.pdfPath;
        continue;
      }

      const result = await exportDOCXFromHTML(html, {
        htmlPath,
        baseDir: outputDir,
        outDir: outputDir,
        fileName,
        sandbox: options.sandbox,
      });
      warnings.push(...(result.warnings || []));
      exportFiles.docx = result.docxPath;
    } catch (error) {
      warnings.push(`pre_export_${format}_failed:${error.message}`);
    }
  }

  if (Object.keys(exportFiles).length > 0) {
    manifest.name = fileBaseName;
    if (exportFiles.pdf) {
      manifest.pdf = `./${path.basename(exportFiles.pdf)}`;
    }
    if (exportFiles.docx) {
      manifest.docx = `./${path.basename(exportFiles.docx)}`;
      // Embed docx as base64 so file:// downloads work without external files
      try {
        const docxBuf = await fs.readFile(exportFiles.docx);
        manifest.docxBase64 = docxBuf.toString('base64');
      } catch (_) {
        // If read fails, fall back to file path only
      }
    }
  }

  return {
    manifest,
    warnings,
    exportFiles,
  };
}

export function injectManifest(html, manifest = {}) {
  const payload = serializeManifestForInlineScript(manifest);

  if (html.includes(MANIFEST_PLACEHOLDER)) {
    return html.replace(MANIFEST_PLACEHOLDER, payload);
  }

  return html.replace(
    /(window\.__EXPORT_MANIFEST__\s*=\s*)(\{.*?\}|null|undefined)(\s*;)/,
    `$1${payload}$3`,
  );
}
