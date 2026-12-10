import { parsePrintRequest } from '@printstack/bridge'

import type {
  DesktopJobStatisticsQuery,
  JobEditInput,
  JobOverrides,
  JobReorderTarget,
  JobStatisticsGroup,
  PrintSettings,
} from '../../../shared/contracts'
import type { createJobQueue } from '../../core/queue'
import type { ElectronPreparedPrint } from '../../infrastructure/executor/electron-executor'
import type { createClientDataActions } from '../../services/client-data'
import type { createPrinterSelection } from '../../services/printer-selection'
import type { createPrinterSettings } from '../../services/printer-settings'
import type { DesktopIpcScope } from '../ipc-manager'
import type { createPrintPreview } from '../print-preview'

const OWNER = 'desktop'
const MAX_ID_LENGTH = 128
const reorderTargets: readonly JobReorderTarget[] = ['down', 'top', 'up']
const statisticsGroups: readonly JobStatisticsGroup[] = [
  'day',
  'month',
  'printer',
  'source',
  'status',
  'week',
]

/** 注册工作区打印任务和打印机操作。 */
export function registerPrintingIpc(
  { handle }: DesktopIpcScope,
  options: {
    data: Pick<ReturnType<typeof createClientDataActions>, 'clearHistory'>
    printerSelection: Pick<
      ReturnType<typeof createPrinterSelection>,
      'complete' | 'current'
    >
    printerSettings: Pick<
      ReturnType<typeof createPrinterSettings>,
      'current' | 'listPrinters' | 'resolveDefault' | 'set'
    >
    printPreview: Pick<
      ReturnType<typeof createPrintPreview<ElectronPreparedPrint>>,
      'open'
    >
    queue: Pick<
      ReturnType<typeof createJobQueue<ElectronPreparedPrint>>,
      | 'actDesktop'
      | 'editDesktop'
      | 'getDesktopArtifact'
      | 'getDesktopDetail'
      | 'limits'
      | 'listDesktop'
      | 'remove'
      | 'reorderDesktop'
      | 'reprint'
      | 'statistics'
      | 'submit'
      | 'submitReviewed'
    >
  },
): (
  value: unknown,
  parentId: string,
) => Promise<import('../../../shared/contracts').PrintJob | null> {
  const { printerSettings, queue } = options
  handle('jobs:clear-history', options.data.clearHistory)
  function openPrint(value: unknown, parentId: string) {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      throw new Error('Invalid template print input')
    }
    const input = value as Record<string, unknown>
    const request = parsePrintRequest(
      {
        copies: 1,
        document: input.document,
        idempotencyKey: 'print-window',
        input: input.input,
        printerName: 'unresolved',
      },
      { maxCopies: queue.limits.maxCopies },
    )
    if (
      !request.document ||
      Buffer.byteLength(JSON.stringify(request)) > queue.limits.maxJobBytes
    ) {
      throw new Error('Print request is too large or missing a template')
    }
    return options.printPreview.open(
      { document: request.document, input: request.input },
      parentId,
      (selected, prepared) => queue.submitReviewed(OWNER, selected, prepared),
      printerSettings.resolveDefault,
    )
  }
  handle('print:open', (value) => openPrint(value, 'main'))
  handle('printers:list', (refresh) =>
    printerSettings.listPrinters(refresh === true),
  )
  handle('printers:settings', options.printerSettings.current)
  handle('printers:set-settings', options.printerSettings.set)
  handle('printers:selection', options.printerSelection.current)
  handle('printers:selection:complete', (value) => {
    if (
      typeof value !== 'object' ||
      value === null ||
      !('id' in value) ||
      typeof value.id !== 'string' ||
      !('name' in value) ||
      (value.name !== null && typeof value.name !== 'string')
    ) {
      throw new Error('Invalid printer selection')
    }
    return options.printerSelection.complete(value.id, value.name)
  })
  handle('jobs:list', () => queue.listDesktop())
  handle('jobs:detail', (id) => queue.getDesktopDetail(jobId(id)))
  handle('jobs:statistics', (query) => queue.statistics(statisticsQuery(query)))
  handle('jobs:action', (value) => {
    if (typeof value !== 'object' || value === null || !('action' in value)) {
      throw new Error('Invalid job action')
    }
    const id = jobId('id' in value ? value.id : undefined)
    switch (value.action) {
      case 'cancel':
      case 'pause':
      case 'remove':
      case 'resume':
        return queue.actDesktop(OWNER, id, value.action)
      default:
        throw new Error('Invalid job action')
    }
  })
  handle('jobs:reprint', (value) => {
    if (
      typeof value !== 'object' ||
      value === null ||
      !('action' in value) ||
      (value.action !== 'reprint' && value.action !== 'retry')
    ) {
      throw new Error('Invalid reprint action')
    }
    const id = jobId('id' in value ? value.id : undefined)
    const overrides = jobOverrides(
      'overrides' in value ? value.overrides : undefined,
    )
    return queue.reprint(OWNER, id, value.action, overrides)
  })
  handle('jobs:remove', (id) => queue.remove(jobId(id)))
  handle('jobs:submit', (request) => queue.submit(OWNER, request))
  handle('jobs:edit', (value) => {
    if (
      typeof value !== 'object' ||
      value === null ||
      !('id' in value) ||
      !('update' in value)
    ) {
      throw new Error('Invalid job edit')
    }
    return queue.editDesktop(OWNER, jobId(value.id), jobEdit(value.update))
  })
  handle('jobs:reorder', (value) => {
    if (
      typeof value !== 'object' ||
      value === null ||
      !('id' in value) ||
      !('target' in value)
    ) {
      throw new Error('Invalid reorder target')
    }
    const target = reorderTargets.find((entry) => entry === value.target)
    if (!target) {
      throw new Error('Invalid reorder target')
    }
    return queue.reorderDesktop(jobId(value.id), target)
  })
  handle('jobs:artifact', (value) => {
    if (
      typeof value !== 'object' ||
      value === null ||
      !('attemptId' in value) ||
      !('id' in value)
    ) {
      throw new Error('Invalid artifact request')
    }
    const attemptId = jobId(value.attemptId)
    const artifact = queue.getDesktopArtifact(jobId(value.id), attemptId)
    return artifact ? artifact.toString('base64') : null
  })
  return openPrint
}

function jobId(value: unknown): string {
  if (typeof value !== 'string' || !value || value.length > MAX_ID_LENGTH) {
    throw new Error('Invalid job id')
  }
  return value
}

/** 校验重新提交时覆盖的份数和打印机。 */
function jobOverrides(value: unknown): JobOverrides {
  if (value === undefined) {
    return {}
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Invalid print overrides')
  }
  const copies = 'copies' in value ? value.copies : undefined
  const printerName = 'printerName' in value ? value.printerName : undefined
  if (
    copies !== undefined &&
    (typeof copies !== 'number' || !Number.isSafeInteger(copies) || copies < 1)
  ) {
    throw new Error('Invalid copies')
  }
  if (
    printerName !== undefined &&
    (typeof printerName !== 'string' ||
      !printerName.trim() ||
      printerName.length > 512)
  ) {
    throw new Error('Invalid printer name')
  }
  return {
    ...(copies === undefined ? {} : { copies }),
    ...(printerName === undefined ? {} : { printerName }),
  }
}

/** 校验任务编辑输入；只做结构检查，打印参数深度校验由队列的请求契约承担。 */
function jobEdit(value: unknown): JobEditInput {
  const overrides = jobOverrides(value)
  if (typeof value !== 'object' || value === null) {
    return overrides
  }
  const options = 'options' in value ? value.options : undefined
  if (
    options !== undefined &&
    (typeof options !== 'object' || options === null || Array.isArray(options))
  ) {
    throw new Error('Invalid print options')
  }
  const expectedSequence =
    'expectedSequence' in value ? value.expectedSequence : undefined
  if (
    expectedSequence !== undefined &&
    (typeof expectedSequence !== 'number' ||
      !Number.isSafeInteger(expectedSequence) ||
      expectedSequence < 1)
  ) {
    throw new Error('Invalid job sequence')
  }
  const update: JobEditInput = overrides
  if (expectedSequence !== undefined) {
    update.expectedSequence = expectedSequence
  }
  if (options !== undefined) {
    update.options = options as PrintSettings
  }
  return update
}

/** 校验统计查询，只保留已知字段。 */
function statisticsQuery(value: unknown): DesktopJobStatisticsQuery {
  if (value === undefined) {
    return {}
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Invalid statistics query')
  }
  const query: DesktopJobStatisticsQuery = {}
  for (const key of ['startTime', 'endTime'] as const) {
    const time =
      key in value ? (value as Record<string, unknown>)[key] : undefined
    if (time !== undefined) {
      if (typeof time !== 'number' || !Number.isSafeInteger(time) || time < 0) {
        throw new Error('Invalid statistics time range')
      }
      query[key] = time
    }
  }
  const printerName = 'printerName' in value ? value.printerName : undefined
  if (printerName !== undefined) {
    if (typeof printerName !== 'string' || printerName.length > 512) {
      throw new Error('Invalid printer name')
    }
    query.printerName = printerName
  }
  const groupBy = 'groupBy' in value ? value.groupBy : undefined
  if (groupBy !== undefined) {
    const group = statisticsGroups.find((entry) => entry === groupBy)
    if (!group) {
      throw new Error('Invalid statistics group')
    }
    query.groupBy = group
  }
  if (
    query.startTime !== undefined &&
    query.endTime !== undefined &&
    query.startTime > query.endTime
  ) {
    throw new Error('Invalid statistics time range')
  }
  return query
}
