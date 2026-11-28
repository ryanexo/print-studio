import type {
  DesktopJobStatisticsQuery,
  JobOverrides,
  JobStatisticsGroup,
} from '@/shared/contracts'

import type { createJobQueue } from '../../core/queue'
import type {
  createElectronExecutor,
  ElectronPreparedPrint,
} from '../../infrastructure/executor/electron-executor'
import type { createPrinterSelection } from '../../services/printer-selection'
import type { DesktopIpcScope } from '../ipc-manager'

import { createWorkspacePrintPreview } from '../../services/workspace-print-preview'

const OWNER = 'desktop'
const MAX_ID_LENGTH = 128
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
    executor: Pick<
      ReturnType<typeof createElectronExecutor>,
      'listPrinters' | 'prepare'
    >
    printerSelection: Pick<
      ReturnType<typeof createPrinterSelection>,
      'complete' | 'current'
    >
    queue: Pick<
      ReturnType<typeof createJobQueue<ElectronPreparedPrint>>,
      | 'actDesktop'
      | 'getDesktopDetail'
      | 'limits'
      | 'listDesktop'
      | 'remove'
      | 'reprint'
      | 'statistics'
      | 'submit'
      | 'submitReviewed'
    >
  },
): void {
  const { executor, queue } = options
  const preview = createWorkspacePrintPreview({
    limits: () => queue.limits,
    prepare: executor.prepare,
    submit: (request, prepared) =>
      queue.submitReviewed(OWNER, request, prepared),
  })
  handle('print:prepare', preview.prepare)
  handle('print:discard-preview', preview.discard)
  handle('print:submit-preview', preview.submit)
  handle('printers:list', (refresh) => executor.listPrinters(refresh === true))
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
