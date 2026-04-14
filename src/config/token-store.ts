import { randomBytes } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import envPaths from 'env-paths';

export interface TokenConfig {
  version: 1;
  token: string;
  createdAt: string;
  source: 'generated' | 'provided' | 'claimed';
}

export type TokenStoreErrorCode =
  | 'permissions_too_loose'
  | 'malformed_json'
  | 'version_unsupported'
  | 'missing_required_field'
  | 'io_error';

export class TokenStoreError extends Error {
  readonly code: TokenStoreErrorCode;
  override readonly cause?: unknown;

  constructor(code: TokenStoreErrorCode, message: string, cause?: unknown) {
    super(message);
    this.name = 'TokenStoreError';
    this.code = code;
    if (cause !== undefined) this.cause = cause;
  }
}

const CONFIG_FILENAME = 'config.json';
const EXPECTED_MODE = 0o600;
const DIR_MODE = 0o700;

// Resolved on every call so tests can rebind MALLARD_CONFIG_PATH_OVERRIDE per case.
// Production callers should treat the result as stable for the process lifetime.
export function getConfigPath(): string {
  const override = process.env.MALLARD_CONFIG_PATH_OVERRIDE;
  if (typeof override === 'string' && override.length > 0) return override;
  const paths = envPaths('mallard', { suffix: '' });
  return join(paths.config, CONFIG_FILENAME);
}

export function getConfigDir(): string {
  return dirname(getConfigPath());
}

export function checkPermissions(path: string): void {
  if (process.platform === 'win32') return;

  let stats;
  try {
    stats = statSync(path);
  } catch (err) {
    throw new TokenStoreError('io_error', `Could not stat config at ${path}`, err);
  }

  const mode = stats.mode & 0o777;
  // Reject anything beyond owner read + owner write. Any group, other, or
  // owner-execute bit is treated as "looser than 0o600".
  if ((mode & ~EXPECTED_MODE) !== 0) {
    throw new TokenStoreError(
      'permissions_too_loose',
      `Config file at ${path} has permissions ${formatMode(mode)}; ` +
        `Mallard refuses to load it until it is 0600. ` +
        `Run \`chmod 600 ${path}\` or \`mallard init --force\` to regenerate.`,
    );
  }
}

function formatMode(mode: number): string {
  return '0' + (mode & 0o777).toString(8).padStart(3, '0');
}

export function loadConfig(): TokenConfig | null {
  const path = getConfigPath();
  if (!existsSync(path)) return null;

  checkPermissions(path);

  let raw: string;
  try {
    raw = readFileSync(path, 'utf8');
  } catch (err) {
    throw new TokenStoreError('io_error', `Could not read config at ${path}`, err);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new TokenStoreError(
      'malformed_json',
      `Config at ${path} is not valid JSON`,
      err,
    );
  }

  return validateConfig(parsed, path);
}

function validateConfig(parsed: unknown, path: string): TokenConfig {
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new TokenStoreError(
      'malformed_json',
      `Config at ${path} is not a JSON object`,
    );
  }

  const obj = parsed as Record<string, unknown>;

  if (obj.version !== 1) {
    throw new TokenStoreError(
      'version_unsupported',
      `Config at ${path} has version=${JSON.stringify(obj.version)}; only version 1 is supported. ` +
        `Delete the file and run \`mallard init\` to regenerate.`,
    );
  }

  for (const field of ['token', 'createdAt', 'source'] as const) {
    const value = obj[field];
    if (typeof value !== 'string' || value.length === 0) {
      throw new TokenStoreError(
        'missing_required_field',
        `Config at ${path} is missing required field "${field}"`,
      );
    }
  }

  const source = obj.source;
  if (source !== 'generated' && source !== 'provided' && source !== 'claimed') {
    throw new TokenStoreError(
      'missing_required_field',
      `Config at ${path} has an unrecognised "source" value`,
    );
  }

  return {
    version: 1,
    token: obj.token as string,
    createdAt: obj.createdAt as string,
    source,
  };
}

export function saveConfig(config: TokenConfig): void {
  const path = getConfigPath();
  const dir = getConfigDir();

  try {
    mkdirSync(dir, { recursive: true, mode: DIR_MODE });
  } catch (err) {
    throw new TokenStoreError(
      'io_error',
      `Could not create config directory at ${dir}`,
      err,
    );
  }

  // mkdirSync with { mode } only applies to directories it creates; existing
  // directories keep whatever permissions they had. Force 0o700 explicitly.
  if (process.platform !== 'win32') {
    try {
      chmodSync(dir, DIR_MODE);
    } catch (err) {
      throw new TokenStoreError(
        'io_error',
        `Could not set permissions on ${dir}`,
        err,
      );
    }
  }

  const tempPath = `${path}.tmp-${randomBytes(8).toString('hex')}`;
  const payload = JSON.stringify(config, null, 2) + '\n';

  try {
    writeFileSync(tempPath, payload, { encoding: 'utf8', mode: EXPECTED_MODE });
    if (process.platform !== 'win32') {
      chmodSync(tempPath, EXPECTED_MODE);
    }
    renameSync(tempPath, path);
    if (process.platform !== 'win32') {
      chmodSync(path, EXPECTED_MODE);
    }
  } catch (err) {
    try { unlinkSync(tempPath); } catch { /* best-effort cleanup */ }
    throw new TokenStoreError(
      'io_error',
      `Could not write config to ${path}`,
      err,
    );
  }
}

export function deleteConfig(): void {
  const path = getConfigPath();
  if (!existsSync(path)) return;
  try {
    unlinkSync(path);
  } catch (err) {
    throw new TokenStoreError(
      'io_error',
      `Could not delete config at ${path}`,
      err,
    );
  }
}
