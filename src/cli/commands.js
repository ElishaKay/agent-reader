import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import open from 'open';
import { execa } from 'execa';
import { renderMarkdown } from '../core/renderer.js';
import { createSlideshow } from '../core/slideshow.js';
import {
  checkPandoc,
  checkPuppeteer,
  exportDOCX,
  exportDOCXFromHTML,
  exportPDF,
  resolveSandboxMode,
} from '../core/exporter.js';
import { openTarget } from '../core/opener.js';
import { cleanOldOutputs, createOutputDir } from '../utils/output.js';
import { createLogger } from '../utils/logger.js';
import { injectManifest, normalizePreExportFormats, preExportFiles } from '../utils/preExport.js';
import {
  getPreferencesPath,
  loadPreferences,
  normalizeOpenMode,
  savePreferences,
  updatePreferences,
} from '../utils/preferences.js';
import { startStaticServer, waitForServerExit } from '../utils/server.js';

function normalizeMode(options) {
  const profile = options.profile || 'human';
  const jsonOnly = Boolean(options.json || profile === 'agent');
  const logger = createLogger(profile, jsonOnly);

  let autoOpen;
  if (typeof options.open === 'boolean') {
    autoOpen = options.open;
  } else {
    autoOpen = profile === 'human';
  }

  if (jsonOnly) {
    autoOpen = false;
  }

  return {
    profile,
    jsonOnly,
    logger,
    autoOpen,
  };
}

async function readAllFromStdin() {
  if (process.stdin.isTTY) {
    throw new Error('stdin is a terminal — pipe content or use a file path instead (e.g. echo "# hi" | agent-reader render --stdin)');
  }
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function resolveMarkdownInput(file, options, logger) {
  if (options.stdin) {
    const content = await readAllFromStdin();
    const baseDir = options.baseDir ? path.resolve(options.baseDir) : undefined;

    if (!baseDir) {
      logger.warn('warning: stdin mode without --base-dir, relative images will be skipped');
    }

    return {
      markdown: content,
      name: 'stdin',
      baseDir,
    };
  }

  if (!file) {
    throw new Error('missing input markdown file path (or use --stdin)');
  }

  const sourcePath = path.resolve(file);
  const markdown = await fs.readFile(sourcePath, 'utf8');
  return {
    markdown,
    name: path.parse(sourcePath).name,
    baseDir: options.baseDir ? path.resolve(options.baseDir) : path.dirname(sourcePath),
  };
}

function statSize(filePath) {
  return fs.stat(filePath).then((item) => item.size);
}

function dedupeWarnings(warnings) {
  return [...new Set((warnings || []).filter(Boolean))];
}

function resolveSandboxOption(options = {}) {
  return resolveSandboxMode(options.sandbox, process.env);
}

async function buildPrintHtml(imageDir) {
  const absDir = path.resolve(imageDir);
  const entries = await fs.readdir(absDir, { withFileTypes: true });
  const images = entries
    .filter((e) => e.isFile() && /\.(png|jpe?g|gif|svg|webp)$/i.test(e.name))
    .map((e) => e.name)
    .sort();

  const slides = images.map((name) => {
    const src = `file://${path.join(absDir, name)}`;
    return `<div class="page"><img src="${src}"></div>`;
  }).join('\n');

  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
@page { size: A4 landscape; margin: 0; }
* { margin: 0; padding: 0; }
body { background: #fff; }
.page {
  width: 100vw; height: 100vh;
  display: flex; align-items: center; justify-content: center;
  page-break-after: always; break-after: page;
  background: #fff;
}
.page:last-child { page-break-after: auto; break-after: auto; }
img { max-width: 95vw; max-height: 95vh; object-fit: contain; }
</style></head><body>${slides}</body></html>`;
}

function normalizeFormat(format) {
  const value = String(format || '').toLowerCase();
  if (!['pdf', 'docx'].includes(value)) {
    throw new Error(`unsupported export format: ${format}`);
  }
  return value;
}

function parseCliPreExportOption(value) {
  if (value === 'none' || value === 'false') {
    return [];
  }
  if (!value) {
    return ['pdf', 'docx'];
  }
  return normalizePreExportFormats(String(value).split(','));
}

async function maybeOpenPath(targetPath, autoOpen) {
  if (!autoOpen || !targetPath) {
    return;
  }
  await open(targetPath);
}

async function maybeServeOutput(options, outputDir, targetPath, logger, jsonOnly) {
  if (!options.serve || !outputDir || !targetPath) {
    return null;
  }

  const sandbox = resolveSandboxOption(options);
  const serverHandle = await startStaticServer(outputDir, {
    host: '127.0.0.1',
    port: Number(options.port || 3000),
    sandbox,
  });

  const rel = path.relative(outputDir, targetPath).split(path.sep).join('/');
  const url = `${serverHandle.url}/${rel}`;

  if (!jsonOnly) {
    logger.info(`serve mode: ${url}`);
    logger.info('press Ctrl+C to stop server');
  }

  return {
    handle: serverHandle,
    url,
    port: serverHandle.port,
  };
}

export async function renderCommand(file, options) {
  const mode = normalizeMode(options);
  const restoreConsole = mode.logger.patchConsole();
  try {
    const input = await resolveMarkdownInput(file, options, mode.logger);
    const outputDir = await createOutputDir(input.name, options.outDir);

    const rendered = await renderMarkdown(input.markdown, {
      theme: options.theme || 'light',
      baseDir: input.baseDir,
      inlineAll: Boolean(options.inlineAll),
      fetchRemote: options.fetchRemote !== false,
      outDir: outputDir,
      title: input.name,
    });

    const outPath = path.join(outputDir, `${input.name}.html`);
    const warnings = [...rendered.warnings];
    const preExportFormats = parseCliPreExportOption(options.preExport);
    let manifest = {};
    let exportFiles = {};

    await fs.writeFile(outPath, rendered.html, 'utf8');

    if (preExportFormats.length > 0) {
      const preExportResult = await preExportFiles(
        outPath,
        rendered.html,
        outputDir,
        preExportFormats,
        { sandbox: resolveSandboxOption(options) },
      );
      manifest = preExportResult.manifest;
      exportFiles = preExportResult.exportFiles;
      warnings.push(...preExportResult.warnings);
    }

    const finalHtml = injectManifest(rendered.html, manifest);
    await fs.writeFile(outPath, finalHtml, 'utf8');

    // Human mode: auto-serve so export buttons work in browser (file:// can't call API)
    // Agent mode: only serve if explicitly requested with --serve
    const shouldServe = options.serve || (mode.autoOpen && !mode.jsonOnly);
    const serveOptions = shouldServe ? { ...options, serve: true } : options;
    const serve = await maybeServeOutput(serveOptions, outputDir, outPath, mode.logger, mode.jsonOnly);

    if (!serve) {
      await maybeOpenPath(outPath, mode.autoOpen);
    } else if (mode.autoOpen) {
      await open(serve.url);
    }

    const size = await statSize(outPath);

    const payload = {
      path: outPath,
      format: 'html',
      size,
      warnings: dedupeWarnings(warnings),
      export_files: exportFiles,
      ...(serve ? { url: serve.url, port: serve.port } : {}),
    };

    if (mode.jsonOnly) {
      mode.logger.json(payload);
    } else {
      mode.logger.info(`generated: ${outPath}`);
      if (warnings.length) {
        mode.logger.warn(`warnings: ${warnings.length}`);
      }
    }

    if (serve) {
      await waitForServerExit(serve.handle, 10 * 60 * 1000);
    }

    return payload;
  } finally {
    restoreConsole();
  }
}

export async function exportCommand(file, options) {
  const mode = normalizeMode(options);
  const restoreConsole = mode.logger.patchConsole();

  try {
    const format = normalizeFormat(options.format);
    const sandbox = resolveSandboxOption(options);
    const input = await resolveMarkdownInput(file, options, mode.logger);
    const outputDir = await createOutputDir(input.name, options.outDir);
    const warnings = [];

    let targetPath;
    let size;

    if (format === 'pdf') {
      const rendered = await renderMarkdown(input.markdown, {
        theme: options.theme || 'light',
        baseDir: input.baseDir,
        inlineAll: true,
        fetchRemote: options.fetchRemote !== false,
        outDir: outputDir,
        title: input.name,
      });

      warnings.push(...rendered.warnings);

      const htmlPath = path.join(outputDir, `${input.name}.html`);
      await fs.writeFile(htmlPath, rendered.html, 'utf8');

      const pdf = await exportPDF(rendered.html, {
        pageSize: options.pageSize || 'A4',
        outDir: outputDir,
        fileName: `${input.name}.pdf`,
        htmlPath,
        sandbox,
      });
      warnings.push(...pdf.warnings);
      targetPath = pdf.pdfPath;
      size = pdf.size;
    } else {
      const docx = await exportDOCX(input.markdown, {
        baseDir: input.baseDir,
        outDir: outputDir,
        fileName: `${input.name}.docx`,
      });
      warnings.push(...docx.warnings);
      targetPath = docx.docxPath;
      size = docx.size;
    }

    const serve = await maybeServeOutput(options, outputDir, targetPath, mode.logger, mode.jsonOnly);

    if (!serve) {
      await maybeOpenPath(targetPath, mode.autoOpen);
    } else if (mode.autoOpen) {
      await open(serve.url);
    }

    const payload = {
      path: targetPath,
      format,
      size,
      warnings: dedupeWarnings(warnings),
      ...(serve ? { url: serve.url, port: serve.port } : {}),
    };

    if (mode.jsonOnly) {
      mode.logger.json(payload);
    } else {
      mode.logger.info(`generated: ${targetPath}`);
    }

    if (serve) {
      await waitForServerExit(serve.handle, 10 * 60 * 1000);
    }

    return payload;
  } finally {
    restoreConsole();
  }
}

export async function slidesCommand(dir, options) {
  const mode = normalizeMode(options);
  const restoreConsole = mode.logger.patchConsole();

  try {
    if (!dir) {
      throw new Error('missing image directory path');
    }

    const inputDir = path.resolve(dir);
    const outputDir = await createOutputDir(path.basename(inputDir), options.outDir);

    const result = await createSlideshow(inputDir, {
      autoPlay: options.auto,
      inlineAll: Boolean(options.inlineAll),
      outDir: outputDir,
      theme: options.theme || 'light',
    });

    const outPath = path.join(outputDir, 'slideshow.html');
    await fs.writeFile(outPath, result.html, 'utf8');

    const printHtmlPath = path.join(outputDir, '_print.html');
    await fs.writeFile(printHtmlPath, result.printHtml, 'utf8');

    const format = String(options.format || '').toLowerCase();
    const sandbox = resolveSandboxOption(options);
    const dirName = path.basename(inputDir);

    if (format === 'pdf') {
      const pdf = await exportPDF(result.printHtml, {
        pageSize: 'A4',
        landscape: true,
        outDir: outputDir,
        fileName: `${dirName}.pdf`,
        htmlPath: printHtmlPath,
        sandbox,
      });

      const pdfWarnings = dedupeWarnings([...result.warnings, ...(pdf.warnings || [])]);

      await maybeOpenPath(pdf.pdfPath, mode.autoOpen);

      const payload = {
        path: pdf.pdfPath,
        format: 'pdf',
        size: pdf.size,
        warnings: pdfWarnings,
        image_count: result.imageCount,
      };

      if (mode.jsonOnly) {
        mode.logger.json(payload);
      } else {
        mode.logger.info(`generated: ${pdf.pdfPath}`);
        mode.logger.info(`images: ${result.imageCount}`);
      }

      return payload;
    }

    const serve = await maybeServeOutput(options, outputDir, outPath, mode.logger, mode.jsonOnly);

    if (!serve) {
      await maybeOpenPath(outPath, mode.autoOpen);
    } else if (mode.autoOpen) {
      await open(serve.url);
    }

    const payload = {
      path: outPath,
      format: 'html',
      size: await statSize(outPath),
      warnings: dedupeWarnings(result.warnings),
      image_count: result.imageCount,
      ...(serve ? { url: serve.url, port: serve.port } : {}),
    };

    if (mode.jsonOnly) {
      mode.logger.json(payload);
    } else {
      mode.logger.info(`generated: ${outPath}`);
      mode.logger.info(`images: ${result.imageCount}`);
    }

    if (serve) {
      await waitForServerExit(serve.handle, 10 * 60 * 1000);
    }

    return payload;
  } finally {
    restoreConsole();
  }
}

export async function openCommand(target, options) {
  const mode = normalizeMode(options);
  const restoreConsole = mode.logger.patchConsole();

  try {
    if (!target) {
      throw new Error('missing target path');
    }

    const sandbox = resolveSandboxOption(options);
    const preferences = await loadPreferences();
    const requestedMode = normalizeOpenMode(options.as || options.mode || 'auto', 'auto');

    const result = await openTarget(target, {
      mode: requestedMode,
      defaultMode: preferences.default_open_mode,
      theme: options.theme || preferences.default_theme,
      outDir: options.outDir,
      autoPlay: options.auto,
      pageSize: options.pageSize || 'A4',
      fetchRemote: options.fetchRemote !== false,
      returnContent: false,
      sandbox,
    });

    const canServe = result.format === 'html' && result.path;
    const serveRoot = result.output_dir || (canServe ? path.dirname(result.path) : null);
    const serve = canServe
      ? await maybeServeOutput(options, serveRoot, result.path, mode.logger, mode.jsonOnly)
      : null;

    if (!serve) {
      await maybeOpenPath(result.path, mode.autoOpen);
    } else if (mode.autoOpen) {
      await open(serve.url);
    }

    const payload = {
      path: result.path,
      format: result.format,
      size: result.size,
      warnings: dedupeWarnings(result.warnings),
      resolved_mode: result.resolved_mode,
      ...(serve ? { url: serve.url, port: serve.port } : {}),
    };

    if (mode.jsonOnly) {
      mode.logger.json(payload);
    } else {
      mode.logger.info(`opened via ${payload.resolved_mode}: ${payload.path}`);
      if (payload.warnings.length) {
        mode.logger.warn(`warnings: ${payload.warnings.join('; ')}`);
      }
    }

    if (serve) {
      await waitForServerExit(serve.handle, 10 * 60 * 1000);
    }

    return payload;
  } finally {
    restoreConsole();
  }
}

export async function setupCommand(options) {
  const mode = normalizeMode(options);
  const restoreConsole = mode.logger.patchConsole();

  try {
    let preferences;

    if (options.reset) {
      preferences = await savePreferences({
        default_open_mode: 'web',
        default_theme: 'light',
      });
    } else if (options.defaultOpen || options.theme) {
      const updates = {};
      if (options.defaultOpen) {
        updates.default_open_mode = normalizeOpenMode(options.defaultOpen, 'web');
      }
      if (options.theme) {
        updates.default_theme = options.theme;
      }
      preferences = await updatePreferences(updates);
    } else {
      preferences = await loadPreferences();
    }

    const payload = {
      preferences,
      config_path: getPreferencesPath(),
    };

    if (mode.jsonOnly) {
      mode.logger.json(payload);
    } else {
      mode.logger.info(`default open: ${preferences.default_open_mode}`);
      mode.logger.info(`default theme: ${preferences.default_theme}`);
      mode.logger.info(`config path: ${payload.config_path}`);
      mode.logger.info('tip: use `agent-reader open <path>` and it will follow this preference');
    }

    return payload;
  } finally {
    restoreConsole();
  }
}

export async function doctorCommand(options) {
  const mode = normalizeMode(options);
  const restoreConsole = mode.logger.patchConsole();

  try {
    const checks = [];

    checks.push({
      name: 'Node.js >= 18',
      ok: Number(process.versions.node.split('.')[0]) >= 18,
      detail: process.version,
    });

    const pandoc = await checkPandoc();
    checks.push({
      name: 'Pandoc',
      ok: pandoc.available,
      detail: pandoc.version || 'not installed',
    });

    const puppeteer = await checkPuppeteer();
    checks.push({
      name: 'Puppeteer',
      ok: puppeteer.available,
      detail: puppeteer.version || 'not installed',
    });

    const payload = {
      checks,
      ok: checks.every((check) => check.ok),
    };

    if (mode.jsonOnly) {
      mode.logger.json(payload);
    } else {
      for (const check of checks) {
        mode.logger.info(`${check.ok ? '✓' : '✗'} ${check.name}: ${check.detail}`);
      }
    }

    return payload;
  } finally {
    restoreConsole();
  }
}

export async function cleanCommand(options) {
  const mode = normalizeMode(options);
  const restoreConsole = mode.logger.patchConsole();

  try {
    const maxAge = options.days ? Number(options.days) : 7;
    const cleaned = await cleanOldOutputs(maxAge, options.outDir);

    const payload = {
      deleted_count: cleaned.deletedCount,
      reclaimed_bytes: cleaned.reclaimedBytes,
      root_dir: cleaned.rootDir,
    };

    if (mode.jsonOnly) {
      mode.logger.json(payload);
    } else {
      mode.logger.info(`deleted directories: ${cleaned.deletedCount}`);
      mode.logger.info(`reclaimed bytes: ${cleaned.reclaimedBytes}`);
      mode.logger.info(`root dir: ${cleaned.rootDir}`);
    }

    return payload;
  } finally {
    restoreConsole();
  }
}

export async function mcpStubCommand() {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const serverPath = path.resolve(__dirname, '..', 'mcp', 'server.js');
  const result = await execa('node', [serverPath], { stdio: 'inherit' });
  return result;
}

export async function runCommandSafely(handler) {
  try {
    await handler();
  } catch (error) {
    process.stderr.write(`error: ${error.message}\n`);
    process.exitCode = 1;
  }
}

export function setupCommonCommandOptions(command) {
  return command
    .option('--profile <mode>', 'use profile: human|agent', 'human')
    .option('--out-dir <dir>', 'output directory')
    .option('--theme <name>', 'theme name or css path', 'light')
    .option('--json', 'json-only output for agents')
    .option('--open', 'open generated result in default app')
    .option('--no-open', 'do not open generated result')
    .option('--stdin', 'read markdown from stdin')
    .option('--base-dir <dir>', 'base directory for relative assets')
    .option('--inline-all', 'inline all assets to base64')
    .option('--no-fetch-remote', 'disable remote image fetching')
    .option('--serve', 'serve generated files via local HTTP server')
    .option('--port <port>', 'port for --serve mode', '3000')
    .option('--sandbox <mode>', 'Puppeteer sandbox mode: auto|on|off');
}
