import path from 'node:path';
import { promises as fs } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { renderMarkdown } from '../core/renderer.js';
import { exportDOCX, exportPDF, resolveSandboxMode } from '../core/exporter.js';
import { createSlideshow } from '../core/slideshow.js';
import { openTarget } from '../core/opener.js';
import { createOutputDir } from '../utils/output.js';
import { injectManifest, normalizePreExportFormats, preExportFiles } from '../utils/preExport.js';
import { MCP_TOOL_SCHEMAS } from './toolSchemas.js';
import {
  getPreferencesPath,
  loadPreferences,
  normalizeOpenMode,
  updatePreferences,
} from '../utils/preferences.js';

const MAX_CONTENT_BYTES = 50 * 1024 * 1024;
const MCP_SANDBOX_MODE = resolveSandboxMode(process.env.AGENT_READER_SANDBOX, process.env);

function getBaseDirFromSourcePath(sourcePath) {
  if (!sourcePath) {
    return undefined;
  }
  return path.dirname(path.resolve(sourcePath));
}

function toTextResult(payload) {
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(payload, null, 2),
      },
    ],
    structuredContent: payload,
  };
}

function toErrorResult(error, code = 'internal_error') {
  const payload = {
    error: error instanceof Error ? error.message : String(error),
    code,
  };

  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(payload),
      },
    ],
    structuredContent: payload,
    isError: true,
  };
}

function byteLengthOfString(value) {
  return Buffer.byteLength(value, 'utf8');
}

function maybeTooLargePayload(textOrBase64) {
  return byteLengthOfString(textOrBase64) > MAX_CONTENT_BYTES;
}

function uniqueWarnings(warnings = []) {
  return [...new Set(warnings)];
}

async function saveHtmlResult(html, outputDir, name = 'output') {
  const htmlPath = path.join(outputDir, `${name}.html`);
  await fs.writeFile(htmlPath, html, 'utf8');
  const size = (await fs.stat(htmlPath)).size;
  return { htmlPath, size };
}

function resolveRenderPreExport(preExport, wantsContent) {
  if (Array.isArray(preExport)) {
    return {
      formats: normalizePreExportFormats(preExport),
      explicit: true,
    };
  }

  return {
    formats: wantsContent ? [] : ['pdf', 'docx'],
    explicit: false,
  };
}

const server = new McpServer({
  name: 'agent-reader',
  version: '1.3.7',
});

export async function handleRenderMarkdown({ content, source_path, theme, pre_export, return_content }) {
  try {
    const baseDir = getBaseDirFromSourcePath(source_path);
    const wantsContent = Boolean(return_content);
    const { formats: preExportFormats, explicit: hasExplicitPreExport } = resolveRenderPreExport(
      pre_export,
      wantsContent,
    );
    const forceFileOutput = wantsContent && preExportFormats.length > 0;
    const warnings = [];

    if (wantsContent && !forceFileOutput) {
      const rendered = await renderMarkdown(content, {
        theme: theme || 'light',
        baseDir,
        inlineAll: true,
        fetchRemote: true,
      });
      warnings.push(...rendered.warnings);
      const finalHtml = injectManifest(rendered.html, {});

      if (!maybeTooLargePayload(finalHtml)) {
        return toTextResult({
          content_data: finalHtml,
          format: 'html',
          size: byteLengthOfString(finalHtml),
          warnings: uniqueWarnings(warnings),
          export_files: {},
        });
      }

      const outputDir = await createOutputDir('render-markdown');
      const stored = await saveHtmlResult(finalHtml, outputDir, 'rendered');
      return toTextResult({
        html_path: stored.htmlPath,
        format: 'html',
        size: stored.size,
        warnings: uniqueWarnings([...warnings, 'content_too_large']),
        export_files: {},
      });
    }

    const outputDir = await createOutputDir('render-markdown');
    const rendered = await renderMarkdown(content, {
      theme: theme || 'light',
      baseDir,
      inlineAll: false,
      fetchRemote: true,
      outDir: outputDir,
    });
    warnings.push(...rendered.warnings);

    const stored = await saveHtmlResult(rendered.html, outputDir, 'rendered');
    let manifest = {};
    let exportFiles = {};

    if (preExportFormats.length > 0) {
      const preExportResult = await preExportFiles(
        stored.htmlPath,
        rendered.html,
        outputDir,
        preExportFormats,
        { sandbox: MCP_SANDBOX_MODE },
      );
      manifest = preExportResult.manifest;
      exportFiles = preExportResult.exportFiles;
      warnings.push(...preExportResult.warnings);
    }

    if (forceFileOutput && hasExplicitPreExport) {
      warnings.push('pre_export_overrides_return_content');
    }

    const finalHtml = injectManifest(rendered.html, manifest);
    await fs.writeFile(stored.htmlPath, finalHtml, 'utf8');
    const finalSize = (await fs.stat(stored.htmlPath)).size;

    return toTextResult({
      html_path: stored.htmlPath,
      format: 'html',
      size: finalSize,
      warnings: uniqueWarnings(warnings),
      export_files: exportFiles,
    });
  } catch (error) {
    return toErrorResult(error, 'render_failed');
  }
}

server.registerTool(
  'render_markdown',
  MCP_TOOL_SCHEMAS.render_markdown,
  handleRenderMarkdown,
);

server.registerTool(
  'export_document',
  MCP_TOOL_SCHEMAS.export_document,
  async ({ content, source_path, format, return_content }) => {
    try {
      const baseDir = getBaseDirFromSourcePath(source_path);
      const outputDir = await createOutputDir('export-document');
      let filePath;
      let warnings = [];

      if (format === 'pdf') {
        const rendered = await renderMarkdown(content, {
          baseDir,
          inlineAll: true,
          fetchRemote: true,
          outDir: outputDir,
          title: 'export',
        });

        const htmlPath = path.join(outputDir, 'export.html');
        await fs.writeFile(htmlPath, rendered.html, 'utf8');

        const pdf = await exportPDF(rendered.html, {
          outDir: outputDir,
          fileName: 'export.pdf',
          htmlPath,
          sandbox: MCP_SANDBOX_MODE,
        });
        filePath = pdf.pdfPath;
        warnings = [...warnings, ...rendered.warnings, ...pdf.warnings];
      } else {
        const docx = await exportDOCX(content, {
          baseDir,
          outDir: outputDir,
          fileName: 'export.docx',
        });
        filePath = docx.docxPath;
        warnings = [...warnings, ...docx.warnings];
      }

      const fileBuffer = await fs.readFile(filePath);
      const fileSize = fileBuffer.byteLength;

      if (return_content) {
        const base64 = fileBuffer.toString('base64');
        if (!maybeTooLargePayload(base64)) {
          return toTextResult({
            content_data: base64,
            format,
            size: fileSize,
            warnings,
          });
        }

        return toTextResult({
          file_path: filePath,
          format,
          size: fileSize,
          warnings: [...warnings, 'content_too_large'],
        });
      }

      return toTextResult({
        file_path: filePath,
        format,
        size: fileSize,
        warnings,
      });
    } catch (error) {
      return toErrorResult(error, 'export_failed');
    }
  },
);

server.registerTool(
  'create_slideshow',
  MCP_TOOL_SCHEMAS.create_slideshow,
  async ({ image_dir, auto_play, return_content }) => {
    try {
      const outputDir = await createOutputDir('create-slideshow');
      const wantsContent = Boolean(return_content);
      const result = await createSlideshow(image_dir, {
        autoPlay: auto_play,
        inlineAll: wantsContent,
        outDir: outputDir,
      });

      const htmlPath = path.join(outputDir, 'slideshow.html');
      await fs.writeFile(htmlPath, result.html, 'utf8');
      const fileSize = (await fs.stat(htmlPath)).size;

      if (wantsContent) {
        if (!maybeTooLargePayload(result.html)) {
          return toTextResult({
            content_data: result.html,
            format: 'html',
            size: byteLengthOfString(result.html),
            warnings: result.warnings,
          });
        }

        return toTextResult({
          html_path: htmlPath,
          format: 'html',
          size: fileSize,
          warnings: [...result.warnings, 'content_too_large'],
        });
      }

      return toTextResult({
        html_path: htmlPath,
        format: 'html',
        size: fileSize,
        warnings: result.warnings,
      });
    } catch (error) {
      return toErrorResult(error, 'slideshow_failed');
    }
  },
);

server.registerTool(
  'export_slideshow',
  MCP_TOOL_SCHEMAS.export_slideshow,
  async ({
    image_dir,
    format = 'pdf',
    auto_play,
    return_content,
  }) => {
    try {
      const outputDir = await createOutputDir('export-slideshow');
      const wantsContent = Boolean(return_content);
      const targetFormat = format === 'html' ? 'html' : 'pdf';
      const slideshow = await createSlideshow(image_dir, {
        autoPlay: auto_play,
        inlineAll: wantsContent || targetFormat === 'pdf',
        outDir: outputDir,
      });
      const warnings = [...(slideshow.warnings || [])];

      if (targetFormat === 'html') {
        const htmlPath = path.join(outputDir, 'slideshow.html');
        await fs.writeFile(htmlPath, slideshow.html, 'utf8');
        const fileSize = (await fs.stat(htmlPath)).size;

        if (wantsContent) {
          if (!maybeTooLargePayload(slideshow.html)) {
            return toTextResult({
              content_data: slideshow.html,
              format: 'html',
              size: byteLengthOfString(slideshow.html),
              warnings: uniqueWarnings(warnings),
              image_count: slideshow.imageCount,
            });
          }

          return toTextResult({
            file_path: htmlPath,
            format: 'html',
            size: fileSize,
            warnings: uniqueWarnings([...warnings, 'content_too_large']),
            image_count: slideshow.imageCount,
          });
        }

        return toTextResult({
          file_path: htmlPath,
          format: 'html',
          size: fileSize,
          warnings: uniqueWarnings(warnings),
          image_count: slideshow.imageCount,
        });
      }

      const dirName = path.basename(path.resolve(image_dir));
      const printHtmlPath = path.join(outputDir, '_print.html');
      await fs.writeFile(printHtmlPath, slideshow.printHtml, 'utf8');

      const pdf = await exportPDF(slideshow.printHtml, {
        pageSize: 'A4',
        landscape: true,
        outDir: outputDir,
        fileName: `${dirName}.pdf`,
        htmlPath: printHtmlPath,
        sandbox: MCP_SANDBOX_MODE,
      });
      warnings.push(...(pdf.warnings || []));

      if (wantsContent) {
        const fileBuffer = await fs.readFile(pdf.pdfPath);
        const fileSize = fileBuffer.byteLength;
        const base64 = fileBuffer.toString('base64');
        if (!maybeTooLargePayload(base64)) {
          return toTextResult({
            content_data: base64,
            format: 'pdf',
            size: fileSize,
            warnings: uniqueWarnings(warnings),
            image_count: slideshow.imageCount,
          });
        }

        return toTextResult({
          file_path: pdf.pdfPath,
          format: 'pdf',
          size: fileSize,
          warnings: uniqueWarnings([...warnings, 'content_too_large']),
          image_count: slideshow.imageCount,
        });
      }

      return toTextResult({
        file_path: pdf.pdfPath,
        format: 'pdf',
        size: pdf.size,
        warnings: uniqueWarnings(warnings),
        image_count: slideshow.imageCount,
      });
    } catch (error) {
      return toErrorResult(error, 'slideshow_export_failed');
    }
  },
);

server.registerTool(
  'open_file',
  MCP_TOOL_SCHEMAS.open_file,
  async ({ file_path, open_as, theme, auto_play, return_content }) => {
    try {
      const preferences = await loadPreferences();
      const requested = normalizeOpenMode(open_as || 'auto', 'auto');
      const result = await openTarget(file_path, {
        mode: requested,
        defaultMode: preferences.default_open_mode,
        theme: theme || preferences.default_theme,
        autoPlay: auto_play,
        returnContent: Boolean(return_content),
        maxContentBytes: MAX_CONTENT_BYTES,
        sandbox: MCP_SANDBOX_MODE,
      });

      const payload = {
        path: result.path,
        content_data: result.content_data,
        format: result.format,
        size: result.size,
        warnings: result.warnings || [],
        resolved_mode: result.resolved_mode,
      };

      return toTextResult(payload);
    } catch (error) {
      return toErrorResult(error, 'open_failed');
    }
  },
);

server.registerTool(
  'configure_user_preferences',
  MCP_TOOL_SCHEMAS.configure_user_preferences,
  async ({ default_open_mode, default_theme }) => {
    try {
      const updates = {};
      if (default_open_mode) {
        updates.default_open_mode = normalizeOpenMode(default_open_mode, 'web');
      }
      if (default_theme) {
        updates.default_theme = default_theme;
      }

      const preferences = Object.keys(updates).length
        ? await updatePreferences(updates)
        : await loadPreferences();

      return toTextResult({
        preferences,
        config_path: getPreferencesPath(),
      });
    } catch (error) {
      return toErrorResult(error, 'configure_failed');
    }
  },
);

server.registerTool(
  'get_user_preferences',
  MCP_TOOL_SCHEMAS.get_user_preferences,
  async () => {
    try {
      const preferences = await loadPreferences();
      return toTextResult({
        preferences,
        config_path: getPreferencesPath(),
      });
    } catch (error) {
      return toErrorResult(error, 'read_preferences_failed');
    }
  },
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  process.stderr.write('agent-reader MCP server running on stdio\n');
}

const currentModulePath = fileURLToPath(import.meta.url);
const entryPath = process.argv[1] ? path.resolve(process.argv[1]) : '';

if (entryPath === currentModulePath) {
  main().catch((error) => {
    process.stderr.write(`server error: ${error.message}\n`);
    process.exit(1);
  });
}

export { server };
