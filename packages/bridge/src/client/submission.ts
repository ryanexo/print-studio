import { ProtocolError } from '@printstack/protocol'

import type { PrintInput } from '../contracts'

import { MAX_DIRECT_BYTES, snapshotSubmission } from '../contracts'
import { record } from '../contracts/decode'
import { PreparedSubmission } from '../contracts/submission'
import { encodeBase64 } from './base64'
import { checkCancellation } from './cancellation'

function base64(bytes: Uint8Array): string {
  if (bytes.byteLength > MAX_DIRECT_BYTES) {
    throw new ProtocolError('MESSAGE_TOO_LARGE')
  }
  return encodeBase64(bytes)
}

export async function encodeSubmission(
  input: PrintInput,
  key: string,
  signal: AbortSignal,
): Promise<PreparedSubmission> {
  if (
    [input.document, input.html, input.pdf].filter(
      (value) => value !== undefined,
    ).length !== 1
  ) {
    throw new ProtocolError('INVALID_PARAMS')
  }
  const options = {
    copies: input.copies ?? 1,
    idempotencyKey: key,
    options: input.options,
    printerId: input.printerId,
  }
  if (input.html !== undefined) {
    if (typeof input.html !== 'string') {
      throw new ProtocolError('INVALID_PARAMS')
    }
    if (input.html.length > MAX_DIRECT_BYTES) {
      throw new ProtocolError('MESSAGE_TOO_LARGE')
    }
    return new PreparedSubmission({
      ...options,
      content: {
        data: base64(new TextEncoder().encode(input.html)),
        type: 'html',
      },
      input: {},
    })
  }
  if (input.pdf !== undefined) {
    let pdf = input.pdf
    if (!(
      pdf instanceof Blob ||
      pdf instanceof ArrayBuffer ||
      pdf instanceof Uint8Array
    )) {
      throw new ProtocolError('INVALID_PARAMS')
    }
    let metadata: Record<string, unknown> = options
    if (pdf instanceof Blob) {
      if (pdf.size > MAX_DIRECT_BYTES) {
        throw new ProtocolError('MESSAGE_TOO_LARGE')
      }
      metadata = record(snapshotSubmission(options))
      pdf = await pdf.arrayBuffer()
      checkCancellation(signal)
    }
    const bytes = pdf instanceof Uint8Array ? pdf : new Uint8Array(pdf)
    return new PreparedSubmission({
      ...metadata,
      content: { data: base64(bytes), type: 'pdf' },
      input: {},
    })
  }
  if (input.document === undefined) {
    throw new ProtocolError('INVALID_PARAMS')
  }
  return new PreparedSubmission({
    ...options,
    document: input.document,
    input: input.input,
  })
}
