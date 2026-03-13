import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execa } from 'execa';
import MarkdownIt from 'markdown-it';
import {
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const REFERENCE_DOC_PATH = path.join(__dirname, 'templates', 'reference.docx');

const markdownParser = new MarkdownIt({ html: false, linkify: true, typographer: true });

function paragraphFromText(text) {
  return new Paragraph({
    children: [new TextRun(text)],
  });
}

function headingLevelFromNumber(level) {
  switch (level) {
    case 1:
      return HeadingLevel.HEADING_1;
    case 2:
      return HeadingLevel.HEADING_2;
    case 3:
      return HeadingLevel.HEADING_3;
    case 4:
      return HeadingLevel.HEADING_4;
    case 5:
      return HeadingLevel.HEADING_5;
    default:
      return HeadingLevel.HEADING_6;
  }
}

function inlineToPlainText(token) {
  if (!token.children?.length) {
    return token.content || '';
  }

  return token.children
    .filter((child) =>
      child.type === 'text'
      || child.type === 'code_inline'
      || child.type === 'link_open'
      || child.type === 'link_close'
      || child.type === 'image')
    .map((child) => child.content || '')
    .join('');
}

function collectTocEntries(tokens) {
  const entries = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token.type !== 'heading_open') {
      continue;
    }

    const inlineToken = tokens[i + 1];
    const text = inlineToPlainText(inlineToken).trim();
    if (!text) {
      continue;
    }

    entries.push({
      level: Number(token.tag.slice(1)) || 1,
      text,
    });
  }
  return entries;
}

function buildDocxTocParagraphs(entries) {
  if (!entries.length) {
    return [];
  }

  const paragraphs = [
    new Paragraph({
      text: '目录',
      heading: HeadingLevel.HEADING_1,
    }),
  ];

  for (const entry of entries) {
    const indent = '  '.repeat(Math.max(0, Math.min(5, entry.level - 1)));
    paragraphs.push(paragraphFromText(`${indent}${entry.text}`));
  }

  paragraphs.push(paragraphFromText(''));
  return paragraphs;
}

function parseTable(tokens, startIndex) {
  const rows = [];
  let row = [];
  let currentCell = null;

  for (let i = startIndex + 1; i < tokens.length; i += 1) {
    const token = tokens[i];

    if (token.type === 'table_close') {
      return {
        table: new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: rows.map(
            (items) =>
              new TableRow({
                children: items.map((item) =>
                  new TableCell({
                    children: [paragraphFromText(item || '')],
                  }),
                ),
              }),
          ),
        }),
        nextIndex: i,
      };
    }

    if (token.type === 'tr_open') {
      row = [];
      continue;
    }

    if (token.type === 'tr_close') {
      rows.push(row);
      continue;
    }

    if (token.type === 'th_open' || token.type === 'td_open') {
      currentCell = '';
      continue;
    }

    if (token.type === 'inline' && currentCell !== null) {
      currentCell += inlineToPlainText(token);
      continue;
    }

    if (token.type === 'th_close' || token.type === 'td_close') {
      row.push(currentCell || '');
      currentCell = null;
    }
  }

  return {
    table: null,
    nextIndex: startIndex,
  };
}

function markdownToDocx(markdown) {
  const tokens = markdownParser.parse(markdown, {});
  const tocEntries = collectTocEntries(tokens);
  const children = [];
  const listStack = [];
  let pendingBlock = null;

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];

    if (token.type === 'heading_open') {
      pendingBlock = { type: 'heading', level: Number(token.tag.slice(1)) || 1 };
      continue;
    }

    if (token.type === 'paragraph_open') {
      pendingBlock = { type: 'paragraph' };
      continue;
    }

    if (token.type === 'bullet_list_open') {
      listStack.push({ type: 'bullet', count: 0 });
      continue;
    }

    if (token.type === 'ordered_list_open') {
      listStack.push({ type: 'ordered', count: Number(token.attrGet('start')) || 1 });
      continue;
    }

    if (token.type === 'bullet_list_close' || token.type === 'ordered_list_close') {
      listStack.pop();
      continue;
    }

    if (token.type === 'list_item_close') {
      const top = listStack[listStack.length - 1];
      if (top?.type === 'ordered') {
        top.count += 1;
      }
      continue;
    }

    if (token.type === 'fence' || token.type === 'code_block') {
      children.push(
        new Paragraph({
          children: [new TextRun({ text: token.content, font: 'Consolas' })],
          shading: {
            type: ShadingType.CLEAR,
            color: 'auto',
            fill: 'F4F4F5',
          },
        }),
      );
      continue;
    }

    if (token.type === 'table_open') {
      const parsed = parseTable(tokens, i);
      if (parsed.table) {
        children.push(parsed.table);
      }
      i = parsed.nextIndex;
      continue;
    }

    if (token.type !== 'inline') {
      continue;
    }

    const text = inlineToPlainText(token).trim();
    if (!text) {
      continue;
    }

    if (pendingBlock?.type === 'heading') {
      children.push(
        new Paragraph({
          text,
          heading: headingLevelFromNumber(pendingBlock.level),
        }),
      );
      pendingBlock = null;
      continue;
    }

    if (listStack.length > 0) {
      const top = listStack[listStack.length - 1];
      const prefix = top.type === 'ordered' ? `${top.count}. ` : '• ';
      children.push(paragraphFromText(`${prefix}${text}`));
      continue;
    }

    children.push(paragraphFromText(text));
    pendingBlock = null;
  }

  return new Document({
    sections: [
      {
        children: [
          ...buildDocxTocParagraphs(tocEntries),
          ...children,
        ],
      },
    ],
  });
}

export async function checkPandoc() {
  try {
    const result = await execa('pandoc', ['--version']);
    const firstLine = result.stdout.split('\n')[0] || '';
    return {
      available: true,
      version: firstLine,
    };
  } catch {
    return {
      available: false,
      version: null,
    };
  }
}

export async function checkPuppeteer() {
  try {
    await import('puppeteer');
    const packageJson = JSON.parse(await fs.readFile(require.resolve('puppeteer/package.json'), 'utf8'));
    return {
      available: true,
      version: packageJson.version || null,
    };
  } catch {
    return {
      available: false,
      version: null,
    };
  }
}

export async function exportPDF(html, options = {}) {
  const {
    pageSize = 'A4',
    landscape = false,
    outDir = os.tmpdir(),
    fileName = 'output.pdf',
    htmlPath,
  } = options;

  let puppeteer;
  try {
    const mod = await import('puppeteer');
    puppeteer = mod.default || mod;
  } catch {
    throw new Error('Puppeteer is not installed. Install optional dependency: npm install puppeteer');
  }

  const warnings = [];
  const pdfPath = path.join(path.resolve(outDir), fileName);

  const browser = await puppeteer.launch({
    headless: true,
    args: landscape ? ['--allow-file-access-from-files'] : [],
  });
  try {
    const page = await browser.newPage();

    if (htmlPath) {
      await page.goto(pathToFileURL(path.resolve(htmlPath)).toString(), {
        waitUntil: 'networkidle0',
      });
    } else {
      await page.setContent(html, {
        waitUntil: 'networkidle0',
      });
    }

    await page.addStyleTag({
      content: `
@page {
  size: ${pageSize}${landscape ? ' landscape' : ''};
  margin: ${landscape ? '0' : '2cm 2.5cm'};
}

/* Hide sidebar and toolbar for PDF export */
#sidebar { display: none !important; }
.doc-toolbar { display: none !important; }
body {
  display: block !important;
  overflow: visible !important;
  height: auto !important;
}
#main-content {
  overflow: visible !important;
  flex: none !important;
}
.markdown-body {
  max-width: 100% !important;
  padding: 40px 0 20px !important;
  margin: 0 auto !important;
}

thead { display: table-header-group; }
h1, h2, h3, h4, h5, h6 { break-after: avoid; }
pre { break-inside: auto; white-space: pre-wrap; word-break: break-word; }
table { break-inside: auto; }
tr { break-inside: avoid; }
img { break-inside: avoid; max-width: 100%; }
blockquote { break-inside: avoid; }`,
    });

    if (landscape) {
      await page.evaluate(() => {
        const MAX_W = 1920;
        const QUALITY = 0.82;
        const imgs = document.querySelectorAll('img');
        const promises = Array.from(imgs).map((img) => new Promise((resolve) => {
          if (!img.naturalWidth) { resolve(); return; }
          const scale = img.naturalWidth > MAX_W ? MAX_W / img.naturalWidth : 1;
          const w = Math.round(img.naturalWidth * scale);
          const h = Math.round(img.naturalHeight * scale);
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          img.src = canvas.toDataURL('image/jpeg', QUALITY);
          img.onload = resolve;
          img.onerror = resolve;
        }));
        return Promise.all(promises);
      });
    }

    await page.pdf({
      path: pdfPath,
      format: pageSize,
      landscape,
      printBackground: true,
      preferCSSPageSize: true,
      outline: true,
      tagged: true,
    });
  } finally {
    await browser.close();
  }

  const stat = await fs.stat(pdfPath);
  return {
    pdfPath,
    size: stat.size,
    warnings,
  };
}

export async function exportDOCX(markdownString, options = {}) {
  const {
    baseDir,
    outDir = os.tmpdir(),
    fileName = 'output.docx',
  } = options;

  const targetDir = path.resolve(outDir);
  await fs.mkdir(targetDir, { recursive: true });
  const docxPath = path.join(targetDir, fileName);
  const warnings = [];

  const pandoc = await checkPandoc();
  if (pandoc.available) {
    const tempInput = path.join(targetDir, `.temp-${Date.now()}.md`);
    await fs.writeFile(tempInput, markdownString, 'utf8');

    const args = [
      tempInput,
      '-o',
      docxPath,
      `--reference-doc=${REFERENCE_DOC_PATH}`,
      '--toc',
      '--toc-depth=3',
    ];

    if (baseDir) {
      args.push(`--resource-path=${path.resolve(baseDir)}`);
    }

    try {
      await execa('pandoc', args);
    } finally {
      await fs.rm(tempInput, { force: true }).catch(() => {});
    }
  } else {
    const warning = 'Pandoc not found, using docx fallback. Install Pandoc for better results.';
    warnings.push(warning);

    const document = markdownToDocx(markdownString);
    const buffer = await Packer.toBuffer(document);
    await fs.writeFile(docxPath, buffer);
  }

  const stat = await fs.stat(docxPath);
  return {
    docxPath,
    size: stat.size,
    warnings,
  };
}

export async function exportDOCXFromHTML(htmlString, options = {}) {
  const {
    htmlPath,
    baseDir,
    outDir = os.tmpdir(),
    fileName = 'output.docx',
  } = options;

  const targetDir = path.resolve(outDir);
  await fs.mkdir(targetDir, { recursive: true });

  const docxPath = path.join(targetDir, fileName);
  const warnings = [];

  const pandoc = await checkPandoc();
  if (pandoc.available) {
    const tempInput = htmlPath ? null : path.join(targetDir, `.temp-${Date.now()}.html`);
    const inputPath = htmlPath ? path.resolve(htmlPath) : tempInput;

    if (!htmlPath) {
      await fs.writeFile(inputPath, htmlString, 'utf8');
    }

    const args = [
      inputPath,
      '-f',
      'html',
      '-o',
      docxPath,
      `--reference-doc=${REFERENCE_DOC_PATH}`,
      '--toc',
      '--toc-depth=3',
    ];

    if (baseDir) {
      args.push(`--resource-path=${path.resolve(baseDir)}`);
    }

    try {
      await execa('pandoc', args);
    } finally {
      if (tempInput) {
        await fs.rm(tempInput, { force: true }).catch(() => {});
      }
    }
  } else {
    warnings.push('Pandoc not found, using text-only DOCX fallback.');

    const plainText = String(htmlString || '')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replaceAll('&nbsp;', ' ')
      .replaceAll('&amp;', '&')
      .replaceAll('&lt;', '<')
      .replaceAll('&gt;', '>')
      .replace(/\s+/g, ' ')
      .trim();

    const document = new Document({
      sections: [
        {
          children: [paragraphFromText(plainText || ' ')],
        },
      ],
    });
    const buffer = await Packer.toBuffer(document);
    await fs.writeFile(docxPath, buffer);
  }

  const stat = await fs.stat(docxPath);
  return {
    docxPath,
    size: stat.size,
    warnings,
  };
}
