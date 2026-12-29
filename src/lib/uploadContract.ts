// The upload protocol, shared by the API routes, the admin Upload tab and (through the JSON
// fixtures in contract/upload/v1/) Framelog. Spec: docs/UPLOAD_PROTOCOL.md. A change here
// needs the fixtures updated in the same commit.
import { z } from 'zod';

export const PROTOCOL_VERSION = 1;
export const MAX_UPLOAD_BYTES = 250 * 1024 * 1024;
export const MAX_SLUG = 80;
export const MAX_CHECK_FILES = 100;
export const UPLOAD_URL_SECONDS = 300;

export const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export const CONTENT_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/heic': 'heic' } as const;
export type ContentType = keyof typeof CONTENT_TYPES;

const EXTENSION_TYPES: Record<string, ContentType> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  heic: 'image/heic',
  heif: 'image/heic',
  hif: 'image/heic',
};

/** By extension, since browsers often give HEIC files no type at all. */
export function contentTypeFor(fileName: string): ContentType | null {
  return EXTENSION_TYPES[fileName.slice(fileName.lastIndexOf('.') + 1).toLowerCase()] ?? null;
}

export function originalKey(friendlyName: string, contentType: ContentType): string {
  return `originals/${friendlyName}.${CONTENT_TYPES[contentType]}`;
}

export function slugify(fileName: string): string {
  return slugifyText(fileName.replace(/\.[^.]+$/, ''));
}

/** As slugify, for text with no extension to drop. Accented letters keep their base letter. */
export function slugifyText(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, MAX_SLUG)
    .replace(/-$/, '');
}

/** The raw file's hash that Framelog puts in a filename; re-exports ("-2") keep it. */
export function hash8(fileName: string): string | null {
  return /_([0-9a-f]{8})(-[0-9]+)?\.[^.]+$/i.exec(fileName)?.[1].toLowerCase() ?? null;
}

const version = z.literal(PROTOCOL_VERSION);
const slug = z.string().max(MAX_SLUG).regex(SLUG_RE);
// Replacing may name a photo uploaded before the slug rule was enforced.
const anyName = z.string().min(1).max(200).regex(/^[^/\\]+$/);
const originalName = z.string().min(1).max(255);
const ifExists = z.enum(['fail', 'replace']);
const ifSameShot = z.enum(['fail', 'allow']);

const slugUnlessReplacing = (v: { friendly_name: string; if_exists: 'fail' | 'replace' }) =>
  v.if_exists === 'replace' || (v.friendly_name.length <= MAX_SLUG && SLUG_RE.test(v.friendly_name));
const slugIssue = { message: 'friendly_name must be a lowercase slug', path: ['friendly_name'] };

export const checkRequest = z.strictObject({
  protocol_version: version,
  files: z
    .array(z.strictObject({ friendly_name: slug, original_name: originalName }))
    .min(1)
    .max(MAX_CHECK_FILES),
});

export const prepareRequest = z
  .strictObject({
    protocol_version: version,
    friendly_name: anyName,
    original_name: originalName,
    content_type: z.enum(['image/jpeg', 'image/png', 'image/heic']),
    size: z.number().int().min(1).max(MAX_UPLOAD_BYTES),
    if_exists: ifExists,
    if_same_shot: ifSameShot,
  })
  .refine(slugUnlessReplacing, slugIssue);

export const processRequest = z
  .strictObject({
    protocol_version: version,
    key: z.string(),
    friendly_name: anyName,
    original_name: originalName,
    caption: z.string().max(5000),
    alt_text: z.string().max(2000).nullable(),
    lat: z.number().min(-90).max(90).nullable(),
    lon: z.number().min(-180).max(180).nullable(),
    gps_cleared: z.boolean(),
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
      .refine((s) => !Number.isNaN(new Date(s).getTime()), 'date must be a real date')
      .nullable(),
    if_exists: ifExists,
    if_same_shot: ifSameShot,
    publish: z.boolean(),
  })
  .refine(slugUnlessReplacing, slugIssue)
  .refine((v) => (v.lat === null) === (v.lon === null), { message: 'lat and lon must both be given', path: ['lat'] })
  .refine(
    (v) => Object.values(CONTENT_TYPES).some((ext) => v.key === `originals/${v.friendly_name}.${ext}`),
    { message: 'key does not match friendly_name', path: ['key'] },
  );

const status = z.string();

export const checkMatch = z.strictObject({
  friendly_name: z.string(),
  status,
  caption: z.string().nullable(),
  thumb_url: z.string(),
});

export const checkResult = z.strictObject({
  friendly_name: z.string(),
  result: z.enum(['new', 'same_shot', 'name_taken']),
  suggested_name: z.string(),
  matches: z.array(checkMatch),
});

export const checkResponse = z.strictObject({ ok: z.literal(true), files: z.array(checkResult) });

export const prepareResponse = z.strictObject({
  upload_url: z.string(),
  key: z.string(),
  expires_in: z.number().int(),
});

export const processResponse = z.strictObject({
  ok: z.literal(true),
  friendly_name: z.string(),
  status,
  lat: z.number().nullable(),
  lon: z.number().nullable(),
});

export const ERROR_STATUS = {
  bad_request: 400,
  unsupported_version: 400,
  unauthorized: 401,
  exists: 409,
  same_shot: 409,
  too_large: 413,
  unsupported_type: 415,
  upload_missing: 409,
  processing_failed: 500,
} as const;
export type ErrorCode = keyof typeof ERROR_STATUS;

export const errorResponse = z.strictObject({
  ok: z.literal(false),
  error: z.enum(Object.keys(ERROR_STATUS) as [ErrorCode, ...ErrorCode[]]),
  message: z.string(),
});

export type CheckRequest = z.infer<typeof checkRequest>;
export type CheckResponse = z.infer<typeof checkResponse>;
export type CheckResult = z.infer<typeof checkResult>;
export type CheckMatch = z.infer<typeof checkMatch>;
export type PrepareRequest = z.infer<typeof prepareRequest>;
export type PrepareResponse = z.infer<typeof prepareResponse>;
export type ProcessRequest = z.infer<typeof processRequest>;
export type ProcessResponse = z.infer<typeof processResponse>;
export type ErrorResponse = z.infer<typeof errorResponse>;

type ParseResult<T> = { ok: true; data: T } | { ok: false; error: ErrorCode; message: string };

/** Validate a request body, naming the protocol error a failure maps to. */
export function parseRequest<T>(schema: z.ZodType<T>, body: unknown): ParseResult<T> {
  const result = schema.safeParse(body);
  if (result.success) return { ok: true, data: result.data };
  const fields = (body ?? {}) as Record<string, unknown>;
  const issue = result.error.issues[0];
  const message = `${issue.path.join('.') || 'body'}: ${issue.message}`;
  let error: ErrorCode = 'bad_request';
  if (typeof fields.protocol_version === 'number' && fields.protocol_version !== PROTOCOL_VERSION) {
    error = 'unsupported_version';
  } else if (issue.path[0] === 'content_type') {
    error = 'unsupported_type';
  } else if (issue.path[0] === 'size' && issue.code === 'too_big') {
    error = 'too_large';
  }
  return { ok: false, error, message };
}
