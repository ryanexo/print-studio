import type {
  PrintPageRange,
  PrintSettings,
} from '@printstack/print-client/contracts'
import type { SFormSchema, SFormValues } from '@printstack/print-studio/ui'

import {
  paperNames,
  parsePrintSettings,
} from '@printstack/print-client/contracts'

import {
  formatPageRanges,
  settingLabel,
} from '../workspace/print-settings-labels'

/** 以协议默认值填充编辑表单；纸张和方向仍允许沿用源文档。 */
export function printFormValues(settings?: PrintSettings): SFormValues {
  const ranges = settings?.pageRanges
  const single = ranges?.length === 1 && ranges[0].from === ranges[0].to
  let rangeMode = 'all'
  if (ranges) {
    rangeMode = single ? 'single' : 'ranges'
  }
  return {
    color: settings?.grayscale ? 'grayscale' : 'colorPrint',
    duplex: settings?.duplex ?? 'none',
    mode: settings?.mode ?? 'preview',
    orientation: settings?.orientation ?? 'source',
    paperName: settings?.paperName ?? 'source',
    parity: settings?.pageParity ?? 'all',
    percent:
      settings?.scaling?.mode === 'custom' ? settings.scaling.percent : 100,
    rangeMode,
    ranges: ranges ? formatPageRanges(ranges) : '',
    scaling: settings?.scaling?.mode ?? 'actual',
    single: single ? ranges[0].from : 1,
  }
}

/** 解析逗号分隔的单页和闭区间，端点校验统一交给协议。 */
function readRanges(value: unknown): PrintPageRange[] {
  if (typeof value !== 'string') {
    throw new Error('Invalid print page ranges')
  }
  return value.split(/[,，]/u).map((part) => {
    const match = /^\s*(\d+)(?:\s*[-–]\s*(\d+))?\s*$/u.exec(part)
    if (!match) {
      throw new Error('Invalid print page ranges')
    }
    return { from: Number(match[1]), to: Number(match[2] ?? match[1]) }
  })
}

/** 将有效表单字段收敛为协议参数，不传递当前模式下隐藏的字段。 */
export function readPrintForm(values: SFormValues): PrintSettings {
  let pageRanges: PrintPageRange[] | undefined
  if (values.rangeMode === 'single') {
    const page = Number(values.single)
    pageRanges = [{ from: page, to: page }]
  } else if (values.rangeMode === 'ranges') {
    pageRanges = readRanges(values.ranges)
  }
  const scaling =
    values.scaling === 'custom'
      ? { mode: values.scaling, percent: Number(values.percent) }
      : { mode: values.scaling }
  return parsePrintSettings({
    duplex: values.duplex,
    grayscale: values.color === 'grayscale',
    mode: values.mode,
    orientation:
      values.orientation === 'source' ? undefined : values.orientation,
    pageParity: values.parity,
    pageRanges,
    paperName: values.paperName === 'source' ? undefined : values.paperName,
    scaling,
  })
}

/** 组装具有相同布局和本地化规则的选择字段。 */
function choice(
  field: string,
  labels: string,
  values: readonly string[],
  disabled: boolean,
): SFormSchema[number] {
  return {
    field,
    label: settingLabel(field),
    props: {
      disabled,
      options: values.map((value) => {
        return { label: settingLabel(`${labels}.${value}`), value }
      }),
    },
    type: 'select',
  }
}

/** 复用客户端 Schema 表单；页码与百分比字段随所选方式出现。 */
export function printFormSchema(
  values: SFormValues,
  disabled: boolean,
): SFormSchema {
  const fields: SFormSchema = [
    choice('color', 'colorModes', ['colorPrint', 'grayscale'], disabled),
    choice('rangeMode', 'rangeModes', ['all', 'single', 'ranges'], disabled),
  ]
  if (values.rangeMode === 'single') {
    fields.push({
      field: 'single',
      label: settingLabel('single'),
      props: { disabled, min: 1 },
      type: 'inputNumber',
    })
  } else if (values.rangeMode === 'ranges') {
    fields.push({
      field: 'ranges',
      label: settingLabel('ranges'),
      props: { disabled, placeholder: '1-3, 5' },
      type: 'input',
    })
  }
  fields.push(
    choice('parity', 'parityModes', ['all', 'odd', 'even'], disabled),
    choice(
      'scaling',
      'scalingModes',
      ['fit', 'actual', 'shrink', 'custom'],
      disabled,
    ),
  )
  if (values.scaling === 'custom') {
    fields.push({
      field: 'percent',
      label: settingLabel('percent'),
      props: { disabled, max: 200, min: 10 },
      type: 'inputNumber',
    })
  }
  fields.push(
    choice(
      'duplex',
      'duplexModes',
      ['none', 'long-edge', 'short-edge'],
      disabled,
    ),
    {
      field: 'paperName',
      label: settingLabel('paper'),
      props: {
        disabled,
        options: [
          { label: settingLabel('sourcePaper'), value: 'source' },
          ...paperNames.map((value) => {
            return { label: value, value }
          }),
        ],
      },
      type: 'select',
    },
    choice(
      'orientation',
      'orientations',
      ['source', 'portrait', 'landscape'],
      disabled,
    ),
  )
  return fields
}
