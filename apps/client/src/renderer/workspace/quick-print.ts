import type { PrintRequest, PrintSettings } from '@printstack/print-protocol'

import {
  DEFAULT_PRINT_LIMITS,
  parsePrintRequest,
} from '@printstack/print-protocol'

import { trans } from '../locales/runtime'

/** 文件大小预检；最终限制以模板与输入组装后的请求为准。 */
export const quickPrintMaxMiB = DEFAULT_PRINT_LIMITS.maxJobBytes / 1024 ** 2

/** 读取设计器导出的模板，通过协议校验页面集合和页数。 */
export async function readQuickPrintTemplate(files: File[]) {
  const [file] = files
  if (files.length !== 1 || !file || !/\.json$/iu.test(file.name)) {
    throw new Error(trans('client.quickPrint.jsonOnly'))
  }
  if (file.size > DEFAULT_PRINT_LIMITS.maxJobBytes) {
    throw new Error(
      trans('client.quickPrint.fileTooLarge', {
        size: String(quickPrintMaxMiB),
      }),
    )
  }
  let source: string
  try {
    source = await file.text()
  } catch {
    throw new Error(trans('client.quickPrint.readError'))
  }
  try {
    const { document } = parsePrintRequest(
      {
        copies: 1,
        document: JSON.parse(source),
        idempotencyKey: 'draft',
        input: {},
        printerName: 'draft',
      },
      DEFAULT_PRINT_LIMITS,
    )
    if (document) {
      return { document, name: file.name }
    }
  } catch {
    // 文件内容与协议预检失败统一提示为无效模板。
  }
  throw new Error(trans('client.quickPrint.invalidTemplate'))
}

/** 将粘贴内容解析为模板所需的 JSON 对象。 */
export function parseQuickPrintInput(source: string): Record<string, unknown> {
  try {
    const input: unknown = JSON.parse(source)
    if (input && typeof input === 'object' && !Array.isArray(input)) {
      return input as Record<string, unknown>
    }
  } catch {
    // 非法 JSON 和非对象根节点使用相同的更正提示。
  }
  throw new Error(trans('client.quickPrint.invalidInput'))
}

/** 校验完整模板请求和序列化后的字节数，与本地队列限制一致。 */
export function quickPrintRequest(
  document: Awaited<ReturnType<typeof readQuickPrintTemplate>>['document'],
  input: Record<string, unknown>,
  printerName: string,
  copies: number,
  idempotencyKey: string,
  options?: PrintSettings,
): PrintRequest {
  const request = parsePrintRequest(
    { copies, document, idempotencyKey, input, options, printerName },
    DEFAULT_PRINT_LIMITS,
  )
  if (
    new TextEncoder().encode(JSON.stringify(request)).byteLength >
    DEFAULT_PRINT_LIMITS.maxJobBytes
  ) {
    throw new Error(
      trans('client.quickPrint.requestTooLarge', {
        size: String(quickPrintMaxMiB),
      }),
    )
  }
  return request
}
