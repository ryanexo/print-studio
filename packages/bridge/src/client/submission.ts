import { ProtocolError } from '@printstack/protocol'

import type { PrintInput, Submission } from '../contracts'

import { decodeSubmission, MAX_DIRECT_BYTES } from '../contracts'

function base64(bytes: Uint8Array): string {
  if (bytes.byteLength > MAX_DIRECT_BYTES) {
    throw new ProtocolError('MESSAGE_TOO_LARGE')
  }
  let binary = ''
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000))
  }
  return btoa(binary)
}

export async function encodeSubmission(
  input: PrintInput,
  key: string,
): Promise<Submission> {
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
    return decodeSubmission({
      ...options,
      content: {
        data: base64(new TextEncoder().encode(input.html)),
        type: 'html',
      },
      input: {},
    })
  }
  if (input.pdf !== undefined) {
    const pdf = input.pdf
    if (!(
      pdf instanceof Blob ||
      pdf instanceof ArrayBuffer ||
      pdf instanceof Uint8Array
    )) {
      throw new ProtocolError('INVALID_PARAMS')
    }
    if (pdf instanceof Blob && pdf.size > MAX_DIRECT_BYTES) {
      throw new ProtocolError('MESSAGE_TOO_LARGE')
    }
    const bytes =
      pdf instanceof Uint8Array
        ? pdf
        : new Uint8Array(pdf instanceof Blob ? await pdf.arrayBuffer() : pdf)
    return decodeSubmission({
      ...options,
      content: { data: base64(bytes), type: 'pdf' },
      input: {},
    })
  }
  if (input.document === undefined) {
    throw new ProtocolError('INVALID_PARAMS')
  }
  return decodeSubmission({
    ...options,
    document: input.document,
    input: input.input,
  })
}
