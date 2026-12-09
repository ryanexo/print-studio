import { PROTOCOL_VERSION } from '@printstack/protocol'

import {
  array,
  empty,
  integer,
  invalid,
  nonBlank,
  record,
} from './contracts/decode'
import { method } from './contracts/method'
import { decodeJob, decodePrinter, jobStatuses } from './contracts/print'
import { PreparedSubmission } from './contracts/submission'

export { isRecord } from './contracts/decode'
export { desktopInfoContract } from './contracts/desktop-info'
export type { DesktopInfo, DesktopInfoKey } from './contracts/desktop-info'
export * from './contracts/limits'
export { decodeCredential, pairingContract } from './contracts/pairing'
export * from './contracts/print'
export {
  decodeSubmission,
  MAX_DIRECT_BYTES,
  MAX_SUBMIT_BYTES,
  snapshotSubmission,
} from './contracts/submission'
export type {
  PrintInput,
  Submission,
  SubmitOptions,
} from './contracts/submission'
export * from './contracts/update'

/** 桌面监听器上的 WebSocket 路径。 */
export const PRINT_CLIENT_PATH = `/v${PROTOCOL_VERSION}`
export const DEFAULT_HOST = '127.0.0.1'
export const DEFAULT_PORT = 17890

function jobId(value: unknown) {
  return { id: nonBlank(record(value).id, 128) }
}

function listOptions(value: unknown) {
  const data = record(value)
  return {
    ...(data.limit === undefined
      ? {}
      : { limit: integer(data.limit, 1, 1000) }),
    ...(data.status === undefined
      ? {}
      : {
          status: jobStatuses.find((item) => item === data.status) ?? invalid(),
        }),
  }
}

/** 网页 SDK 与宿主共同注册的打印扩展。 */
export const printClientContract = Object.freeze({
  events: Object.freeze({}),
  id: 'print',
  methods: Object.freeze({
    'print.jobs.cancel': method(jobId, decodeJob),
    'print.jobs.get': method(jobId, decodeJob),
    'print.jobs.list': method(listOptions, (value) => array(value, decodeJob)),
    'print.jobs.submit': method(PreparedSubmission.codec, decodeJob),
    'print.printers.list': method(empty, (value) =>
      array(value, (item) => {
        const entry = record(item)
        const { name, ...printer } = decodePrinter({ ...entry, name: entry.id })
        return { ...printer, id: name }
      }),
    ),
  }),
  version: 1,
})

/** 网页可枚举和选择的打印机。 */
export type Printer = ReturnType<
  (typeof printClientContract.methods)['print.printers.list']['result']['decode']
>[number]
/** 任务列表筛选条件。 */
export type ListJobsOptions = ReturnType<typeof listOptions>
