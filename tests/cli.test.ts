import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/commands/init.js', () => ({
  runInitCommand: vi.fn(),
}));

import { main } from '../src/cli.js';
import { runInitCommand } from '../src/commands/init.js';
import { ExitCode } from '../src/lib/exit-codes.js';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const pkg = JSON.parse(
  readFileSync(join(__dirname, '..', 'package.json'), 'utf8'),
) as { version: string };

describe('cli entry point', () => {
  let stdoutSpy: ReturnType<typeof vi.spyOn>;
  let stderrSpy: ReturnType<typeof vi.spyOn>;
  let originalStdinIsTTY: boolean | undefined;

  beforeEach(() => {
    stdoutSpy = vi
      .spyOn(process.stdout, 'write')
      .mockImplementation(() => true);
    stderrSpy = vi
      .spyOn(process.stderr, 'write')
      .mockImplementation(() => true);

    originalStdinIsTTY = process.stdin.isTTY;
    process.stdin.isTTY = true;
    vi.mocked(runInitCommand).mockReset();
  });

  afterEach(() => {
    stdoutSpy.mockRestore();
    stderrSpy.mockRestore();
    process.stdin.isTTY = originalStdinIsTTY;
  });

  function stdoutText(): string {
    return stdoutSpy.mock.calls.map((c) => String(c[0])).join('');
  }
  function stderrText(): string {
    return stderrSpy.mock.calls.map((c) => String(c[0])).join('');
  }

  describe('no arguments', () => {
    it('prints help to stderr and exits with UserError', async () => {
      const code = await main([]);
      expect(code).toBe(ExitCode.UserError);
      expect(stderrText()).toContain('mallard — the Mallard CLI');
      expect(stderrText()).toContain('init');
    });
  });

  describe('--help', () => {
    it('prints help to stdout and exits with Success', async () => {
      const code = await main(['--help']);
      expect(code).toBe(ExitCode.Success);
      expect(stdoutText()).toContain('mallard — the Mallard CLI');
    });

    it('accepts the -h short form', async () => {
      const code = await main(['-h']);
      expect(code).toBe(ExitCode.Success);
      expect(stdoutText()).toContain('mallard — the Mallard CLI');
    });
  });

  describe('--version', () => {
    it('prints the version from package.json and exits with Success', async () => {
      const code = await main(['--version']);
      expect(code).toBe(ExitCode.Success);
      expect(stdoutText().trim()).toBe(pkg.version);
    });
  });

  describe('unknown subcommand', () => {
    it('prints an error to stderr and exits with UserError', async () => {
      const code = await main(['frobnicate']);
      expect(code).toBe(ExitCode.UserError);
      expect(stderrText()).toContain('unknown command: frobnicate');
      expect(stderrText()).toContain('mallard --help');
    });
  });

  describe('init subcommand', () => {
    it('runs runInitCommand with verify=true by default', async () => {
      vi.mocked(runInitCommand).mockResolvedValue({
        status: 'success',
        configPath: '/tmp/config.json',
        token: 'mlrd_anon_' + 'a'.repeat(48),
      });

      const code = await main(['init']);

      expect(code).toBe(ExitCode.Success);
      expect(vi.mocked(runInitCommand)).toHaveBeenCalledWith({
        verify: true,
        force: false,
      });
    });

    it('passes verify=false when --no-verify is set', async () => {
      vi.mocked(runInitCommand).mockResolvedValue({
        status: 'success',
        configPath: '/tmp/config.json',
        token: 'mlrd_anon_' + 'a'.repeat(48),
      });

      await main(['init', '--no-verify']);

      expect(vi.mocked(runInitCommand)).toHaveBeenCalledWith({
        verify: false,
        force: false,
      });
    });

    it('passes force=true when --force is set', async () => {
      vi.mocked(runInitCommand).mockResolvedValue({
        status: 'success',
        configPath: '/tmp/config.json',
        token: 'mlrd_anon_' + 'a'.repeat(48),
      });

      await main(['init', '--force']);

      expect(vi.mocked(runInitCommand)).toHaveBeenCalledWith({
        verify: true,
        force: true,
      });
    });

    it('accepts both flags together', async () => {
      vi.mocked(runInitCommand).mockResolvedValue({
        status: 'success',
        configPath: '/tmp/config.json',
        token: 'mlrd_anon_' + 'a'.repeat(48),
      });

      await main(['init', '--no-verify', '--force']);

      expect(vi.mocked(runInitCommand)).toHaveBeenCalledWith({
        verify: false,
        force: true,
      });
    });

    it('prints init help when --help is passed', async () => {
      const code = await main(['init', '--help']);
      expect(code).toBe(ExitCode.Success);
      expect(stdoutText()).toContain('mallard init');
      expect(vi.mocked(runInitCommand)).not.toHaveBeenCalled();
    });

    it('exits with UserError on unknown init flags', async () => {
      const code = await main(['init', '--nonexistent-flag']);
      expect(code).toBe(ExitCode.UserError);
      expect(stderrText()).toContain('error:');
      expect(vi.mocked(runInitCommand)).not.toHaveBeenCalled();
    });

    it('exits with UserError when stdin is not a TTY', async () => {
      process.stdin.isTTY = false;

      const code = await main(['init']);

      expect(code).toBe(ExitCode.UserError);
      expect(stderrText()).toContain('requires an interactive terminal');
      expect(vi.mocked(runInitCommand)).not.toHaveBeenCalled();
    });

    it('maps already_configured to Success', async () => {
      vi.mocked(runInitCommand).mockResolvedValue({
        status: 'already_configured',
        configPath: '/tmp/config.json',
      });
      expect(await main(['init'])).toBe(ExitCode.Success);
    });

    it('maps user_input_error to UserError', async () => {
      vi.mocked(runInitCommand).mockResolvedValue({
        status: 'user_input_error',
        reason: 'too many attempts',
      });
      expect(await main(['init'])).toBe(ExitCode.UserError);
    });

    it('maps config_error to ConfigError', async () => {
      vi.mocked(runInitCommand).mockResolvedValue({
        status: 'config_error',
        reason: 'disk full',
      });
      expect(await main(['init'])).toBe(ExitCode.ConfigError);
    });

    it('maps auth_rejected to NetworkError', async () => {
      vi.mocked(runInitCommand).mockResolvedValue({
        status: 'auth_rejected',
      });
      expect(await main(['init'])).toBe(ExitCode.NetworkError);
    });
  });
});
