/**
 * API token primitives — pure, dependency-free, server-side.
 *
 * Tokens are high-entropy random strings shown to the user exactly once at
 * creation. We never store the plaintext: only `HMAC-SHA256(pepper, token)` goes
 * to the database (`ApiToken.tokenHash`, a unique index). Lookups hash the
 * incoming bearer token and match the row — the plaintext is never compared in
 * application code, and the pepper means a database leak alone can't reverse a
 * token.
 *
 * Kept pure (pepper passed in, no env/IO) so the security surface is unit-testable.
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/** Human-recognizable prefix so a leaked token is greppable/identifiable. */
export const TOKEN_PREFIX = 'arrow_';

export type Scope = 'registry:read' | 'registry:write' | 'ingest:write';

export const ALL_SCOPES: readonly Scope[] = [
  'registry:read',
  'registry:write',
  'ingest:write',
] as const;

/** Sensible default scopes for a personal token created via `arrow login`. */
export const DEFAULT_SCOPES: readonly Scope[] = ['registry:read', 'ingest:write'] as const;

export function isScope(value: string): value is Scope {
  return (ALL_SCOPES as readonly string[]).includes(value);
}

/** Generate a new plaintext token. Returned once; only its hash is persisted. */
export function generateToken(): string {
  return TOKEN_PREFIX + randomBytes(32).toString('base64url');
}

/** Structural check before we bother hitting the database. */
export function looksLikeToken(value: string): boolean {
  return value.startsWith(TOKEN_PREFIX) && value.length >= TOKEN_PREFIX.length + 32;
}

/** HMAC-SHA256(pepper, token) → hex. Deterministic: the storage + lookup key. */
export function hashToken(plaintext: string, pepper: string): string {
  if (!pepper) throw new Error('hashToken: pepper is required');
  return createHmac('sha256', pepper).update(plaintext).digest('hex');
}

/** Timing-safe comparison of a plaintext token against a stored hash. */
export function verifyToken(plaintext: string, storedHash: string, pepper: string): boolean {
  const computed = hashToken(plaintext, pepper);
  const a = Buffer.from(computed, 'hex');
  const b = Buffer.from(storedHash, 'hex');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** Does this token's scope set grant the required scope? */
export function hasScope(scopes: readonly string[], required: Scope): boolean {
  return scopes.includes(required);
}

/** Parse a raw `Authorization` header value into the bearer token, or null. */
export function parseBearer(headerValue: string | null | undefined): string | null {
  if (!headerValue) return null;
  const match = /^Bearer\s+(.+)$/i.exec(headerValue.trim());
  return match?.[1]?.trim() ?? null;
}
