import { parseArgs } from 'node:util';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInitCommand, type InitOutcome } from './commands/init.js';
import { ExitCode } from './lib/exit-codes.js';

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  if (argv.includes('--version')) {
    process.stdout.write(`${getVersion()}\n`);
    return ExitCode.Success;
  }

  if (argv.length === 0) {
    printHelp(process.stderr);
    return ExitCode.UserError;
  }

  if (argv[0] === '--help' || argv[0] === '-h') {
    printHelp(process.stdout);
    return ExitCode.Success;
  }

  const subcommand = argv[0]!;
  const rest = argv.slice(1);

  switch (subcommand) {
    case 'init':
      return handleInit(rest);
    default:
      printError(`unknown command: ${subcommand}`);
      printError('run `mallard --help` for a list of commands.');
      return ExitCode.UserError;
  }
}

async function handleInit(args: string[]): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args,
      options: {
        'no-verify': { type: 'boolean', default: false },
        force: { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
      },
      allowPositionals: false,
      strict: true,
    });
  } catch (err) {
    printError((err as Error).message);
    printError('run `mallard init --help` for usage.');
    return ExitCode.UserError;
  }

  const { values } = parsed;

  if (values.help) {
    printInitHelp(process.stdout);
    return ExitCode.Success;
  }

  if (!process.stdin.isTTY) {
    printError(
      'mallard init requires an interactive terminal. ' +
        'Run in a TTY environment, or see https://trymallard.com/docs for non-interactive alternatives.',
    );
    return ExitCode.UserError;
  }

  const outcome = await runInitCommand({
    verify: values['no-verify'] !== true,
    force: values.force === true,
  });

  return outcomeToExitCode(outcome);
}

function outcomeToExitCode(outcome: InitOutcome): number {
  switch (outcome.status) {
    case 'success':
    case 'already_configured':
      return ExitCode.Success;
    case 'user_input_error':
      return ExitCode.UserError;
    case 'config_error':
      return ExitCode.ConfigError;
    case 'auth_rejected':
      return ExitCode.NetworkError;
  }
}

function printHelp(stream: NodeJS.WriteStream): void {
  stream.write(
    `mallard — the Mallard CLI

Usage:
  mallard <command> [options]

Commands:
  init        Set up a Mallard token for this machine

Options:
  --help      Print this message
  --version   Print the CLI version
  --no-verify Skip token verification against the production API (for offline use)
  --force     Overwrite an existing config (for init)

Learn more: https://trymallard.com
`,
  );
}

function printInitHelp(stream: NodeJS.WriteStream): void {
  stream.write(
    `mallard init — set up a Mallard token on this machine

Usage:
  mallard init [options]

Options:
  --no-verify  Skip token verification against the production API
  --force      Overwrite an existing config without prompting
  --help       Print this message
`,
  );
}

function printError(message: string): void {
  const prefix = process.stderr.isTTY ? '\x1b[31merror:\x1b[0m' : 'error:';
  process.stderr.write(`${prefix} ${message}\n`);
}

function getVersion(): string {
  // dist/cli.js → ../package.json is the shipped layout after tsup bundles.
  const here = dirname(fileURLToPath(import.meta.url));
  const pkgPath = join(here, '..', 'package.json');
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as { version: string };
  return pkg.version;
}

// Skip auto-run under vitest so `main()` can be tested directly without
// process exiting on import.
if (process.env.VITEST !== 'true') {
  main()
    .then((code) => process.exit(code))
    .catch((err) => {
      const name = err && typeof err === 'object' && 'name' in err ? err.name : '';
      if (name === 'ExitPromptError') {
        // User hit Ctrl+C during an inquirer prompt.
        process.exit(ExitCode.UserError);
      }
      printError(`unexpected failure: ${err instanceof Error ? err.message : String(err)}`);
      if (process.env.DEBUG) {
        // eslint-disable-next-line no-console
        console.error(err);
      }
      process.exit(ExitCode.GeneralError);
    });
}
