import type {
  PrintRequest,
  PrintSettings,
} from '@printstack/print-client/contracts'

import {
  DEFAULT_PRINT_LIMITS,
  parsePrintRequest,
} from '@printstack/print-client/contracts'

import { trans } from '../locales/runtime'

/** 文件大小预检；最终限制以模板与输入组装后的请求为准。 */
export const quickPrintMaxMiB = DEFAULT_PRINT_LIMITS.maxJobBytes / 1024 ** 2

/** 已通过协议预检、可用于快速打印的本地模板。 */
export interface QuickPrintTemplate {
  document: NonNullable<PrintRequest['document']>
  name: string
}

/** 文件无法作为快速打印模板使用，消息可直接展示给用户。 */
export class QuickPrintTemplateError extends Error {}

/** 读取设计器导出的模板，通过协议校验页面集合和页数。 */
export async function readQuickPrintTemplate(
  files: File[],
): Promise<QuickPrintTemplate> {
  const [file] = files
  if (files.length !== 1 || !file || !/\.json$/iu.test(file.name)) {
    throw new QuickPrintTemplateError(trans('client.quickPrint.jsonOnly'))
  }
  if (file.size > DEFAULT_PRINT_LIMITS.maxJobBytes) {
    throw new QuickPrintTemplateError(
      trans('client.quickPrint.fileTooLarge', {
        size: String(quickPrintMaxMiB),
      }),
    )
  }
  let source: string
  try {
    source = await file.text()
  } catch (cause) {
    throw new QuickPrintTemplateError(trans('client.quickPrint.readError'), {
      cause,
    })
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
  } catch (cause) {
    throw new QuickPrintTemplateError(
      trans('client.quickPrint.invalidTemplate'),
      { cause },
    )
  }
  throw new QuickPrintTemplateError(trans('client.quickPrint.invalidTemplate'))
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

/** 完整请求超出本地队列字节限制，可通过修改输入或换模板修正。 */
export class QuickPrintRequestTooLargeError extends Error {
  /** 生成可直接在快速打印引导中展示的修正提示。 */
  constructor() {
    super(
      trans('client.quickPrint.requestTooLarge', {
        size: String(quickPrintMaxMiB),
      }),
    )
  }
}

/** 校验完整模板请求和序列化后的字节数，与本地队列限制一致。 */
export function quickPrintRequest(
  document: QuickPrintTemplate['document'],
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
    throw new QuickPrintRequestTooLargeError()
  }
  return request
}
