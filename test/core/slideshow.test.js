import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createSlideshow } from '../../src/core/slideshow.js';

describe('createSlideshow', () => {
  it('builds toc drawer and keeps natural image order', async () => {
    const imageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'slide-test-'));
    const outDir = await fs.mkdtemp(path.join(os.tmpdir(), 'slide-out-'));

    await fs.writeFile(path.join(imageDir, '10.png'), Buffer.alloc(200, 1));
    await fs.writeFile(path.join(imageDir, '2.png'), Buffer.alloc(200, 1));
    await fs.writeFile(path.join(imageDir, '1.png'), Buffer.alloc(200, 1));

    const result = await createSlideshow(imageDir, {
      inlineAll: true,
      outDir,
    });

    expect(result.html).toContain('slide-toc-drawer');
    expect(result.html).toContain('data-slide-index="0"');
    expect(result.html).toContain('data-slide-index="1"');
    expect(result.html).toContain('data-slide-index="2"');

    const pos1 = result.html.indexOf('<span class="slide-toc-label">1</span>');
    const pos2 = result.html.indexOf('<span class="slide-toc-label">2</span>');
    const pos10 = result.html.indexOf('<span class="slide-toc-label">10</span>');

    expect(pos1).toBeGreaterThan(-1);
    expect(pos2).toBeGreaterThan(pos1);
    expect(pos10).toBeGreaterThan(pos2);
  });
});
