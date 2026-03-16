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
const HIGHLIGHT_CSS_LIGHT = require.resolve('highlight.js/styles/github.css');
const HIGHLIGHT_CSS_DARK = require.resolve('highlight.js/styles/github-dark.css');

const TOC_BASE_CSS = `
.markdown-body :is(h1, h2, h3, h4, h5, h6) {
  scroll-margin-top: 24px;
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

function buildTocTree(tocItems) {
  const root = { level: 0, children: [] };
  const stack = [root];

  for (const item of tocItems) {
    const node = {
      id: item.id,
      text: item.text,
      level: Math.min(6, Math.max(1, Number(item.level) || 1)),
      children: [],
    };

    while (stack.length > 1 && node.level <= stack[stack.length - 1].level) {
      stack.pop();
    }

    const parent = stack[stack.length - 1];
    parent.children.push(node);
    stack.push(node);
  }

  return root.children;
}

function renderTocNodes(nodes) {
  if (!nodes.length) {
    return '';
  }

  const listHtml = nodes
    .map((node) => {
      const safeText = escapeHtml(node.text);
      const safeId = escapeHtml(node.id);
      const childHtml = renderTocNodes(node.children);
      return `<li><a class="toc-link toc-level-${node.level}" href="#${safeId}" data-toc-id="${safeId}">${safeText}</a>${childHtml}</li>`;
    })
    .join('');

  return `<ul>${listHtml}</ul>`;
}

function buildTocHtml(tocItems) {
  if (!tocItems.length) {
    return '<p class="toc-empty">当前文档没有标题结构</p>';
  }

  const tree = buildTocTree(tocItems);
  return renderTocNodes(tree);
}

async function loadStyles(theme) {
  const themeName = theme || 'light';
  const builtInThemePath =
    themeName === 'dark'
      ? path.join(THEME_DIR, 'dark.css')
      : path.join(THEME_DIR, 'light.css');
  const customThemePath =
    themeName === 'light' || themeName === 'dark'
      ? null
      : path.resolve(themeName);

  const highlightCssPath = themeName === 'dark' ? HIGHLIGHT_CSS_DARK : HIGHLIGHT_CSS_LIGHT;
  const customThemePromise = customThemePath
    ? fs.readFile(customThemePath, 'utf8').catch((error) => {
      if (error && error.code === 'ENOENT') {
        throw new Error(`theme not found: ${themeName}. Use "light", "dark", or a valid CSS file path.`);
      }
      throw error;
    })
    : Promise.resolve('');

  const [builtInTheme, githubCss, highlightCss, customTheme = ''] = await Promise.all([
    fs.readFile(builtInThemePath, 'utf8'),
    fs.readFile(GITHUB_MARKDOWN_CSS_PATH, 'utf8'),
    fs.readFile(highlightCssPath, 'utf8'),
    customThemePromise,
  ]);

  const mergedCss = `${githubCss}\n${highlightCss}\n${builtInTheme}\n${TOC_BASE_CSS}\n${customTheme}`;
  return `<style>${mergedCss}</style>`;
}

function fillTemplate(template, params) {
  return template
    .replace('{{EXPORT_MANIFEST_JSON}}', params.exportManifestJson ?? '{}')
    .replace('{{CSS_INJECTION}}', params.cssInjection)
    .replace('{{TOC_CONTENT}}', params.tocContent)
    .replace('{{CONTENT}}', params.content);
}

export async function renderMarkdown(markdownString, options = {}) {
  const {
    theme = 'light',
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

  const [template, cssContent] = await Promise.all([
    fs.readFile(TEMPLATE_PATH, 'utf8'),
    loadStyles(theme),
  ]);

  const html = fillTemplate(template, {
    exportManifestJson: '{}',
    cssInjection: cssContent,
    tocContent: tocHtml,
    content: assetResult.html,
  });

  return {
    html,
    assets: assetResult.assets,
    warnings: assetResult.warnings,
    toc: tocItems,
  };
}
