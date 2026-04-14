import { password, select } from '@inquirer/prompts';
import { Mallard, MallardAuthError } from '@trymallard/sdk';
import {
  getConfigPath,
  loadConfig,
  saveConfig,
  TokenStoreError,
  type TokenConfig,
} from '../config/token-store.js';
import { generateAnonymousToken, isValidToken } from '../config/token-format.js';

export interface InitOptions {
  verify: boolean;
  force: boolean;
}

export type InitOutcome =
  | { status: 'success'; configPath: string; token: string }
  | { status: 'already_configured'; configPath: string }
  | { status: 'user_input_error'; reason: string }
  | { status: 'config_error'; reason: string }
  | { status: 'auth_rejected' };

const MAX_TOKEN_ATTEMPTS = 3;
const DEFAULT_API_BASE_URL = 'https://api.trymallard.com';
const VERIFY_AGENT_ID = '__mallard_cli_verify__';
const VERIFY_TIMEOUT_MS = 10_000;

export async function runInitCommand(options: InitOptions): Promise<InitOutcome> {
  const configPath = getConfigPath();

  if (!options.force) {
    const existing = safeLoadConfig();
    if (existing !== null) {
      console.log(`A Mallard token is already configured at ${configPath}.`);
      console.log('To rotate, run `mallard init --force` or delete the config file manually.');
      return { status: 'already_configured', configPath };
    }
  }

  const choice = await select<'provided' | 'generated'>({
    message: 'Do you already have a Mallard token?',
    choices: [
      { name: 'Yes, I have a token', value: 'provided' },
      { name: 'No, generate a new anonymous token for me', value: 'generated' },
    ],
    default: 'generated',
  });

  let token: string;
  let source: 'generated' | 'provided';

  if (choice === 'provided') {
    const provided = await promptForUserToken();
    if (provided === null) {
      return {
        status: 'user_input_error',
        reason: `Token format not recognised after ${MAX_TOKEN_ATTEMPTS} attempts.`,
      };
    }
    token = provided;
    source = 'provided';
  } else {
    token = generateAnonymousToken();
    source = 'generated';
    console.log('');
    console.log('Generated a new anonymous token. This token is your identity — keep it safe.');
  }

  if (options.verify) {
    const outcome = await verifyToken(token);
    if (outcome.kind === 'rejected') {
      console.error(
        'error: the Mallard API rejected this token (401). Not saving.',
      );
      return { status: 'auth_rejected' };
    }
    if (outcome.kind === 'warning') {
      console.warn(
        `warning: could not verify the token against the Mallard API (${outcome.reason}). ` +
          'Saving anyway — re-run `mallard init --force` if the token turns out to be invalid.',
      );
    } else {
      console.log('✓ Token verified against the Mallard API.');
    }
  }

  const config: TokenConfig = {
    version: 1,
    token,
    createdAt: new Date().toISOString(),
    source,
  };

  try {
    saveConfig(config);
  } catch (err) {
    const reason =
      err instanceof TokenStoreError
        ? err.message
        : `unexpected failure while saving config: ${(err as Error).message}`;
    console.error(`error: ${reason}`);
    return { status: 'config_error', reason };
  }

  printSuccess(token, configPath);
  return { status: 'success', configPath, token };
}

async function promptForUserToken(): Promise<string | null> {
  for (let attempt = 1; attempt <= MAX_TOKEN_ATTEMPTS; attempt++) {
    const raw = await password({
      message: 'Paste your Mallard token:',
      mask: '*',
    });
    const trimmed = raw.trim();
    if (isValidToken(trimmed)) return trimmed;

    const remaining = MAX_TOKEN_ATTEMPTS - attempt;
    if (remaining > 0) {
      console.error(
        `Token format not recognised. Expected mlrd_live_, mlrd_test_, or mlrd_anon_ ` +
          `followed by 48 hex characters. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
      );
    }
  }
  return null;
}

type VerifyResult =
  | { kind: 'ok' }
  | { kind: 'rejected' }
  | { kind: 'warning'; reason: string };

async function verifyToken(token: string): Promise<VerifyResult> {
  const client = new Mallard({
    token,
    baseUrl: DEFAULT_API_BASE_URL,
    recordTimeout: VERIFY_TIMEOUT_MS,
  });

  try {
    await client.record({
      agentId: VERIFY_AGENT_ID,
      eventType: 'check_observation',
      intentSummary: 'mallard cli init verification',
      intentContext: { source: 'mallard cli init' },
      throwOnError: true,
    });
    return { kind: 'ok' };
  } catch (err) {
    if (err instanceof MallardAuthError) return { kind: 'rejected' };
    const reason = err instanceof Error ? err.message : 'unknown error';
    return { kind: 'warning', reason };
  }
}

function safeLoadConfig(): TokenConfig | null {
  try {
    return loadConfig();
  } catch {
    // Malformed or unreadable configs are treated as "no config" here so the
    // existing-config short-circuit only triggers on a genuinely-valid file.
    // The user can run `mallard init --force` to overwrite a broken one.
    return null;
  }
}

function printSuccess(token: string, path: string): void {
  console.log('');
  console.log(`✓ Mallard token saved to ${path}`);
  console.log(`Your token: ${token}`);
  console.log('');
  console.log('The SDK will pick this up automatically on the next import.');
  console.log('To override on a per-project basis, set MALLARD_TOKEN in your environment:');
  console.log('');
  console.log(`  export MALLARD_TOKEN=${token}`);
  console.log('');
  console.log('Or add it to a .env file loaded by dotenv before importing the SDK.');
  console.log('');
  console.log('Next steps:');
  console.log('  - Try the demo: https://github.com/sampartridge26/mallard-sdk#quickstart');
  console.log('  - Docs: https://trymallard.com/docs');
}
