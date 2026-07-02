import { describe, expect, it } from 'vitest';
import {
  ArrowValidationError,
  canonicalizeTokens,
  computeContentHash,
  validateArrowSource,
} from '@/lib/arrow/engine';

const VALID = `arrow "Web" v1
color:
  action -> {color.blue.60} : "primary actions"
space: 0 4 8 16
rule no-raw-color: "no hex literals in UI"
`;

const TOKENS = { 'color.blue.60': '#2b6cff' };

describe('validateArrowSource', () => {
  it('accepts a well-formed system and extracts name + version from the header', () => {
    const result = validateArrowSource(VALID, TOKENS);
    expect(result.name).toBe('Web');
    expect(result.version).toBe('1');
    expect(result.contentHash).toMatch(/^sha256-[0-9a-f]{64}$/);
    expect(result.compiledContext).toContain('Design system: Web');
    expect(result.canonicalTokens['color.blue.60']).toBe('#2b6cff');
  });

  it('rejects a missing header', () => {
    expect(() => validateArrowSource('color:\n  action -> x : "y"', {})).toThrow(
      ArrowValidationError,
    );
  });

  it('rejects an empty source', () => {
    expect(() => validateArrowSource('', {})).toThrow(ArrowValidationError);
    expect(() => validateArrowSource(123, {})).toThrow(ArrowValidationError);
  });

  it('rejects a header with no actual content', () => {
    expect(() => validateArrowSource('arrow "Empty" v1\n', {})).toThrow(
      /no design tokens, rules, or components/,
    );
  });

  it('enforces a source size cap', () => {
    const huge = `arrow "Big" v1\nspace: 0 4 8\n` + 'x'.repeat(300 * 1024);
    expect(() => validateArrowSource(huge, {})).toThrow(/too large/);
  });
});

describe('canonicalizeTokens', () => {
  it('passes through already-flat tokens, sorting keys', () => {
    const out = canonicalizeTokens({ b: '2', a: '1' });
    expect(Object.keys(out)).toEqual(['a', 'b']);
  });

  it('flattens nested DTCG tokens', () => {
    const out = canonicalizeTokens({
      color: { blue: { 60: { $value: '#2b6cff' } } },
    });
    expect(out['color.blue.60']).toBe('#2b6cff');
  });

  it('coerces numeric leaves to strings', () => {
    expect(canonicalizeTokens({ 'space.1': 4 })['space.1']).toBe('4');
  });

  it('rejects non-objects', () => {
    expect(() => canonicalizeTokens('nope')).toThrow(ArrowValidationError);
  });
});

describe('computeContentHash', () => {
  it('is stable regardless of token key order (canonicalization)', () => {
    const a = validateArrowSource(VALID, { 'color.blue.60': '#2b6cff', 'z.last': '1' });
    const b = validateArrowSource(VALID, { 'z.last': '1', 'color.blue.60': '#2b6cff' });
    expect(a.contentHash).toBe(b.contentHash);
  });

  it('differs when the source differs', () => {
    const a = computeContentHash('arrow "A" v1', {});
    const b = computeContentHash('arrow "B" v1', {});
    expect(a).not.toBe(b);
  });

  it('differs when tokens differ', () => {
    const a = computeContentHash(VALID, canonicalizeTokens({ x: '1' }));
    const b = computeContentHash(VALID, canonicalizeTokens({ x: '2' }));
    expect(a).not.toBe(b);
  });
});
