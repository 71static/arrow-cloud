import { z } from 'zod';

/**
 * API input schemas. zod strips unknown keys by default, which is part of the
 * privacy contract on `/api/ingest`: a stray `source` field in the body can't
 * sneak through — only the declared analytics fields are parsed.
 */

export const publishSchema = z.object({
  arrowSource: z.string().min(1, 'arrowSource is required'),
  tokens: z
    .record(z.union([z.string(), z.number()]))
    .optional()
    .default({}),
  visibility: z.enum(['public', 'private']).optional(),
});
export type PublishInput = z.infer<typeof publishSchema>;

const shortText = z.string().max(200);

export const ingestSchema = z
  .object({
    systemSlug: shortText.nullish(),
    systemVersion: shortText.nullish(),
    repo: shortText.nullish(),
    branch: shortText.nullish(),
    commitSha: shortText.nullish(),
    agent: shortText.nullish(),
    filesScanned: z.coerce.number().int().nonnegative().optional(),
    errorCount: z.coerce.number().int().nonnegative().optional(),
    advisoryCount: z.coerce.number().int().nonnegative().optional(),
    baselinedCount: z.coerce.number().int().nonnegative().optional(),
    rules: z.record(z.coerce.number()).optional(),
  })
  .strip();
export type IngestInput = z.infer<typeof ingestSchema>;

export const createOrgSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2, 'Handle must be at least 2 characters')
    .max(40)
    .regex(/^[a-z0-9][a-z0-9-]*[a-z0-9]$/, 'Use lowercase letters, numbers, and hyphens'),
});

export const createTokenSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(80),
  scopes: z
    .array(z.enum(['registry:read', 'registry:write', 'ingest:write']))
    .min(1, 'Select at least one scope'),
});

export const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(200),
  role: z.enum(['owner', 'admin', 'maintainer', 'member']),
});
