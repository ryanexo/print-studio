import type { ExtensionContract } from '../protocol/contract.js'

import { isRecord } from '../protocol/decode.js'

/** 最小打印请求；格式和选项由双方业务约定。 */
export interface PrintSubmitParams {
  content: { data: string; type: string }
  idempotencyKey?: string
  options?: Record<string, unknown>
  printerId?: string
}

function object(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) throw new RangeError('Expected object')
  return value
}
function requiredId(value: unknown): Record<string, unknown> {
  const data = object(value)
  if (typeof data.id !== 'string' || data.id.length < 1 || data.id.length > 128)
    throw new RangeError('Invalid id')
  return data
}
function printersResult(value: unknown): Record<string, unknown> {
  const data = object(value)
  if (!Array.isArray(data.printers)) throw new RangeError('Invalid printers')
  for (const printer of data.printers) requiredId(printer)
  return data
}
function printerResult(value: unknown): Record<string, unknown> {
  const data = object(value)
  requiredId(data.printer)
  return data
}
function jobResult(value: unknown): Record<string, unknown> {
  const data = object(value)
  requiredId(data.job)
  return data
}
function jobsResult(value: unknown): Record<string, unknown> {
  const data = object(value)
  if (!Array.isArray(data.jobs)) throw new RangeError('Invalid jobs')
  for (const job of data.jobs) requiredId(job)
  return data
}
function changed(value: unknown): Record<string, unknown> {
  const data = object(value)
  if (
    typeof data.jobId !== 'string' ||
    data.jobId.length < 1 ||
    data.jobId.length > 128
  )
    throw new RangeError('Invalid job id')
  return data
}
function submit(value: unknown): PrintSubmitParams {
  const v = object(value)
  const content = object(v.content)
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

/** 可选打印提交契约；宿主决定打印机、队列、持久化和结果。 */
export const printSubmitContract: ExtensionContract = {
  events: {},
  id: 'print',
  methods: {
    'print.jobs.submit': {
      access: 'authenticated',
      params: submit,
      result: object,
    },
  },
  version: 1,
}

/** 根据宿主支持的功能组合打印契约，双方使用相同组合。 */
export function createPrintContract(
  options: { events?: boolean; jobs?: boolean; printers?: boolean } = {},
): ExtensionContract {
  return {
    events: options.events
      ? { 'print.jobs.changed': { access: 'authenticated', params: changed } }
      : {},
    id: 'print',
    methods: {
      ...printSubmitContract.methods,
      ...(options.printers
        ? {
            'print.printers.get': {
              access: 'authenticated' as const,
              params: requiredId,
              result: printerResult,
            },
            'print.printers.list': {
              access: 'authenticated' as const,
              params: object,
              result: printersResult,
            },
          }
        : {}),
      ...(options.jobs
        ? {
            'print.jobs.cancel': {
              access: 'authenticated' as const,
              params: requiredId,
              result: jobResult,
            },
            'print.jobs.get': {
              access: 'authenticated' as const,
              params: requiredId,
              result: jobResult,
            },
            'print.jobs.list': {
              access: 'authenticated' as const,
              params: object,
              result: jobsResult,
            },
          }
        : {}),
    },
    version: 1,
  }
}
