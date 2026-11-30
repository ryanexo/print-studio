import type { ExtensionContract } from '../protocol/contract'

import { jsonPayload } from '../protocol/contract'
import { isRecord } from '../protocol/decode'

/**
 * 最小提交契约参数；内容格式与选项语义由双方业务约定。
 */
export interface PrintSubmitParams {
  /** 提交内容；`type` 为内容类型标识，`data` 为内容数据。 */
  content: { data: string; type: string }
  /** 可选的幂等键；重复提交的处理语义由宿主实现。 */
  idempotencyKey?: string
  /** 可选的提交选项；结构由双方业务约定。 */
  options?: Record<string, unknown>
  /** 可选的目标打印机标识；缺省时由宿主选择。 */
  printerId?: string
}

function requireRecord(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) throw new RangeError('Expected object')
  return value
}
function decodeIdParams(value: unknown): Record<string, unknown> {
  const data = requireRecord(value)
  if (typeof data.id !== 'string' || data.id.length < 1 || data.id.length > 128)
    throw new RangeError('Invalid id')
  return data
}
function decodePrinterList(value: unknown): Record<string, unknown> {
  const data = requireRecord(value)
  if (!Array.isArray(data.printers)) throw new RangeError('Invalid printers')
  for (const printer of data.printers) decodeIdParams(printer)
  return data
}
function decodePrinter(value: unknown): Record<string, unknown> {
  const data = requireRecord(value)
  decodeIdParams(data.printer)
  return data
}
function decodeJob(value: unknown): Record<string, unknown> {
  const data = requireRecord(value)
  decodeIdParams(data.job)
  return data
}
function decodeJobList(value: unknown): Record<string, unknown> {
  const data = requireRecord(value)
  if (!Array.isArray(data.jobs)) throw new RangeError('Invalid jobs')
  for (const job of data.jobs) decodeIdParams(job)
  return data
}
function decodeJobChange(value: unknown): Record<string, unknown> {
  const data = requireRecord(value)
  if (
    typeof data.jobId !== 'string' ||
    data.jobId.length < 1 ||
    data.jobId.length > 128
  )
    throw new RangeError('Invalid job id')
  return data
}
function decodeSubmission(value: unknown): PrintSubmitParams {
  const v = requireRecord(value)
  const content = requireRecord(v.content)
  if (
    typeof content.type !== 'string' ||
    !content.type ||
    typeof content.data !== 'string' ||
    content.type.length > 128 ||
    (typeof v.printerId === 'string' &&
      (v.printerId.length < 1 || v.printerId.length > 128)) ||
    (typeof v.idempotencyKey === 'string' &&
      (v.idempotencyKey.length < 1 || v.idempotencyKey.length > 128)) ||
    (v.printerId !== undefined && typeof v.printerId !== 'string') ||
    (v.idempotencyKey !== undefined && typeof v.idempotencyKey !== 'string') ||
    (v.options !== undefined && !isRecord(v.options))
  )
    throw new RangeError('Invalid print request')
  return v as unknown as PrintSubmitParams
}

/**
 * 最小打印提交契约；仅含 `print.jobs.submit` 方法。
 * 宿主决定打印机选择、队列、幂等与持久化；需要更多能力时用 {@link createPrintContract} 组合。
 *
 * @example
 * ```ts
 * server.registerExtension(printSubmitContract, {
 *   'print.jobs.submit': (params, context) => host.submit(params, context),
 * })
 * ```
 */
export const printSubmitContract: ExtensionContract = {
  events: {},
  id: 'print',
  methods: {
    'print.jobs.submit': {
      access: 'authenticated',
      params: jsonPayload(decodeSubmission),
      result: jsonPayload(requireRecord),
    },
  },
  version: 1,
}

/**
 * 根据宿主支持的能力组合打印契约；双方必须使用相同组合，
 * 否则对应方法或事件无法在握手中协商成功。
 *
 * @param options - 能力开关：`printers` 启用打印机查询，`jobs` 启用任务查询与取消，`events` 启用任务变更事件。
 * @returns 组合后的扩展契约。
 * @example
 * ```ts
 * const contract = createPrintContract({ printers: true, jobs: true, events: true })
 * // 服务端与客户端注册同一契约
 * ```
 */
export function createPrintContract(
  options: { events?: boolean; jobs?: boolean; printers?: boolean } = {},
): ExtensionContract {
  return {
    events: options.events
      ? {
          'print.jobs.changed': {
            access: 'authenticated',
            params: jsonPayload(decodeJobChange),
          },
        }
      : {},
    id: 'print',
    methods: {
      ...printSubmitContract.methods,
      ...(options.printers
        ? {
            'print.printers.get': {
              access: 'authenticated' as const,
              params: jsonPayload(decodeIdParams),
              result: jsonPayload(decodePrinter),
            },
            'print.printers.list': {
              access: 'authenticated' as const,
              params: jsonPayload(requireRecord),
              result: jsonPayload(decodePrinterList),
            },
          }
        : {}),
      ...(options.jobs
        ? {
            'print.jobs.cancel': {
              access: 'authenticated' as const,
              params: jsonPayload(decodeIdParams),
              result: jsonPayload(decodeJob),
            },
            'print.jobs.get': {
              access: 'authenticated' as const,
              params: jsonPayload(decodeIdParams),
              result: jsonPayload(decodeJob),
            },
            'print.jobs.list': {
              access: 'authenticated' as const,
              params: jsonPayload(requireRecord),
              result: jsonPayload(decodeJobList),
            },
          }
        : {}),
    },
    version: 1,
  }
}
