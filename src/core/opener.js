import { promises as fs } from 'node:fs';
import path from 'node:path';
import { createOutputDir } from '../utils/output.js';
import { normalizeOpenMode } from '../utils/preferences.js';
import { renderMarkdown } from './renderer.js';
import { exportDOCX, exportPDF, resolveSandboxMode } from './exporter.js';
import { createSlideshow } from './slideshow.js';

const MARKDOWN_EXTENSIONS = new Set(['.md', '.markdown', '.mdown', '.mdx']);
const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp']);
const OPENABLE_EXTENSIONS = new Set(['.html', '.htm', '.pdf', '.docx']);

function extOf(targetPath) {
  return path.extname(targetPath).toLowerCase();
}

async function detectTargetKind(targetPath) {
  const stat = await fs.stat(targetPath);

  if (stat.isDirectory()) {
    const entries = await fs.readdir(targetPath, { withFileTypes: true });
    const hasImage = entries.some((entry) => entry.isFile() && IMAGE_EXTENSIONS.has(extOf(entry.name)));
    return {
      kind: hasImage ? 'image_directory' : 'directory',
      stat,
      extension: '',
    };
  }

  if (!stat.isFile()) {
    return {
      kind: 'unknown',
      stat,
      extension: '',
    };
  }

  const extension = extOf(targetPath);
  if (MARKDOWN_EXTENSIONS.has(extension)) {
    return { kind: 'markdown', stat, extension };
  }
  if (OPENABLE_EXTENSIONS.has(extension)) {
    return { kind: 'openable_file', stat, extension };
  }
  if (IMAGE_EXTENSIONS.has(extension)) {
    return { kind: 'image_file', stat, extension };
  }

  return { kind: 'file', stat, extension };
}

function toBase64WithLimit(buffer, maxContentBytes, warnings) {
  const encoded = buffer.toString('base64');
  if (Buffer.byteLength(encoded, 'utf8') > maxContentBytes) {
    warnings.push('content_too_large');
    return null;
  }
  return encoded;
}

function toTextWithLimit(text, maxContentBytes, warnings) {
  if (Buffer.byteLength(text, 'utf8') > maxContentBytes) {
    warnings.push('content_too_large');
    return null;
  }
  return text;
}

function fileFormatFromExtension(extension) {
  if (extension === '.pdf') return 'pdf';
  if (extension === '.docx') return 'docx';
  return 'html';
}

function withUniqueWarnings(payload) {
  return {
    ...payload,
    warnings: [...new Set(payload.warnings || [])],
  };
}

export async function openTarget(targetPath, options = {}) {
  const resolvedPath = path.resolve(targetPath);
  const target = await detectTargetKind(resolvedPath);

  const warnings = [];
  const {
    mode = 'auto',
    defaultMode = 'web',
    theme = 'light',
    outDir,
    autoPlay,
    pageSize = 'A4',
    fetchRemote = true,
    returnContent = false,
    maxContentBytes = 50 * 1024 * 1024,
    sandbox,
  } = options;
  const resolvedSandbox = resolveSandboxMode(sandbox, process.env);

  const requestedMode = normalizeOpenMode(mode, 'auto');
  const preferredMode = requestedMode === 'auto'
    ? normalizeOpenMode(defaultMode, 'web')
    : requestedMode;

  if (target.kind === 'directory') {
    throw new Error(`directory has no supported images: ${resolvedPath}`);
  }

  if (target.kind === 'openable_file' || target.kind === 'file' || target.kind === 'image_file') {
    const format = target.kind === 'openable_file'
      ? fileFormatFromExtension(target.extension)
      : 'file';

    if (!returnContent || format === 'file') {
      return withUniqueWarnings({
        path: resolvedPath,
        format,
        size: target.stat.size,
        warnings,
        resolved_mode: 'direct',
      });
    }

    const fileBuffer = await fs.readFile(resolvedPath);
    if (format === 'html') {
      const text = toTextWithLimit(fileBuffer.toString('utf8'), maxContentBytes, warnings);
      if (text !== null) {
        return withUniqueWarnings({
          content_data: text,
          format,
          size: Buffer.byteLength(text, 'utf8'),
          warnings,
          resolved_mode: 'direct',
        });
      }
    } else {
      const encoded = toBase64WithLimit(fileBuffer, maxContentBytes, warnings);
      if (encoded !== null) {
        return withUniqueWarnings({
          content_data: encoded,
          format,
          size: fileBuffer.byteLength,
          warnings,
          resolved_mode: 'direct',
        });
      }
    }

    return withUniqueWarnings({
      path: resolvedPath,
      format,
      size: target.stat.size,
      warnings,
      resolved_mode: 'direct',
    });
  }

  if (target.kind === 'image_directory') {
    const outputDir = await createOutputDir(path.basename(resolvedPath), outDir);

    if (!['ppt', 'auto', 'web'].includes(preferredMode)) {
      warnings.push(`mode_${preferredMode}_fallback_ppt`);
    }

    const slideshow = await createSlideshow(resolvedPath, {
      autoPlay,
      inlineAll: returnContent,
      outDir: outputDir,
      theme,
    });
    warnings.push(...slideshow.warnings);

    const htmlPath = path.join(outputDir, 'slideshow.html');
    await fs.writeFile(htmlPath, slideshow.html, 'utf8');
    const size = (await fs.stat(htmlPath)).size;

    if (returnContent) {
      const text = toTextWithLimit(slideshow.html, maxContentBytes, warnings);
      if (text !== null) {
        return withUniqueWarnings({
          content_data: text,
          format: 'html',
          size: Buffer.byteLength(text, 'utf8'),
          warnings,
          resolved_mode: 'ppt',
          output_dir: outputDir,
        });
      }
    }

    return withUniqueWarnings({
      path: htmlPath,
      format: 'html',
      size,
      warnings,
      resolved_mode: 'ppt',
      output_dir: outputDir,
    });
  }

  if (target.kind !== 'markdown') {
    throw new Error(`unsupported target type: ${resolvedPath}`);
  }

  const markdown = await fs.readFile(resolvedPath, 'utf8');
  const baseDir = path.dirname(resolvedPath);
  const name = path.parse(resolvedPath).name;
  const outputDir = await createOutputDir(name, outDir);

  if (preferredMode === 'word') {
    const docx = await exportDOCX(markdown, {
      baseDir,
      outDir: outputDir,
      fileName: `${name}.docx`,
    });
    warnings.push(...docx.warnings);

    if (returnContent) {
      const buffer = await fs.readFile(docx.docxPath);
      const encoded = toBase64WithLimit(buffer, maxContentBytes, warnings);
      if (encoded !== null) {
        return withUniqueWarnings({
          content_data: encoded,
          format: 'docx',
          size: buffer.byteLength,
          warnings,
          resolved_mode: 'word',
          output_dir: outputDir,
        });
      }
    }

    return withUniqueWarnings({
      path: docx.docxPath,
      format: 'docx',
      size: docx.size,
      warnings,
      resolved_mode: 'word',
      output_dir: outputDir,
    });
  }

  if (preferredMode === 'pdf') {
    const rendered = await renderMarkdown(markdown, {
      theme,
      baseDir,
      inlineAll: true,
      fetchRemote,
      outDir: outputDir,
      title: name,
    });
    warnings.push(...rendered.warnings);

    const htmlPath = path.join(outputDir, `${name}.html`);
    await fs.writeFile(htmlPath, rendered.html, 'utf8');

    const pdf = await exportPDF(rendered.html, {
      pageSize,
      outDir: outputDir,
      fileName: `${name}.pdf`,
      htmlPath,
      sandbox: resolvedSandbox,
    });
    warnings.push(...pdf.warnings);

    if (returnContent) {
      const buffer = await fs.readFile(pdf.pdfPath);
      const encoded = toBase64WithLimit(buffer, maxContentBytes, warnings);
      if (encoded !== null) {
        return withUniqueWarnings({
          content_data: encoded,
          format: 'pdf',
          size: buffer.byteLength,
          warnings,
          resolved_mode: 'pdf',
          output_dir: outputDir,
        });
      }
    }

    return withUniqueWarnings({
      path: pdf.pdfPath,
      format: 'pdf',
      size: pdf.size,
      warnings,
      resolved_mode: 'pdf',
      output_dir: outputDir,
    });
  }

  if (preferredMode === 'ppt') {
    warnings.push('mode_ppt_for_markdown_fallback_web');
  }

  const rendered = await renderMarkdown(markdown, {
    theme,
    baseDir,
    inlineAll: returnContent,
    fetchRemote,
    outDir: outputDir,
    title: name,
  });
  warnings.push(...rendered.warnings);

  const htmlPath = path.join(outputDir, `${name}.html`);
  await fs.writeFile(htmlPath, rendered.html, 'utf8');
  const htmlSize = (await fs.stat(htmlPath)).size;

  if (returnContent) {
    const text = toTextWithLimit(rendered.html, maxContentBytes, warnings);
    if (text !== null) {
      return withUniqueWarnings({
        content_data: text,
        format: 'html',
        size: Buffer.byteLength(text, 'utf8'),
        warnings,
        resolved_mode: 'web',
        output_dir: outputDir,
      });
    }
  }

  return withUniqueWarnings({
    path: htmlPath,
    format: 'html',
    size: htmlSize,
    warnings,
    resolved_mode: 'web',
    output_dir: outputDir,
  });
}
