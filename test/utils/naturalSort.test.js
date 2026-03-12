import { describe, expect, it } from 'vitest';
import { naturalSort } from '../../src/utils/naturalSort.js';

describe('natural sort', () => {
  it('sorts numeric file names naturally', () => {
    const sorted = naturalSort(['1.png', '10.png', '2.png', '20.png']);
    expect(sorted).toEqual(['1.png', '2.png', '10.png', '20.png']);
  });
});
