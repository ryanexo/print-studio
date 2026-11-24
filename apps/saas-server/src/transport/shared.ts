import type { IncomingMessage, ServerResponse } from 'node:http'

import type { StoredDocument } from '../domain/types.ts'

import { INITIAL_PARSER_VERSION } from '../domain/parser-versions.ts'

const BODY_LIMIT = 10 * 1024 * 1024

export class HttpError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export function sendJson(
  response: ServerResponse,
  status: number,
  value: unknown,
) {
  response.writeHead(status, {
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
  })
  response.end(JSON.stringify(value))
}

export async function readJson(
  request: IncomingMessage,
): Promise<Record<string, unknown>> {
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > BODY_LIMIT) {
      throw new HttpError(413, 'Request is too large')
    }
    chunks.push(chunk)
  }
  try {
    const value: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {}
  } catch {
    throw new HttpError(400, 'Invalid JSON')
  }
}

export function documentValue(value: unknown): StoredDocument {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    !('name' in value) ||
    typeof value.name !== 'string' ||
    !('pages' in value) ||
    !Array.isArray(value.pages) ||
    value.pages.length === 0
  ) {
    throw new HttpError(400, 'Invalid document')
  }
  const version =
    ('parserVersion' in value ? value.parserVersion : undefined) ??
    INITIAL_PARSER_VERSION
  if (version !== INITIAL_PARSER_VERSION) {
    throw new HttpError(400, `Unsupported parser version: ${version}`)
  }
  return {
    ...value,
    name: value.name,
    pages: value.pages,
    parserVersion: version,
  }
}

export function revisionValue(value: unknown, allowZero = false): number {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < (allowZero ? 0 : 1)
  ) {
    throw new HttpError(400, 'A valid revision is required')
  }
  return value
}

export function cookieValue(request: IncomingMessage, name: string) {
  const part = (request.headers.cookie ?? '')
    .split(';')
    .map((item) => item.trim())
    .find((item) => item.startsWith(`${name}=`))
  return part ? part.slice(name.length + 1) : ''
}

export function ensureSameOrigin(
  request: IncomingMessage,
  allowedOrigin?: string,
) {
  const origin = request.headers.origin
  if (request.headers['sec-fetch-site'] === 'cross-site') {
    throw new HttpError(403, 'Cross-site requests are not allowed')
  }
  if (origin) {
    const expected = allowedOrigin ?? `http://${request.headers.host}`
    if (origin !== expected) {
      throw new HttpError(403, 'Invalid request origin')
    }
  }
}
