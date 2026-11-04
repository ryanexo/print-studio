/**
 * 表格样式构建：预览与 HTML 输出共用（pxPerMm 机制同 text-style）。
 */

import { isNoColor } from '@/core/render/color'
import { ptToPx } from '@/core/units'

export interface TableColumn {
  align: 'center' | 'left' | 'right'
  /** 数据绑定字段（相对绑定数组的当前元素，如 name）；行绑定未启用时忽略 */
  bind?: string
  title: string
  /** 列宽权重，渲染时按比例分配元素宽度 */
  width: number
}

export interface TableProps {
  borderColor: string
  borderWidth: number
  color: string
  columns: TableColumn[]
  fontFamily: string
  fontSize: number
  headerBackground: string
  headerColor: string
  headerVisible: boolean
  padding: number
  rows: string[][]
  stripe: boolean
  stripeColor: string
}

export interface TableStyleBundle {
  bodyCellStyle: (
    column: TableColumn,
    rowIndex: number,
  ) => Record<string, string>
  bodyRowPercent: number
  cellStyle: Record<string, string>
  headerCellStyle: Record<string, string>
  headerRowPercent: number
  tableStyle: Record<string, string>
}

/** 单元格行高倍数：预览与 PDF 输出一致，行最小高度据此可确定计算 */
export const TABLE_LINE_HEIGHT = 1.25

export function buildTableStyles(
  props: TableProps,
  pxPerMm = 96 / 25.4,
): TableStyleBundle {
  const factor = pxPerMm / (96 / 25.4)
  const borderWidthPx = Math.max(0.1, props.borderWidth ?? 0.2) * pxPerMm
  const paddingPx = Math.max(0, props.padding ?? 0) * pxPerMm
  const cellStyle: Record<string, string> = {
    border: `${borderWidthPx}px solid ${isNoColor(props.borderColor) ? 'transparent' : props.borderColor}`,
    overflow: 'hidden',
    padding: `${paddingPx}px`,
    verticalAlign: 'middle',
    wordBreak: 'break-word',
  }
  return {
    bodyCellStyle: (column, rowIndex) => {
      const style: Record<string, string> = {
        ...cellStyle,
        textAlign: column.align,
      }
      if (props.stripe && rowIndex % 2 === 1 && !isNoColor(props.stripeColor)) {
        style.background = props.stripeColor
      }
      return style
    },
    bodyRowPercent:
      props.rows.length > 0
        ? 100 / (props.rows.length + (props.headerVisible ? 1 : 0))
        : 100,
    cellStyle,
    headerCellStyle: {
      ...cellStyle,
      background: isNoColor(props.headerBackground)
        ? 'transparent'
        : props.headerBackground,
      color: props.headerColor,
      fontWeight: '700',
    },
    headerRowPercent: props.headerVisible ? 100 / (props.rows.length + 1) : 0,
    tableStyle: {
      borderCollapse: 'collapse',
      color: props.color,
      fontFamily: `"${props.fontFamily}", sans-serif`,
      fontSize: `${ptToPx(Math.max(2, props.fontSize ?? 9)) * factor}px`,
      height: '100%',
      // 显式行高：浏览器默认 line-height 随字体浮动，会导致表格最小高度不可预测
      lineHeight: String(TABLE_LINE_HEIGHT),
      tableLayout: 'fixed',
      width: '100%',
    },
  }
}
