import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SCOPES,
  generateToken,
  hashToken,
  hasScope,
  isScope,
  looksLikeToken,
  parseBearer,
  TOKEN_PREFIX,
  verifyToken,
} from '@/lib/auth/tokens';

const PEPPER = 'test-pepper-0123456789abcdef';

describe('token generation', () => {
  it('produces a prefixed, high-entropy, recognizable token', () => {
    const token = generateToken();
    expect(token.startsWith(TOKEN_PREFIX)).toBe(true);
    expect(looksLikeToken(token)).toBe(true);
    expect(token.length).toBeGreaterThan(40);
  });

  it('produces a unique token each call', () => {
    expect(generateToken()).not.toBe(generateToken());
  });

  it('rejects non-tokens', () => {
    expect(looksLikeToken('hello')).toBe(false);
    expect(looksLikeToken(`${TOKEN_PREFIX}short`)).toBe(false);
  });
});

describe('hashing', () => {
  it('is deterministic for the same token + pepper', () => {
    const token = generateToken();
    expect(hashToken(token, PEPPER)).toBe(hashToken(token, PEPPER));
  });

  it('changes with the pepper (a DB leak alone cannot reverse it)', () => {
    const token = generateToken();
    expect(hashToken(token, PEPPER)).not.toBe(hashToken(token, 'different-pepper'));
  });

  it('requires a pepper', () => {
    expect(() => hashToken('x', '')).toThrow();
  });

  it('verifies the correct token and rejects tampered ones', () => {
    const token = generateToken();
    const stored = hashToken(token, PEPPER);
    expect(verifyToken(token, stored, PEPPER)).toBe(true);
    expect(verifyToken(`${token}x`, stored, PEPPER)).toBe(false);
    expect(verifyToken(token, stored, 'wrong-pepper')).toBe(false);
  });
});

describe('scopes', () => {
  it('checks membership', () => {
    expect(hasScope(['registry:read', 'ingest:write'], 'registry:read')).toBe(true);
    expect(hasScope(['registry:read'], 'registry:write')).toBe(false);
  });

  it('validates scope strings', () => {
    expect(isScope('registry:write')).toBe(true);
    expect(isScope('registry:delete')).toBe(false);
  });

  it('default scopes are read-only-ish (no registry:write)', () => {
    expect(hasScope(DEFAULT_SCOPES, 'registry:write')).toBe(false);
    expect(hasScope(DEFAULT_SCOPES, 'registry:read')).toBe(true);
  });
});

describe('parseBearer', () => {
  it('extracts the token from an Authorization header', () => {
    expect(parseBearer('Bearer arrow_abc')).toBe('arrow_abc');
    expect(parseBearer('bearer arrow_abc')).toBe('arrow_abc');
  });

  it('returns null for missing or malformed headers', () => {
    expect(parseBearer(null)).toBeNull();
    expect(parseBearer('Basic xyz')).toBeNull();
  });
});
