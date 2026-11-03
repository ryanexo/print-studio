/**
 * 表格样式构建：预览与 HTML 输出共用（pxPerMm 机制同 text-style）。
 */

import { ptToPx } from '@/core/units'
import { isNoColor } from '@/core/render/color'

export interface TableColumn {
  title: string
  /** 列宽权重，渲染时按比例分配元素宽度 */
  width: number
  align: 'left' | 'center' | 'right'
  /** 数据绑定字段（相对绑定数组的当前元素，如 name）；行绑定未启用时忽略 */
  bind?: string
}

export interface TableProps {
  columns: TableColumn[]
  rows: string[][]
  headerVisible: boolean
  headerBackground: string
  headerColor: string
  color: string
  borderColor: string
  borderWidth: number
  fontSize: number
  fontFamily: string
  stripe: boolean
  stripeColor: string
  padding: number
}

export interface TableStyleBundle {
  tableStyle: Record<string, string>
  cellStyle: Record<string, string>
  headerCellStyle: Record<string, string>
  bodyCellStyle: (column: TableColumn, rowIndex: number) => Record<string, string>
  headerRowPercent: number
  bodyRowPercent: number
}

export function buildTableStyles(props: TableProps, pxPerMm = 96 / 25.4): TableStyleBundle {
  const factor = pxPerMm / (96 / 25.4)
  const borderWidthPx = Math.max(0.1, props.borderWidth ?? 0.2) * pxPerMm
  const paddingPx = Math.max(0, props.padding ?? 0) * pxPerMm
  const cellStyle: Record<string, string> = {
    'border': `${borderWidthPx}px solid ${isNoColor(props.borderColor) ? 'transparent' : props.borderColor}`,
    'padding': `${paddingPx}px`,
    'verticalAlign': 'middle',
    'overflow': 'hidden',
    'wordBreak': 'break-word',
  }
  return {
    tableStyle: {
      'width': '100%',
      'height': '100%',
      'borderCollapse': 'collapse',
      'tableLayout': 'fixed',
      'fontSize': `${ptToPx(Math.max(2, props.fontSize ?? 9)) * factor}px`,
      'color': props.color,
      'fontFamily': `"${props.fontFamily}", sans-serif`,
    },
    cellStyle,
    headerCellStyle: {
      ...cellStyle,
      'fontWeight': '700',
      'color': props.headerColor,
      'background': isNoColor(props.headerBackground) ? 'transparent' : props.headerBackground,
    },
    bodyCellStyle: (column, rowIndex) => {
      const style: Record<string, string> = {
        ...cellStyle,
        'textAlign': column.align,
      }
      if (props.stripe && rowIndex % 2 === 1 && !isNoColor(props.stripeColor)) {
        style.background = props.stripeColor
      }
      return style
    },
    headerRowPercent: props.headerVisible ? 100 / (props.rows.length + 1) : 0,
    bodyRowPercent: props.rows.length > 0
      ? 100 / (props.rows.length + (props.headerVisible ? 1 : 0))
      : 100,
  }
}
