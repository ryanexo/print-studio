import type { DesktopJob, PrinterInfo, ServerInfo } from '../../shared/contracts'

/** 搜索结果所定位的工作区对象。 */
export type WorkspaceSearchTarget =
  | { kind: 'job' | 'printer' | 'trust'; value: string }
  | { kind: 'log'; value: string }

/** 可在命令面板中选择的工作区数据结果。 */
export interface WorkspaceSearchResult {
  detail: string
  group: string
  icon: 'connection' | 'logs' | 'print' | 'task'
  key: string
  label: string
  target: WorkspaceSearchTarget
}

/** 在已加载的工作区数据中搜索，日志由调用方按需加载。 */
export function searchWorkspaceData(
  query: string,
  data: {
    info?: ServerInfo
    jobs: DesktopJob[]
    logs: string[]
    printers: PrinterInfo[]
  },
): WorkspaceSearchResult[] {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
  if (!terms.length) {
    return []
  }
  const entries: WorkspaceSearchResult[] = [
    ...data.jobs.map((job) => {
      return {
        detail: `${job.printerName} · ${job.id}`,
        group: 'client.jobs.jobs',
        icon: 'task' as const,
        key: `job:${job.id}`,
        label: job.name || job.printerName,
        target: { kind: 'job' as const, value: job.id },
      }
    }),
    ...data.printers.map((printer) => {
      return {
        detail: printer.name,
        group: 'client.menu.printers',
        icon: 'print' as const,
        key: `printer:${printer.name}`,
        label: printer.displayName || printer.name,
        target: { kind: 'printer' as const, value: printer.name },
      }
    }),
    ...(data.info?.trusts ?? []).map((trust) => {
      return {
        detail: trust.account,
        group: 'client.connection.trustedPlatforms',
        icon: 'connection' as const,
        key: `trust:${trust.id}`,
        label: trust.origin,
        target: { kind: 'trust' as const, value: trust.id },
      }
    }),
    ...data.logs.map((entry, index) => {
      return {
        detail: '',
        group: 'client.logs.title',
        icon: 'logs' as const,
        key: `log:${index}`,
        label: entry,
        target: { kind: 'log' as const, value: entry },
      }
    }),
  ]
  return entries
    .filter((entry) => {
      const text = `${entry.label} ${entry.detail}`.toLocaleLowerCase()
      return terms.every((term) => text.includes(term))
    })
    .slice(0, 30)
}
