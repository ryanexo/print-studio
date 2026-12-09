import { DEFAULT_SERVER_LIMITS, ProtocolError } from '@printstack/protocol'

import type { PrintDocument, PrintSettings } from './print'

import { invalid, nonBlank, record } from './decode'
import { parsePrintPayload } from './print'

/** 为 RPC 信封保留空间后，可提交的 UTF-8 JSON 字节数。 */
export const MAX_SUBMIT_BYTES = DEFAULT_SERVER_LIMITS.maxMessageBytes - 1024
/** 直接内容在 Base64 编码前的字节上限，最终仍受整个请求的预算约束。 */
export const MAX_DIRECT_BYTES = Math.floor(MAX_SUBMIT_BYTES / 4) * 3

/** 打印机、份数和执行参数。 */
export interface SubmitOptions {
  copies?: number
  idempotencyKey?: string
  options?: PrintSettings
  printerId?: string
  /** 只取消本次调用，不作为打印参数发送。 */
  signal?: AbortSignal
}

/** 网页可提交模板、HTML 或 PDF，三者互斥。 */
export type PrintInput = SubmitOptions &
  (
    | {
        document: PrintDocument
        html?: never
        input: Record<string, unknown>
        pdf?: never
      }
    | { document?: never; html: string; input?: never; pdf?: never }
    | {
        document?: never
        html?: never
        input?: never
        pdf: ArrayBuffer | Blob | Uint8Array
      }
  )

/** 将请求转为可稳定传输的 JSON 快照并检查字节预算。 */
export function snapshotSubmission(value: unknown): unknown {
  let json: string
  try {
    json = JSON.stringify(value)
  } catch {
    return invalid()
  }
  if (!json) {
    invalid()
  }
  if (
    json.length > MAX_SUBMIT_BYTES ||
    new TextEncoder().encode(json).length > MAX_SUBMIT_BYTES
  ) {
    throw new ProtocolError(
      'MESSAGE_TOO_LARGE',
      'Print request exceeds the message budget',
    )
  }
  return JSON.parse(json)
}

/** 解码尚未解析目标设备的网页提交。 */
export function decodeSubmission(value: unknown) {
  const data = record(snapshotSubmission(value))
  return {
    ...parsePrintPayload(data),
    ...(data.printerId === undefined
      ? {}
      : { printerId: nonBlank(data.printerId, 512) }),
  }
}

/** 打印提交参数。 */
export type Submission = ReturnType<typeof decodeSubmission>

/** SDK 在等待建连前固定内容；该包装只在本地发送方向使用。 */
export class PreparedSubmission {
  static readonly codec = Object.freeze({
    decode: decodeSubmission,
    encode: (value: unknown) =>
      value instanceof PreparedSubmission
        ? value.#payload
        : decodeSubmission(value),
  })

  readonly #payload: Submission

  constructor(value: unknown) {
    this.#payload = decodeSubmission(value)
  }
}
