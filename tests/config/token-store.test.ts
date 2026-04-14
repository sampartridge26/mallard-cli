import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  TokenStoreError,
  deleteConfig,
  getConfigDir,
  getConfigPath,
  loadConfig,
  saveConfig,
  type TokenConfig,
} from '../../src/config/token-store.js';

const isUnix = process.platform !== 'win32';

const SAMPLE_TOKEN = 'mlrd_anon_' + 'a'.repeat(48);

const sampleConfig: TokenConfig = {
  version: 1,
  token: SAMPLE_TOKEN,
  createdAt: '2026-04-14T10:00:00Z',
  source: 'generated',
};

describe('token-store', () => {
  let tmpRoot: string;
  let configPath: string;
  let originalOverride: string | undefined;

  beforeEach(() => {
    originalOverride = process.env.MALLARD_CONFIG_PATH_OVERRIDE;
    tmpRoot = mkdtempSync(join(tmpdir(), 'mallard-cli-test-'));
    configPath = join(tmpRoot, 'config.json');
    process.env.MALLARD_CONFIG_PATH_OVERRIDE = configPath;
  });

  afterEach(() => {
    if (originalOverride === undefined) {
      delete process.env.MALLARD_CONFIG_PATH_OVERRIDE;
    } else {
      process.env.MALLARD_CONFIG_PATH_OVERRIDE = originalOverride;
    }
    rmSync(tmpRoot, { recursive: true, force: true });
  });

  describe('getConfigPath', () => {
    it('returns the override path when MALLARD_CONFIG_PATH_OVERRIDE is set', () => {
      expect(getConfigPath()).toBe(configPath);
    });

    it('returns an env-paths-derived path when the override is not set', () => {
      delete process.env.MALLARD_CONFIG_PATH_OVERRIDE;
      const path = getConfigPath();
      expect(path).toContain('mallard');
      expect(path.endsWith('config.json')).toBe(true);
    });

    it('returns an env-paths-derived path when the override is an empty string', () => {
      process.env.MALLARD_CONFIG_PATH_OVERRIDE = '';
      const path = getConfigPath();
      expect(path.endsWith('config.json')).toBe(true);
      expect(path).not.toBe('');
    });
  });

  describe('getConfigDir', () => {
    it('returns the directory containing the config file', () => {
      expect(getConfigDir()).toBe(dirname(configPath));
    });
  });

  describe('saveConfig', () => {
    it('writes a JSON file containing the exact config', () => {
      saveConfig(sampleConfig);
      expect(existsSync(configPath)).toBe(true);
      const raw = readFileSync(configPath, 'utf8');
      expect(JSON.parse(raw)).toEqual(sampleConfig);
    });

    it('writes human-readable JSON (2-space indentation, trailing newline)', () => {
      saveConfig(sampleConfig);
      const raw = readFileSync(configPath, 'utf8');
      expect(raw).toContain('\n  "version": 1');
      expect(raw.endsWith('\n')).toBe(true);
    });

    it.skipIf(!isUnix)('creates the config file with mode 0600 on Unix', () => {
      saveConfig(sampleConfig);
      const mode = statSync(configPath).mode & 0o777;
      expect(mode).toBe(0o600);
    });

    it.skipIf(!isUnix)('creates the parent directory with mode 0700 on Unix', () => {
      const nestedDir = join(tmpRoot, 'nested');
      const nestedPath = join(nestedDir, 'config.json');
      process.env.MALLARD_CONFIG_PATH_OVERRIDE = nestedPath;

      saveConfig(sampleConfig);

      expect(existsSync(nestedPath)).toBe(true);
      const dirMode = statSync(nestedDir).mode & 0o777;
      expect(dirMode).toBe(0o700);
    });

    it('overwrites an existing config atomically', () => {
      saveConfig(sampleConfig);
      const second: TokenConfig = { ...sampleConfig, source: 'provided' };
      saveConfig(second);

      const raw = readFileSync(configPath, 'utf8');
      expect(JSON.parse(raw)).toEqual(second);
    });

    it('leaves no .tmp- files behind after a successful save', () => {
      saveConfig(sampleConfig);
      saveConfig(sampleConfig);

      const entries = readdirSync(tmpRoot);
      const stray = entries.filter((name) => name.includes('.tmp-'));
      expect(stray).toEqual([]);
    });
  });

  describe('loadConfig', () => {
    it('returns null when the file does not exist', () => {
      expect(loadConfig()).toBeNull();
    });

    it('returns the parsed config when the file exists and is valid', () => {
      saveConfig(sampleConfig);
      expect(loadConfig()).toEqual(sampleConfig);
    });

    it.skipIf(!isUnix)(
      'throws permissions_too_loose when the file mode is looser than 0o600',
      () => {
        saveConfig(sampleConfig);
        chmodSync(configPath, 0o644);

        const err = captureError(() => loadConfig());
        expect(err).toBeInstanceOf(TokenStoreError);
        expect((err as TokenStoreError).code).toBe('permissions_too_loose');
      },
    );

    it.skipIf(!isUnix)(
      'throws permissions_too_loose when group/other bits are set',
      () => {
        saveConfig(sampleConfig);
        chmodSync(configPath, 0o660);

        const err = captureError(() => loadConfig());
        expect((err as TokenStoreError).code).toBe('permissions_too_loose');
      },
    );

    it('throws malformed_json when the file is not valid JSON', () => {
      writeFileWithMode(configPath, 'not json {', 0o600);

      const err = captureError(() => loadConfig());
      expect(err).toBeInstanceOf(TokenStoreError);
      expect((err as TokenStoreError).code).toBe('malformed_json');
    });

    it('throws malformed_json when the content is a JSON array (not an object)', () => {
      writeFileWithMode(configPath, '[]', 0o600);

      const err = captureError(() => loadConfig());
      expect((err as TokenStoreError).code).toBe('malformed_json');
    });

    it('throws version_unsupported when version is not 1', () => {
      writeFileWithMode(
        configPath,
        JSON.stringify({ version: 99, token: 'x', createdAt: 'now', source: 'generated' }),
        0o600,
      );

      const err = captureError(() => loadConfig());
      expect((err as TokenStoreError).code).toBe('version_unsupported');
    });

    it('throws missing_required_field when a field is absent', () => {
      writeFileWithMode(
        configPath,
        JSON.stringify({ version: 1, createdAt: 'now', source: 'generated' }),
        0o600,
      );

      const err = captureError(() => loadConfig());
      expect((err as TokenStoreError).code).toBe('missing_required_field');
    });

    it('throws missing_required_field when source is not a known enum value', () => {
      writeFileWithMode(
        configPath,
        JSON.stringify({ version: 1, token: 'x', createdAt: 'now', source: 'unknown' }),
        0o600,
      );

      const err = captureError(() => loadConfig());
      expect((err as TokenStoreError).code).toBe('missing_required_field');
    });

    it('does not leak the token value in error messages', () => {
      const payload = JSON.stringify({
        version: 1,
        token: 'mlrd_anon_SECRET_VALUE_NEVER_LEAK',
        createdAt: 'now',
        source: 'bogus',
      });
      writeFileWithMode(configPath, payload, 0o600);

      const err = captureError(() => loadConfig());
      expect(err).toBeDefined();
      expect((err as Error).message).not.toContain('SECRET_VALUE_NEVER_LEAK');
    });
  });

  describe('deleteConfig', () => {
    it('removes an existing config file', () => {
      saveConfig(sampleConfig);
      expect(existsSync(configPath)).toBe(true);

      deleteConfig();
      expect(existsSync(configPath)).toBe(false);
    });

    it('silently does nothing if the file does not exist', () => {
      expect(existsSync(configPath)).toBe(false);
      expect(() => deleteConfig()).not.toThrow();
    });
  });
});

function captureError(fn: () => unknown): unknown {
  try {
    fn();
  } catch (err) {
    return err;
  }
  throw new Error('expected fn to throw, but it did not');
}

function writeFileWithMode(path: string, contents: string, mode: number): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, contents, { mode });
  if (isUnix) chmodSync(path, mode);
}
