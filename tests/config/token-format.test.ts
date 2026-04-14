import { describe, expect, it } from 'vitest';
import {
  generateAnonymousToken,
  isValidAnonToken,
  isValidLiveToken,
  isValidTestToken,
  isValidToken,
} from '../../src/config/token-format.js';

const HEX_48 = 'a'.repeat(48);
const HEX_ALT = '0123456789abcdef0123456789abcdef0123456789abcdef';

describe('token-format', () => {
  describe('isValidLiveToken', () => {
    it('accepts a well-formed live token', () => {
      expect(isValidLiveToken(`mlrd_live_${HEX_48}`)).toBe(true);
      expect(isValidLiveToken(`mlrd_live_${HEX_ALT}`)).toBe(true);
    });

    it('rejects the wrong prefix', () => {
      expect(isValidLiveToken(`mlrd_test_${HEX_48}`)).toBe(false);
      expect(isValidLiveToken(`mlrd_anon_${HEX_48}`)).toBe(false);
      expect(isValidLiveToken(`live_${HEX_48}`)).toBe(false);
      expect(isValidLiveToken(HEX_48)).toBe(false);
    });

    it('rejects the wrong suffix length', () => {
      expect(isValidLiveToken(`mlrd_live_${'a'.repeat(47)}`)).toBe(false);
      expect(isValidLiveToken(`mlrd_live_${'a'.repeat(49)}`)).toBe(false);
      expect(isValidLiveToken('mlrd_live_')).toBe(false);
    });

    it('rejects non-hex characters in the suffix', () => {
      expect(isValidLiveToken(`mlrd_live_${'g'.repeat(48)}`)).toBe(false);
      expect(isValidLiveToken(`mlrd_live_${'A'.repeat(48)}`)).toBe(false);
      expect(isValidLiveToken(`mlrd_live_${'!'.repeat(48)}`)).toBe(false);
      // Mixed case with one non-hex character
      expect(isValidLiveToken(`mlrd_live_${'a'.repeat(47)}Z`)).toBe(false);
    });

    it('rejects an empty string', () => {
      expect(isValidLiveToken('')).toBe(false);
    });
  });

  describe('isValidTestToken', () => {
    it('accepts a well-formed test token', () => {
      expect(isValidTestToken(`mlrd_test_${HEX_48}`)).toBe(true);
    });

    it('rejects live and anon prefixes', () => {
      expect(isValidTestToken(`mlrd_live_${HEX_48}`)).toBe(false);
      expect(isValidTestToken(`mlrd_anon_${HEX_48}`)).toBe(false);
    });

    it('rejects the wrong suffix length', () => {
      expect(isValidTestToken(`mlrd_test_${'a'.repeat(32)}`)).toBe(false);
    });
  });

  describe('isValidAnonToken', () => {
    it('accepts a well-formed anonymous token', () => {
      expect(isValidAnonToken(`mlrd_anon_${HEX_48}`)).toBe(true);
    });

    it('accepts a token produced by generateAnonymousToken', () => {
      const token = generateAnonymousToken();
      expect(isValidAnonToken(token)).toBe(true);
    });

    it('rejects live and test prefixes', () => {
      expect(isValidAnonToken(`mlrd_live_${HEX_48}`)).toBe(false);
      expect(isValidAnonToken(`mlrd_test_${HEX_48}`)).toBe(false);
    });

    it('rejects base64-style characters in the suffix', () => {
      expect(isValidAnonToken(`mlrd_anon_${'+'.repeat(48)}`)).toBe(false);
      expect(isValidAnonToken(`mlrd_anon_${'/'.repeat(48)}`)).toBe(false);
    });
  });

  describe('isValidToken', () => {
    it('returns true for any of the three valid prefixes', () => {
      expect(isValidToken(`mlrd_live_${HEX_48}`)).toBe(true);
      expect(isValidToken(`mlrd_test_${HEX_48}`)).toBe(true);
      expect(isValidToken(`mlrd_anon_${HEX_48}`)).toBe(true);
    });

    it('returns false for an unknown prefix', () => {
      expect(isValidToken(`mlrd_sandbox_${HEX_48}`)).toBe(false);
      expect(isValidToken(`bearer_${HEX_48}`)).toBe(false);
    });

    it('returns false for an empty or whitespace-only string', () => {
      expect(isValidToken('')).toBe(false);
      expect(isValidToken('   ')).toBe(false);
    });
  });

  describe('generateAnonymousToken', () => {
    it('returns a token with the anon prefix', () => {
      const token = generateAnonymousToken();
      expect(token.startsWith('mlrd_anon_')).toBe(true);
    });

    it('returns a token with a 48-hex-character suffix', () => {
      const token = generateAnonymousToken();
      const suffix = token.slice('mlrd_anon_'.length);
      expect(suffix).toHaveLength(48);
      expect(suffix).toMatch(/^[0-9a-f]{48}$/);
    });

    it('returns a different value on each call', () => {
      const values = new Set<string>();
      for (let i = 0; i < 16; i++) {
        values.add(generateAnonymousToken());
      }
      expect(values.size).toBe(16);
    });
  });
});
