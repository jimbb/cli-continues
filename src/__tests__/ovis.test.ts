import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const execFileMock = vi.fn();

vi.mock('node:child_process', () => ({ execFile: execFileMock }));

describe('Ovis pane detection', () => {
  beforeEach(() => {
    vi.resetModules();
    execFileMock.mockReset();
    delete process.env.CONTINUES_OVIS;
    delete process.env.HC_TERMINAL_ID;
  });

  afterEach(() => {
    delete process.env.CONTINUES_OVIS;
    delete process.env.HC_TERMINAL_ID;
  });

  it('honors explicit Ovis overrides without invoking hc', async () => {
    process.env.CONTINUES_OVIS = '1';
    const { isOvisPane } = await import('../utils/ovis.js');
    await expect(isOvisPane()).resolves.toBe(true);
    expect(execFileMock).not.toHaveBeenCalled();

    vi.resetModules();
    process.env.CONTINUES_OVIS = '0';
    const resetImport = await import('../utils/ovis.js');
    await expect(resetImport.isOvisPane()).resolves.toBe(false);
    expect(execFileMock).not.toHaveBeenCalled();
  });

  it('detects Ovis labels from hc JSON and computes the result once', async () => {
    process.env.HC_TERMINAL_ID = 't42';
    execFileMock.mockImplementation(
      (_file: string, _args: string[], _options: unknown, callback: (error: null, output: string) => void) => {
        callback(null, JSON.stringify({ labels: { 'herdr.space': 'ovis-test' } }));
      },
    );

    const { isOvisPane } = await import('../utils/ovis.js');
    await expect(isOvisPane()).resolves.toBe(true);
    await expect(isOvisPane()).resolves.toBe(true);
    expect(execFileMock).toHaveBeenCalledTimes(1);
    expect(execFileMock.mock.calls[0]?.[0]).toBe('hc');
    expect(execFileMock.mock.calls[0]?.[1]).toEqual(['get', 't42', '--json']);
    expect(execFileMock.mock.calls[0]?.[2].env.HC_TERMINAL_ID).toBeUndefined();
  });

  it('returns false when hc fails or the labels are unrelated', async () => {
    process.env.HC_TERMINAL_ID = 't42';
    execFileMock.mockImplementation(
      (_file: string, _args: string[], _options: unknown, callback: (error: Error, output: string) => void) => {
        callback(new Error('timeout'), '');
      },
    );

    const { isOvisPane } = await import('../utils/ovis.js');
    await expect(isOvisPane()).resolves.toBe(false);

    vi.resetModules();
    execFileMock.mockImplementation(
      (_file: string, _args: string[], _options: unknown, callback: (error: null, output: string) => void) => {
        callback(null, JSON.stringify({ labels: { unrelated: 'value' } }));
      },
    );
    const resetImport = await import('../utils/ovis.js');
    await expect(resetImport.isOvisPane()).resolves.toBe(false);
  });
});
