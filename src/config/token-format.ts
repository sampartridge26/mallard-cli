// Token format validation and anonymous-token generation.
//
// These helpers intentionally duplicate logic that also lives in the API
// (see api/src/auth/keys.ts) and in the x402 demo. DRY does not pay here:
// the CLI must have zero coupling to the API's internal modules, and the
// cost of a three-way sync on a fifty-line format contract is small.
// Eventually this ought to live in a shared @trymallard/core package; until
// the monorepo has reason for one, each copy stays independent.

import { randomBytes } from 'node:crypto';

const LIVE_PREFIX = 'mlrd_live_';
const TEST_PREFIX = 'mlrd_test_';
const ANON_PREFIX = 'mlrd_anon_';

const SUFFIX_LENGTH = 48;
const HEX_SUFFIX = /^[0-9a-f]+$/;

export function isValidLiveToken(token: string): boolean {
  return hasSuffixMatching(token, LIVE_PREFIX);
}

export function isValidTestToken(token: string): boolean {
  return hasSuffixMatching(token, TEST_PREFIX);
}

export function isValidAnonToken(token: string): boolean {
  return hasSuffixMatching(token, ANON_PREFIX);
}

export function isValidToken(token: string): boolean {
  return (
    isValidLiveToken(token) ||
    isValidTestToken(token) ||
    isValidAnonToken(token)
  );
}

export function generateAnonymousToken(): string {
  // 24 random bytes → 48 hex characters, which is the exact suffix length
  // validated by isValidAnonToken.
  return `${ANON_PREFIX}${randomBytes(SUFFIX_LENGTH / 2).toString('hex')}`;
}

function hasSuffixMatching(token: string, prefix: string): boolean {
  if (!token.startsWith(prefix)) return false;
  const suffix = token.slice(prefix.length);
  return suffix.length === SUFFIX_LENGTH && HEX_SUFFIX.test(suffix);
}
