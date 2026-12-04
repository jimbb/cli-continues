import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionContext, UnifiedSession } from '../types/index.js';

const execFileMock = vi.fn();
const spawnMock = vi.fn();
const extractContextMock = vi.fn<() => Promise<SessionContext>>();
const saveContextMock = vi.fn();

vi.mock('node:child_process', () => ({
  execFile: execFileMock,
  spawn: spawnMock,
}));

vi.mock('../utils/index.js', () => ({
  extractContext: extractContextMock,
  saveContext: saveContextMock,
}));

const { crossToolResume } = await import('../utils/resume.js');

function makeSession(cwd: string): UnifiedSession {
  return {
    id: 'ovis-handoff-test',
    source: 'claude',
    cwd,
    summary: 'Carry this focused handoff into Ovis',
    lines: 1,
    bytes: 1,
    createdAt: new Date('2026-04-15T00:00:00.000Z'),
    updatedAt: new Date('2026-04-15T00:00:00.000Z'),
    originalPath: path.join(cwd, 'session.jsonl'),
  };
}

function makeContext(session: UnifiedSession): SessionContext {
  return {
    session,
    recentMessages: [],
    filesModified: [],
    pendingTasks: [],
    toolSummaries: [],
    markdown: '# Full handoff context',
  };
}

describe('Ovis cross-tool handoffs', () => {
  let cwd: string;

  beforeEach(() => {
    cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'continues-ovis-handoff-'));
    process.env.CONTINUES_OVIS = '1';
    process.env.HC_TERMINAL_ID = 't42';
    execFileMock.mockReset();
    execFileMock.mockImplementation(
      (_file: string, _args: string[], _options: unknown, callback: (error: null, output: string) => void) => {
        callback(null, '');
      },
    );
    extractContextMock.mockReset();
    saveContextMock.mockReset();
  });

  afterEach(() => {
    delete process.env.CONTINUES_OVIS;
    delete process.env.HC_TERMINAL_ID;
    fs.rmSync(cwd, { recursive: true, force: true });
  });

  it('uses the reference prompt by default and labels the Ovis tab', async () => {
    const session = makeSession(cwd);
    extractContextMock.mockResolvedValue(makeContext(session));
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    await crossToolResume(session, 'codex', 'inline', undefined, { debugPrompt: true });

    expect(logSpy.mock.calls[0]?.[0]).toBe(
      'Continue the Claude Code session by reading .continues-handoff-ovis-handoff-test.md in the current directory.',
    );
    expect(execFileMock).toHaveBeenCalledWith(
      'hc',
      ['label', 't42', 'ovis.tab=↪ Carry this focused handoff into Ovis'],
      expect.objectContaining({ timeout: 1500 }),
      expect.any(Function),
    );
    expect(execFileMock.mock.calls[0]?.[2].env.HC_TERMINAL_ID).toBeUndefined();
    logSpy.mockRestore();
  });

  it('allows --inline to force the full prompt in Ovis', async () => {
    const session = makeSession(cwd);
    extractContextMock.mockResolvedValue(makeContext(session));
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    await crossToolResume(session, 'codex', 'inline', undefined, { debugPrompt: true, inline: true });

    expect(logSpy.mock.calls.at(-1)?.[0]).toContain('# Full handoff context');
    logSpy.mockRestore();
  });
});
