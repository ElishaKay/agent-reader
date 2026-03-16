import { promises as fs } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { beforeAll, describe, expect, it } from 'vitest';

let templateScript = '';

class FakeClassList {
  constructor(initial = '') {
    this.values = new Set(initial.split(/\s+/).filter(Boolean));
  }

  add(value) {
    this.values.add(value);
  }

  remove(value) {
    this.values.delete(value);
  }

  toggle(value) {
    if (this.values.has(value)) {
      this.values.delete(value);
      return false;
    }
    this.values.add(value);
    return true;
  }

  contains(value) {
    return this.values.has(value);
  }
}

class FakeElement {
  constructor(tagName, ownerDocument, options = {}) {
    this.tagName = tagName.toUpperCase();
    this.ownerDocument = ownerDocument;
    this.id = options.id || '';
    this.className = options.className || '';
    this.classList = new FakeClassList(options.className || '');
    this.innerHTML = options.innerHTML || '';
    this.attributes = {};
    this.listeners = {};
    this.children = [];
    this.disabled = false;
    this.href = options.href || '';
    this.download = options.download || '';
    this.rel = '';
    this.textContent = options.textContent || '';
    this.svgOuterHTML = options.svgOuterHTML || '<svg></svg>';
    this.spanNode = options.spanNode || null;
  }

  addEventListener(type, handler) {
    this.listeners[type] = handler;
  }

  async click() {
    if (this.listeners.click) {
      return this.listeners.click.call(this, { stopPropagation() {} });
    }
    return undefined;
  }

  querySelector(selector) {
    if (selector === 'svg') {
      return { outerHTML: this.svgOuterHTML };
    }
    if (selector === 'span') {
      return this.spanNode;
    }
    return null;
  }

  querySelectorAll() {
    return [];
  }

  replaceWith(replacement) {
    this.ownerDocument.registerElement(replacement);
  }

  appendChild(child) {
    this.children.push(child);
    if (child.id) {
      this.ownerDocument.registerElement(child);
    }
    return child;
  }

  removeChild(child) {
    this.children = this.children.filter((item) => item !== child);
    return child;
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }
}

function createHarness({ protocol = 'file:', manifest = {} } = {}) {
  const elements = new Map();
  const body = new FakeElement('body', null);
  const document = {
    body,
    readyHandler: null,
    registerElement(element) {
      if (element.id) {
        elements.set(element.id, element);
      }
      return element;
    },
    addEventListener(type, handler) {
      if (type === 'DOMContentLoaded') {
        this.readyHandler = handler;
      }
    },
    createElement(tagName) {
      return new FakeElement(tagName, document);
    },
    getElementById(id) {
      return elements.get(id) || null;
    },
    querySelectorAll(selector) {
      if (selector === '#toc-container li' || selector === '.markdown-body table') {
        return [];
      }
      return [];
    },
    querySelector(selector) {
      if (selector === '.markdown-body h1') {
        return { innerText: 'Sample Doc' };
      }
      return null;
    },
  };
  body.ownerDocument = document;

  const toggleSpan = { textContent: '收起目录' };
  document.registerElement(new FakeElement('aside', document, { id: 'sidebar' }));
  document.registerElement(new FakeElement('main', document, { id: 'main-content' }));
  document.registerElement(new FakeElement('button', document, {
    id: 'btn-toggle-toc',
    className: 'action-btn',
    innerHTML: '<svg></svg><span>收起目录</span>',
    spanNode: toggleSpan,
  }));
  document.registerElement(new FakeElement('button', document, {
    id: 'btn-export-pdf',
    className: 'action-btn primary',
    innerHTML: '<svg></svg><span>导出 PDF</span>',
  }));
  document.registerElement(new FakeElement('button', document, {
    id: 'btn-export-word',
    className: 'action-btn primary',
    innerHTML: '<svg></svg><span>导出 Word</span>',
  }));

  const fetchCalls = [];
  let printCount = 0;
  let timeoutId = 0;

  const context = {
    console,
    document,
    window: {
      __EXPORT_MANIFEST__: manifest,
      location: {
        protocol,
        pathname: '/doc.html',
      },
      print() {
        printCount += 1;
      },
      setTimeout() {
        timeoutId += 1;
        return timeoutId;
      },
      clearTimeout() {},
      URL: {
        createObjectURL() {
          return 'blob:download';
        },
        revokeObjectURL() {},
      },
    },
    fetch: async (url) => {
      fetchCalls.push(url);
      return {
        ok: true,
        async blob() {
          return Buffer.from('pdf');
        },
      };
    },
    encodeURIComponent,
  };

  context.window.document = document;
  vm.runInNewContext(templateScript, context);
  document.readyHandler();

  return {
    document,
    fetchCalls,
    get printCount() {
      return printCount;
    },
  };
}

beforeAll(async () => {
  const templatePath = path.resolve('src/templates/document.html');
  const template = await fs.readFile(templatePath, 'utf8');
  const scriptMatches = [...template.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  templateScript = scriptMatches[scriptMatches.length - 1][1];
});

describe('document template export behavior', () => {
  it('turns file:// pdf action into a local download link when manifest is present', () => {
    const harness = createHarness({
      protocol: 'file:',
      manifest: { name: 'rendered', pdf: './rendered.pdf' },
    });

    const pdfLink = harness.document.getElementById('btn-export-pdf');
    expect(pdfLink.tagName).toBe('A');
    expect(pdfLink.href).toBe('./rendered.pdf');
    expect(pdfLink.download).toBe('rendered.pdf');
  });

  it('falls back to window.print for file:// pdf when manifest is empty', async () => {
    const harness = createHarness({
      protocol: 'file:',
      manifest: {},
    });

    const pdfButton = harness.document.getElementById('btn-export-pdf');
    await pdfButton.click();
    expect(harness.printCount).toBe(1);
    expect(pdfButton.innerHTML).toContain('打印为 PDF');
  });

  it('keeps using /api/export over http even when manifest exists', async () => {
    const harness = createHarness({
      protocol: 'http:',
      manifest: { name: 'rendered', pdf: './rendered.pdf' },
    });

    const pdfButton = harness.document.getElementById('btn-export-pdf');
    await pdfButton.click();
    expect(harness.fetchCalls[0]).toContain('/api/export?format=pdf');
  });
});
