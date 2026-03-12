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
    expect(result.html).toContain('aria-label="目录"');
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

  it('injects CSP nonce', async () => {
    const outputDir = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-reader-test-'));
    const result = await renderMarkdown('# Hi', {
      outDir: outputDir,
      inlineAll: true,
      fetchRemote: false,
    });

    expect(result.html).toMatch(/Content-Security-Policy/);
    expect(result.html).toMatch(/script-src 'nonce-[^']+'/);
    expect(result.html).toMatch(/<script nonce="[^"]+">/);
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

    expect(result.html).toContain('id="btn-toc"');
    expect(result.html).toContain('id="btn-word"');
    expect(result.html).toContain('id="btn-pdf"');
    expect(result.html).toContain('id="btn-ppt"');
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

    expect(result.html).toContain('html2pdf.bundle.min.js');
    expect(result.html).toContain('window.html2pdf');
    expect(result.html).toContain("window.alert('已触发前端 Word 下载逻辑')");
  });
});
