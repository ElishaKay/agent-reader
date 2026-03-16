import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderMarkdown } from '../../src/core/renderer.js';

describe('renderMarkdown', () => {
  it('renders basic markdown structures', async () => {
    const outputDir = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-reader-test-'));
    const markdown = '# Hello\n\n- A\n- B\n\n|a|b|\n|-|-|\n|1|2|';

    const result = await renderMarkdown(markdown, {
      outDir: outputDir,
      inlineAll: true,
      fetchRemote: false,
    });

    expect(result.html).toContain('<h1 id="hello">Hello</h1>');
    expect(result.html).toContain('<ul>');
    expect(result.html).toContain('<table>');
    expect(result.html).toContain('id="toc-container"');
    expect(result.html).toContain('href="#hello"');
  });

  it('keeps syntax highlight classes', async () => {
    const outputDir = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-reader-test-'));
    const markdown = '```js\nconst a = 1\n```';
    const result = await renderMarkdown(markdown, {
      outDir: outputDir,
      inlineAll: true,
      fetchRemote: false,
    });

    expect(result.html).toContain('hljs');
    expect(result.html).toContain('language-js');
  });

  it('sanitizes script tags and keeps class attributes', async () => {
    const outputDir = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-reader-test-'));
    const markdown = '<script>alert(1)</script><div class="hljs-keyword">ok</div>';
    const result = await renderMarkdown(markdown, {
      outDir: outputDir,
      inlineAll: true,
      fetchRemote: false,
    });

    expect(result.html).not.toContain('<script>alert(1)</script>');
    expect(result.html).toContain('class="hljs-keyword"');
  });

  it('replaces template placeholders for css and toc', async () => {
    const outputDir = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-reader-test-'));
    const result = await renderMarkdown('# Hi', {
      outDir: outputDir,
      inlineAll: true,
      fetchRemote: false,
    });

    expect(result.html).toContain('<style>');
    expect(result.html).toContain('window.__EXPORT_MANIFEST__ = {};');
    expect(result.html).not.toContain('{{CSS_INJECTION}}');
    expect(result.html).not.toContain('{{TOC_CONTENT}}');
    expect(result.html).not.toContain('{{CONTENT}}');
    expect(result.html).not.toContain('{{EXPORT_MANIFEST_JSON}}');
  });

  it('creates stable ids for duplicated headings', async () => {
    const outputDir = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-reader-test-'));
    const markdown = '# Topic\n\n## Topic\n\n## Topic';
    const result = await renderMarkdown(markdown, {
      outDir: outputDir,
      inlineAll: true,
      fetchRemote: false,
    });

    expect(result.html).toContain('id="topic"');
    expect(result.html).toContain('id="topic-2"');
    expect(result.html).toContain('id="topic-3"');
  });

  it('builds toolbar controls and leveled toc links', async () => {
    const outputDir = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-reader-test-'));
    const markdown = '# Overview\n\n## Details\n\n### Deep Dive';
    const result = await renderMarkdown(markdown, {
      outDir: outputDir,
      inlineAll: true,
      fetchRemote: false,
    });

    expect(result.html).toContain('id="btn-toggle-toc"');
    expect(result.html).toContain('id="btn-export-word"');
    expect(result.html).toContain('id="btn-export-pdf"');
    expect(result.html).toContain('class="toc-link toc-level-1"');
    expect(result.html).toContain('class="toc-link toc-level-2"');
    expect(result.html).toContain('class="toc-link toc-level-3"');
  });

  it('includes frontend export scripts and handlers', async () => {
    const outputDir = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-reader-test-'));
    const markdown = '# Title';
    const result = await renderMarkdown(markdown, {
      outDir: outputDir,
      inlineAll: true,
      fetchRemote: false,
    });

    expect(result.html).toContain('DOMContentLoaded');
    expect(result.html).toContain('btn-export-word');
    expect(result.html).toContain('btn-export-pdf');
  });

  it('returns a friendly message when custom theme file is missing', async () => {
    const outputDir = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-reader-test-'));
    const missingThemePath = path.join(outputDir, 'missing-theme.css');

    await expect(renderMarkdown('# Title', {
      theme: missingThemePath,
      inlineAll: true,
      fetchRemote: false,
    })).rejects.toThrow('theme not found');
  });
});
