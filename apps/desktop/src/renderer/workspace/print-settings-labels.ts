import type { PrintSettings } from '@printstack/print-client/contracts'

import { trans } from '../locales/runtime'

/** 按打印表单和任务快照共用的文案读取参数名称与取值。 */
export function settingLabel(key: string): string {
  return trans(`client.printParameters.${key}`)
}

/** 显示用 1 基页码；单页不重复起止。 */
export function formatPageRanges(
  ranges: NonNullable<PrintSettings['pageRanges']>,
): string {
  return ranges
    .map(({ from, to }) => (from === to ? String(from) : `${from}–${to}`))
    .join(', ')
}

/** 为任务详情和提交确认提供一致的有效参数说明。 */
export function describePrintSettings(
  options?: PrintSettings,
): { label: string; value: string }[] {
  const scaling = options?.scaling ?? { mode: 'actual' }
  const ranges = options?.pageRanges
    ? formatPageRanges(options.pageRanges)
    : settingLabel('allPages')
  const scale =
    scaling.mode === 'custom'
      ? `${scaling.percent}%`
      : settingLabel(`scalingModes.${scaling.mode}`)
  return [
    {
      label: settingLabel('mode'),
      value: settingLabel(`modes.${options?.mode ?? 'preview'}`),
    },
    {
      label: settingLabel('color'),
      value: settingLabel(options?.grayscale ? 'grayscale' : 'colorPrint'),
    },
    { label: settingLabel('ranges'), value: ranges },
    {
      label: settingLabel('parity'),
      value: settingLabel(`parityModes.${options?.pageParity ?? 'all'}`),
    },
    { label: settingLabel('scaling'), value: scale },
    {
      label: settingLabel('duplex'),
      value: settingLabel(`duplexModes.${options?.duplex ?? 'none'}`),
    },
    {
      label: settingLabel('paper'),
      value: options?.paperName ?? settingLabel('sourcePaper'),
    },
    {
      label: settingLabel('orientation'),
      value: settingLabel(`orientations.${options?.orientation ?? 'source'}`),
    },
  ]
}
