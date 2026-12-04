import type { ExecFileException } from 'node:child_process';
import { execFile } from 'node:child_process';
import { logger } from '../logger.js';
import type { UnifiedSession } from '../types/index.js';

const HC_TIMEOUT_MS = 1500;
let detection: Promise<boolean> | undefined;

function hcEnvironment(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  delete env.HC_TERMINAL_ID;
  return env;
}

function runHc(args: string[]): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      execFile(
        'hc',
        args,
        {
          env: hcEnvironment(),
          timeout: HC_TIMEOUT_MS,
          maxBuffer: 128 * 1024,
          windowsHide: true,
          encoding: 'utf8',
        },
        (error: ExecFileException | null, stdout: string | Buffer) => {
          if (error) {
            logger.debug('ovis: hc command failed', error.message);
            resolve(null);
            return;
          }

          resolve(stdout.toString());
        },
      );
    } catch (error) {
      logger.debug('ovis: hc command could not start', error);
      resolve(null);
    }
  });
}

async function detectOvisPane(): Promise<boolean> {
  if (process.env.CONTINUES_OVIS === '1') return true;
  if (process.env.CONTINUES_OVIS === '0') return false;

  const terminalId = process.env.HC_TERMINAL_ID;
  if (!terminalId) return false;

  const output = await runHc(['get', terminalId, '--json']);
  if (!output) return false;

  try {
    const value: unknown = JSON.parse(output);
    if (!value || typeof value !== 'object' || !('labels' in value)) return false;
    const labels = value.labels;
    if (!labels || typeof labels !== 'object') return false;

    return Object.keys(labels).some((key) => key.startsWith('ovis.') || key.startsWith('herdr.space'));
  } catch (error) {
    logger.debug('ovis: invalid hc get JSON', error);
    return false;
  }
}

/** Return whether this process is running in an Ovis/herdr-core pane. */
export function isOvisPane(): Promise<boolean> {
  detection ??= detectOvisPane();
  return detection;
}

/** Build the short label shown while a cross-tool handoff is active. */
export function ovisTabTitle(session: UnifiedSession): string {
  const summary = (session.summary || `${session.source} session`).replace(/\s+/g, ' ').trim();
  return `↪ ${summary.slice(0, 48)}`;
}

/** Set the current Ovis tab label without allowing a failed hc call to block a handoff. */
export async function labelOvisTab(session: UnifiedSession): Promise<void> {
  const terminalId = process.env.HC_TERMINAL_ID;
  if (!terminalId) return;

  await runHc(['label', terminalId, `ovis.tab=${ovisTabTitle(session)}`]);
}
