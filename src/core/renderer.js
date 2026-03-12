import { randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import MarkdownIt from 'markdown-it';
import hljs from 'highlight.js';
import { processAssets } from './assets.js';
import { sanitize } from './sanitizer.js';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const THEME_DIR = path.join(__dirname, 'themes');
const TEMPLATE_PATH = path.resolve(__dirname, '../templates/document.html');

const GITHUB_MARKDOWN_CSS_PATH = require.resolve('github-markdown-css/github-markdown.css');
const HIGHLIGHT_CSS_PATH = require.resolve('highlight.js/styles/github.css');

const TOC_BASE_CSS = `
.markdown-body :is(h1, h2, h3, h4, h5, h6) {
  scroll-margin-top: 24px;
}

@media print {
  #sidebar,
  .doc-toolbar {
    display: none !important;
  }

  body {
    display: block !important;
    height: auto !important;
    overflow: visible !important;
    background: #fff !important;
  }

  #content-wrapper {
    overflow: visible !important;
    padding: 0 !important;
  }

  .doc-inner {
    max-width: none !important;
    padding: 0 !important;
  }
}
`;

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function slugify(value) {
  const normalized = String(value)
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');

  return normalized || 'section';
}

function inlineTokenToText(inlineToken) {
  if (!inlineToken?.children?.length) {
    return inlineToken?.content || '';
  }

  return inlineToken.children
    .map((child) => {
      if (child.type === 'text' || child.type === 'code_inline') {
        return child.content || '';
      }
      if (child.type === 'image') {
        return child.content || child.attrGet('alt') || '';
      }
      return '';
    })
    .join('');
}

function createMarkdownRenderer() {
  const instance = new MarkdownIt({
    html: true,
    linkify: true,
    typographer: true,
    highlight(code, language) {
      if (language && hljs.getLanguage(language)) {
        const highlighted = hljs.highlight(code, { language }).value;
        return `<pre><code class="hljs language-${language}">${highlighted}</code></pre>`;
      }

      const escaped = instance.utils.escapeHtml(code);
      return `<pre><code class="hljs">${escaped}</code></pre>`;
    },
  });

  const defaultHeadingOpen = instance.renderer.rules.heading_open
    || ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options));

  instance.renderer.rules.heading_open = (tokens, idx, options, env, self) => {
    const headingToken = tokens[idx];
    const inlineToken = tokens[idx + 1];

    const text = inlineTokenToText(inlineToken).trim() || `Section ${idx + 1}`;
    const level = Number(headingToken.tag.slice(1)) || 1;

    if (!env.__toc) {
      env.__toc = [];
    }
    if (!env.__slugMap) {
      env.__slugMap = new Map();
    }

    const slugBase = slugify(text);
    const count = (env.__slugMap.get(slugBase) || 0) + 1;
    env.__slugMap.set(slugBase, count);
    const id = count === 1 ? slugBase : `${slugBase}-${count}`;

    headingToken.attrSet('id', id);
    env.__toc.push({
      id,
      text,
      level,
    });

    return defaultHeadingOpen(tokens, idx, options, env, self);
  };

  return instance;
}

function buildTocHtml(tocItems) {
  const head = '<h2 class="toc-title">目录</h2>';

  if (!tocItems.length) {
    return `<nav class="toc-panel" aria-label="目录">${head}<p class="toc-empty">当前文档没有标题结构</p></nav>`;
  }

  const links = tocItems
    .map((item) => {
      const safeText = escapeHtml(item.text);
      const safeHref = escapeHtml(item.id);
      const safeLevel = Math.min(6, Math.max(1, item.level));
      return `<a class="toc-link toc-level-${safeLevel}" href="#${safeHref}" data-toc-id="${safeHref}">${safeText}</a>`;
    })
    .join('');

  return `<nav class="toc-panel" aria-label="目录">${head}<div class="toc-links">${links}</div></nav>`;
}

async function loadStyles(theme) {
  const themeName = theme || 'light';
  const builtInThemePath =
    themeName === 'dark'
      ? path.join(THEME_DIR, 'dark.css')
      : themeName === 'print'
        ? path.join(THEME_DIR, 'print.css')
        : path.join(THEME_DIR, 'light.css');
  const customThemePath =
    themeName === 'light' || themeName === 'dark' || themeName === 'print'
      ? null
      : path.resolve(themeName);

  const [builtInTheme, githubCss, highlightCss, customTheme = ''] = await Promise.all([
    fs.readFile(builtInThemePath, 'utf8'),
    fs.readFile(GITHUB_MARKDOWN_CSS_PATH, 'utf8'),
    fs.readFile(HIGHLIGHT_CSS_PATH, 'utf8'),
    customThemePath ? fs.readFile(customThemePath, 'utf8') : Promise.resolve(''),
  ]);

  return `${githubCss}\n${highlightCss}\n${builtInTheme}\n${TOC_BASE_CSS}\n${customTheme}`;
}

function buildCsp(nonce, allowRemoteImages) {
  const imgSrc = allowRemoteImages ? "img-src 'self' data: https: http:" : "img-src 'self' data:";
  return `default-src 'none'; script-src 'nonce-${nonce}' https://cdnjs.cloudflare.com; style-src 'unsafe-inline'; ${imgSrc}; font-src 'self' data:; base-uri 'none'; frame-ancestors 'none';`;
}

function fillTemplate(template, params) {
  return template
    .replaceAll('{{TITLE}}', params.title)
    .replaceAll('{{CSP}}', params.csp)
    .replaceAll('{{STYLES}}', params.styles)
    .replaceAll('{{TOC}}', params.toc)
    .replaceAll('{{CONTENT}}', params.content)
    .replaceAll('{{NONCE}}', params.nonce)
    .replaceAll('{{SCRIPT}}', params.script);
}

export async function renderMarkdown(markdownString, options = {}) {
  const {
    theme = 'light',
    title = 'Agent Reader',
    baseDir,
    inlineAll = false,
    fetchRemote = true,
    outDir,
  } = options;

  const renderer = createMarkdownRenderer();
  const env = {};
  const htmlUnsafe = renderer.render(markdownString, env);
  const htmlSanitized = sanitize(htmlUnsafe);

  const assetResult = await processAssets(htmlSanitized, {
    baseDir,
    outDir,
    inlineAll,
    fetchRemote,
  });

  const tocItems = Array.isArray(env.__toc) ? env.__toc : [];
  const tocHtml = buildTocHtml(tocItems);

  const [template, styles] = await Promise.all([
    fs.readFile(TEMPLATE_PATH, 'utf8'),
    loadStyles(theme),
  ]);

  const nonce = randomBytes(16).toString('base64url');
  const script = [
    "document.querySelectorAll('a[href^=\"http\"]').forEach((a) => {",
    "  if (a.target !== '_blank') a.target = '_blank';",
    "  if (!a.rel) a.rel = 'noopener noreferrer';",
    '});',
    '',
    "const sidebar = document.getElementById('sidebar');",
    "const btnToc = document.getElementById('btn-toc');",
    "const btnWord = document.getElementById('btn-word');",
    "const btnPdf = document.getElementById('btn-pdf');",
    "const btnPpt = document.getElementById('btn-ppt');",
    "const tocLinks = Array.from(document.querySelectorAll('.toc-link[data-toc-id]'));",
    "const sectionNodes = Array.from(document.querySelectorAll('.markdown-body h1, .markdown-body h2, .markdown-body h3, .markdown-body h4, .markdown-body h5, .markdown-body h6'));",
    '',
    'const setActiveToc = (id) => {',
    '  tocLinks.forEach((link) => {',
    "    const isActive = link.dataset.tocId === id;",
    "    link.classList.toggle('is-active', isActive);",
    '  });',
    '};',
    '',
    "btnToc?.addEventListener('click', () => {",
    '  if (!sidebar) return;',
    "  const isHidden = sidebar.style.display === 'none';",
    "  sidebar.style.display = isHidden ? '' : 'none';",
    "  btnToc.textContent = isHidden ? '隐藏目录' : '显示目录';",
    "  btnToc.setAttribute('aria-expanded', isHidden ? 'true' : 'false');",
    '});',
    '',
    "btnPdf?.addEventListener('click', async () => {",
    "  const target = document.querySelector('.markdown-body');",
    '  if (!target) return;',
    "  if (!window.html2pdf) {",
    "    window.alert('PDF 下载库加载失败，请检查网络后重试');",
    '    return;',
    '  }',
    '  try {',
    '    await window.html2pdf().from(target).save("document.pdf");',
    '  } catch (error) {',
    "    window.alert('PDF 导出失败，请稍后重试');",
    '  }',
    '});',
    '',
    "btnWord?.addEventListener('click', () => {",
    "  window.alert('已触发前端 Word 下载逻辑');",
    '});',
    '',
    "btnPpt?.addEventListener('click', () => {",
    "  window.alert('演示模式开发中');",
    '});',
    '',
    'if (tocLinks.length && sectionNodes.length) {',
    '  const byId = new Map(sectionNodes.map((node) => [node.id, node]));',
    '  tocLinks.forEach((link) => {',
    "    link.addEventListener('click', () => {",
    "      const id = link.dataset.tocId;",
    '      if (id) setActiveToc(id);',
    '    });',
    '  });',
    "  if (location.hash && byId.has(location.hash.slice(1))) {",
    '    setActiveToc(location.hash.slice(1));',
    '  } else {',
    '    setActiveToc(sectionNodes[0].id);',
    '  }',
    "  window.addEventListener('hashchange', () => {",
    "    const id = location.hash.slice(1);",
    '    if (byId.has(id)) setActiveToc(id);',
    '  });',
    '  const observer = new IntersectionObserver((entries) => {',
    "    const visible = entries.filter((entry) => entry.isIntersecting && entry.target.id);",
    '    if (!visible.length) return;',
    '    visible.sort((a, b) => a.target.offsetTop - b.target.offsetTop);',
    '    setActiveToc(visible[0].target.id);',
    "  }, { rootMargin: '-20% 0px -70% 0px', threshold: [0, 1] });",
    '  sectionNodes.forEach((node) => observer.observe(node));',
    '}',
  ].join('\n');

  const csp = buildCsp(nonce, assetResult.retainedRemote);

  const html = fillTemplate(template, {
    title,
    csp,
    styles,
    toc: tocHtml,
    content: assetResult.html,
    nonce,
    script,
  });

  return {
    html,
    assets: assetResult.assets,
    warnings: assetResult.warnings,
    nonce,
    toc: tocItems,
  };
}
