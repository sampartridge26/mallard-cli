import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

vi.mock('@inquirer/prompts', () => ({
  password: vi.fn(),
  select: vi.fn(),
}));

vi.mock('@trymallard/sdk', async () => {
  const actual = await vi.importActual<typeof import('@trymallard/sdk')>(
    '@trymallard/sdk',
  );
  return {
    ...actual,
    Mallard: vi.fn(),
  };
});

import { password, select } from '@inquirer/prompts';
import {
  Mallard,
  MallardAuthError,
  MallardNetworkError,
  MallardServerError,
} from '@trymallard/sdk';
import { runInitCommand } from '../../src/commands/init.js';
import {
  loadConfig,
  saveConfig,
  type TokenConfig,
} from '../../src/config/token-store.js';
import { isValidAnonToken } from '../../src/config/token-format.js';

const VALID_USER_TOKEN = `mlrd_live_${'a'.repeat(48)}`;
const EXISTING_CONFIG: TokenConfig = {
  version: 1,
  token: `mlrd_anon_${'b'.repeat(48)}`,
  createdAt: '2026-01-01T00:00:00Z',
  source: 'generated',
};

describe('runInitCommand', () => {
  let tmpRoot: string;
  let configPath: string;
  let originalOverride: string | undefined;
  let logSpy: ReturnType<typeof vi.spyOn>;
  let errSpy: ReturnType<typeof vi.spyOn>;
  let warnSpy: ReturnType<typeof vi.spyOn>;
  let recordMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    originalOverride = process.env.MALLARD_CONFIG_PATH_OVERRIDE;
    tmpRoot = mkdtempSync(join(tmpdir(), 'mallard-cli-init-test-'));
    configPath = join(tmpRoot, 'config.json');
    process.env.MALLARD_CONFIG_PATH_OVERRIDE = configPath;

    logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    recordMock = vi.fn().mockResolvedValue({
      eventId: 'evt-verify',
      status: 'captured',
      enrichmentState: 'pending',
    });
    vi.mocked(Mallard).mockImplementation(
      () => ({ record: recordMock }) as unknown as Mallard,
    );

    vi.mocked(password).mockReset();
    vi.mocked(select).mockReset();
  });

  afterEach(() => {
    if (originalOverride === undefined) {
      delete process.env.MALLARD_CONFIG_PATH_OVERRIDE;
    } else {
      process.env.MALLARD_CONFIG_PATH_OVERRIDE = originalOverride;
    }
    rmSync(tmpRoot, { recursive: true, force: true });
    logSpy.mockRestore();
    errSpy.mockRestore();
    warnSpy.mockRestore();
    vi.restoreAllMocks();
  });

  describe('with no existing config', () => {
    it('generates a new anonymous token and saves it (verify disabled)', async () => {
      vi.mocked(select).mockResolvedValue('generated');

      const outcome = await runInitCommand({ verify: false, force: false });

      expect(outcome.status).toBe('success');
      if (outcome.status !== 'success') return;
      expect(isValidAnonToken(outcome.token)).toBe(true);

      const saved = loadConfig();
      expect(saved).not.toBeNull();
      expect(saved?.source).toBe('generated');
      expect(saved?.token).toBe(outcome.token);
      expect(recordMock).not.toHaveBeenCalled();
    });

    it('accepts a user-provided valid token (verify disabled)', async () => {
      vi.mocked(select).mockResolvedValue('provided');
      vi.mocked(password).mockResolvedValue(VALID_USER_TOKEN);

      const outcome = await runInitCommand({ verify: false, force: false });

      expect(outcome.status).toBe('success');
      const saved = loadConfig();
      expect(saved?.token).toBe(VALID_USER_TOKEN);
      expect(saved?.source).toBe('provided');
    });

    it('trims whitespace from a user-pasted token', async () => {
      vi.mocked(select).mockResolvedValue('provided');
      vi.mocked(password).mockResolvedValueOnce(`  ${VALID_USER_TOKEN}\n`);

      const outcome = await runInitCommand({ verify: false, force: false });

      expect(outcome.status).toBe('success');
      expect(loadConfig()?.token).toBe(VALID_USER_TOKEN);
    });

    it('retries on invalid tokens and succeeds on the third attempt', async () => {
      vi.mocked(select).mockResolvedValue('provided');
      vi.mocked(password)
        .mockResolvedValueOnce('not_a_token')
        .mockResolvedValueOnce('mlrd_live_short')
        .mockResolvedValueOnce(VALID_USER_TOKEN);

      const outcome = await runInitCommand({ verify: false, force: false });

      expect(outcome.status).toBe('success');
      expect(vi.mocked(password)).toHaveBeenCalledTimes(3);
    });

    it('returns user_input_error after three failed token attempts', async () => {
      vi.mocked(select).mockResolvedValue('provided');
      vi.mocked(password)
        .mockResolvedValueOnce('bad1')
        .mockResolvedValueOnce('bad2')
        .mockResolvedValueOnce('bad3');

      const outcome = await runInitCommand({ verify: false, force: false });

      expect(outcome.status).toBe('user_input_error');
      expect(existsSync(configPath)).toBe(false);
    });
  });

  describe('with an existing config', () => {
    beforeEach(() => {
      saveConfig(EXISTING_CONFIG);
    });

    it('exits with already_configured when --force is not passed', async () => {
      vi.mocked(select).mockResolvedValue('generated');

      const outcome = await runInitCommand({ verify: false, force: false });

      expect(outcome.status).toBe('already_configured');
      // Should not have called the prompts
      expect(vi.mocked(select)).not.toHaveBeenCalled();
      // Config should be unchanged
      expect(loadConfig()).toEqual(EXISTING_CONFIG);
    });

    it('overwrites when --force is passed', async () => {
      vi.mocked(select).mockResolvedValue('generated');

      const outcome = await runInitCommand({ verify: false, force: true });

      expect(outcome.status).toBe('success');
      const saved = loadConfig();
      expect(saved?.token).not.toBe(EXISTING_CONFIG.token);
      expect(saved?.source).toBe('generated');
    });
  });

  describe('verification', () => {
    it('saves the token when the API returns a 2xx', async () => {
      vi.mocked(select).mockResolvedValue('generated');

      const outcome = await runInitCommand({ verify: true, force: false });

      expect(outcome.status).toBe('success');
      expect(recordMock).toHaveBeenCalledOnce();
      expect(loadConfig()).not.toBeNull();
    });

    it('aborts without saving when the API returns 401', async () => {
      vi.mocked(select).mockResolvedValue('generated');
      recordMock.mockRejectedValue(new MallardAuthError('unauthorized'));

      const outcome = await runInitCommand({ verify: true, force: false });

      expect(outcome.status).toBe('auth_rejected');
      expect(existsSync(configPath)).toBe(false);
    });

    it('saves with a warning when the API returns a 5xx', async () => {
      vi.mocked(select).mockResolvedValue('generated');
      recordMock.mockRejectedValue(new MallardServerError('internal error'));

      const outcome = await runInitCommand({ verify: true, force: false });

      expect(outcome.status).toBe('success');
      expect(warnSpy).toHaveBeenCalled();
      expect(loadConfig()).not.toBeNull();
    });

    it('saves with a warning on a network failure', async () => {
      vi.mocked(select).mockResolvedValue('generated');
      recordMock.mockRejectedValue(new MallardNetworkError('ECONNREFUSED'));

      const outcome = await runInitCommand({ verify: true, force: false });

      expect(outcome.status).toBe('success');
      expect(warnSpy).toHaveBeenCalled();
      expect(loadConfig()).not.toBeNull();
    });

    it('does not call the API when verify is false', async () => {
      vi.mocked(select).mockResolvedValue('generated');

      const outcome = await runInitCommand({ verify: false, force: false });

      expect(outcome.status).toBe('success');
      expect(recordMock).not.toHaveBeenCalled();
    });

    it('uses the production API base URL', async () => {
      vi.mocked(select).mockResolvedValue('generated');

      await runInitCommand({ verify: true, force: false });

      expect(vi.mocked(Mallard)).toHaveBeenCalledWith(
        expect.objectContaining({ baseUrl: 'https://api.trymallard.com' }),
      );
    });

    it('uses the dedicated __mallard_cli_verify__ agent_id', async () => {
      vi.mocked(select).mockResolvedValue('generated');

      await runInitCommand({ verify: true, force: false });

      expect(recordMock).toHaveBeenCalledWith(
        expect.objectContaining({ agentId: '__mallard_cli_verify__' }),
      );
    });
  });

  describe('success message', () => {
    it('prints the full token so the user can copy it', async () => {
      vi.mocked(select).mockResolvedValue('generated');

      const outcome = await runInitCommand({ verify: false, force: false });
      if (outcome.status !== 'success') throw new Error('expected success');

      const stdout = logSpy.mock.calls.map((c) => c[0]).join('\n');
      expect(stdout).toContain(outcome.token);
      expect(stdout).toContain('MALLARD_TOKEN');
    });
  });

  describe('config file', () => {
    it('records the createdAt timestamp in ISO 8601 UTC', async () => {
      vi.mocked(select).mockResolvedValue('generated');

      const before = new Date();
      await runInitCommand({ verify: false, force: false });
      const after = new Date();

      const saved = loadConfig();
      expect(saved?.createdAt).toMatch(
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/,
      );
      const createdAt = new Date(saved!.createdAt);
      expect(createdAt.getTime()).toBeGreaterThanOrEqual(before.getTime() - 1);
      expect(createdAt.getTime()).toBeLessThanOrEqual(after.getTime() + 1);
    });

    it('writes a file readable by subsequent loadConfig calls', async () => {
      vi.mocked(select).mockResolvedValue('generated');

      await runInitCommand({ verify: false, force: false });

      const raw = readFileSync(configPath, 'utf8');
      const parsed = JSON.parse(raw);
      expect(parsed.version).toBe(1);
      expect(parsed.token).toMatch(/^mlrd_anon_/);
    });
  });
});
