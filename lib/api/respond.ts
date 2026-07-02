import { NextResponse } from 'next/server';
import { ArrowValidationError } from '@/lib/arrow/engine';
import { RegistryError } from '@/lib/registry';

/** Uniform error envelope: `{ error: { code, message, detail? } }`. */
export function apiError(
  status: number,
  code: string,
  message: string,
  detail?: string,
  headers?: Record<string, string>,
): NextResponse {
  return NextResponse.json(
    { error: { code, message, ...(detail ? { detail } : {}) } },
    {
      status,
      headers,
    },
  );
}

export function apiJson<T>(body: T, status = 200, headers?: Record<string, string>): NextResponse {
  return NextResponse.json(body, { status, headers });
}

/**
 * Map a thrown domain error to a response. Keeps route handlers small and makes
 * the validation/authorization failure modes consistent across endpoints.
 */
export function errorToResponse(err: unknown): NextResponse {
  if (err instanceof RegistryError) {
    return apiError(err.status, err.code, err.message, err.detail);
  }
  if (err instanceof ArrowValidationError) {
    return apiError(422, 'invalid_arrow_source', err.message, err.detail);
  }
  // Don't leak internals.
  console.error('[arrow-cloud] unhandled API error:', err);
  return apiError(500, 'internal_error', 'Something went wrong.');
}
