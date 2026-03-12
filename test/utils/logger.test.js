import { describe, expect, it, vi } from 'vitest';
import { createLogger } from '../../src/utils/logger.js';

describe('logger', () => {
  it('keeps stdout clean in agent mode', () => {
    const stdoutWrite = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const stderrWrite = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

    const logger = createLogger('agent', false);
    logger.info('agent-info');

    expect(stdoutWrite).not.toHaveBeenCalled();
    expect(stderrWrite).toHaveBeenCalled();

    stdoutWrite.mockRestore();
    stderrWrite.mockRestore();
  });
});
