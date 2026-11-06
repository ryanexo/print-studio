/**
 * 表格 HTML 渲染：画布预览与 HTML 解析器共用同一份输出（所见即所得）。
 * 输入为布局引擎（table-layout）求值结果，输出 XHTML 片段——必须是合法的
 * 闭合标签（PDF 解析器会经 foreignObject 光栅化该片段）。
 *
 * 样式三级继承在此落地：单元格覆盖 > 列样式 > 表格默认。
 */

import { styleToString } from '@/core/render/html'
import { ptToPx, PX_PER_MM } from '@/core/units'

import type {
  TableLayout,
  TableLayoutCell,
  TableLayoutOptions,
  TableRowKind,
} from './table-layout'
import type { TableBorderStyle, TableProps } from './table-style'

import { buildTableLayout } from './table-layout'
import { isVisibleColor, resolveTableBorderHeightMm } from './table-style'

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

function borderCss(
  side: 'bottom' | 'left' | 'right' | 'top',
  style: null | TableBorderStyle,
  pxPerMm: number,
): string {
  if (!style || style.width <= 0 || !isVisibleColor(style.color)) {
    return 'none'
  }
  return `${Math.max(0.1, style.width) * pxPerMm}px ${style.style} ${style.color}`
}

interface ResolvedCellStyle {
  align: string
  background: string
  bold: boolean
  color: string
  fontFamily: string
  fontSizePt: number
  paddingMm: number
  vAlign: string
  wrap: boolean
}

/** 三级样式求值：单元格覆盖 > 列样式 > 表格默认（表头另有一组独立默认） */
function resolveCellStyle(
  props: TableProps,
  cell: TableLayoutCell,
): ResolvedCellStyle {
  const kind = cell.kind
  const column = cell.column
  const override = cell.override
  const isHeader = kind === 'header'
  return {
    align:
      override?.align ??
      (isHeader ? props.headerAlign || column.align : column.align),
    background:
      override?.background ??
      (isHeader ? props.headerBackground : (column.background ?? '')),
    bold:
      override?.bold ??
      (isHeader
        ? (props.headerBold ?? column.bold ?? true)
        : (column.bold ?? false)),
    color:
      override?.color ??
      (isHeader ? props.headerColor : (column.color ?? props.color)),
    fontFamily: isHeader
      ? (props.headerFontFamily ?? props.fontFamily)
      : props.fontFamily,
    fontSizePt: isHeader
      ? (props.headerFontSize ?? props.fontSize)
      : (column.fontSize ?? props.fontSize),
    paddingMm: isHeader
      ? (props.headerPaddingMm ?? props.padding)
      : props.padding,
    vAlign:
      override?.vAlign ??
      (isHeader
        ? (props.headerVAlign ?? 'middle')
        : (column.vAlign ?? 'middle')),
    wrap: isHeader ? (props.headerWrap ?? true) : (column.wrap ?? true),
  }
}

function cellStyleCss(
  props: TableProps,
  cell: TableLayoutCell,
  pxPerMm: number,
): Record<string, string> {
  const resolved = resolveCellStyle(props, cell)
  const style: Record<string, string> = {
    borderBottom: borderCss('bottom', cell.edges.bottom, pxPerMm),
    borderLeft: borderCss('left', cell.edges.left, pxPerMm),
    borderRight: borderCss('right', cell.edges.right, pxPerMm),
    borderTop: borderCss('top', cell.edges.top, pxPerMm),
    color: resolved.color,
    fontFamily: `"${resolved.fontFamily}", sans-serif`,
    fontSize: `${ptToPx(Math.max(2, resolved.fontSizePt)) * (pxPerMm / PX_PER_MM)}px`,
    fontWeight: resolved.bold ? '700' : '400',
    // 显式行高：浏览器默认 line-height 随字体浮动，会导致行高不可预测
    lineHeight: String(1.25),
    overflow: 'hidden',
    padding: `${Math.max(0, resolved.paddingMm) * pxPerMm}px`,
    textAlign: resolved.align,
    verticalAlign: resolved.vAlign,
  }
  const background = stripeBackground(props, cell) ?? resolved.background
  if (isVisibleColor(background)) {
    style.background = background
  }
  if (resolved.wrap) {
    style.wordBreak = 'break-word'
  } else {
    style.whiteSpace = 'nowrap'
  }
  return style
}

/** 斑马纹：仅 body 奇数数据行生效（无单元格/列背景时才显示） */
function stripeBackground(
  props: TableProps,
  cell: TableLayoutCell,
): null | string {
  if (
    cell.kind !== 'body' ||
    !props.stripe ||
    !isVisibleColor(props.stripeColor)
  ) {
    return null
  }
  if (cell.sourceRowIndex % 2 !== 1) {
    return null
  }
  return props.stripeColor
}

function sectionTag(kind: TableRowKind): 'tbody' | 'tfoot' | 'thead' {
  if (kind === 'header') {
    return 'thead'
  }
  return kind === 'summary' ? 'tfoot' : 'tbody'
}

/**
 * 渲染表格 HTML：外层裁剪容器保证表格永不溢出定界框
 * （auto 高度禁止跨页时的裁剪、fixed 压缩模式的兜底都依赖它）。
 * 打印输出与画布预览共用，缩放经 pxPerMm 换算。
 */
export function renderTableHtml(
  props: TableProps,
  options: TableLayoutOptions,
  pxPerMm: number = PX_PER_MM,
): string {
  const layout: TableLayout = buildTableLayout(props, options)
  const totalWidthMm =
    layout.widthMm > 0 ? layout.widthMm : Math.max(0.1, options.elementWidthMm)

  const colgroup = `<colgroup>${layout.colWidthsMm
    .map((width) => {
      return `<col style="width:${((width / totalWidthMm) * 100).toFixed(3)}%" />`
    })
    .join('')}</colgroup>`

  // 行按 kind 顺序分组，thead/tbody/tfoot 各只输出一次
  const sections: string[] = []
  let currentKind: null | TableRowKind = null
  let rowsHtml = ''
  for (const row of layout.rows) {
    if (row.kind !== currentKind) {
      if (currentKind !== null) {
        sections.push(
          `<${sectionTag(currentKind)}>${rowsHtml}</${sectionTag(currentKind)}>`,
        )
      }
      currentKind = row.kind
      rowsHtml = ''
    }
    const cells = row.cells
      .map((cell) => {
        const style = cellStyleCss(props, cell, pxPerMm)
        const span =
          (cell.colSpan > 1 ? ` colspan="${cell.colSpan}"` : '') +
          (cell.rowSpan > 1 ? ` rowspan="${cell.rowSpan}"` : '')
        const tag = row.kind === 'header' ? 'th' : 'td'
        return `<${tag}${span} style="${styleToString(style)}">${escapeHtml(cell.text)}</${tag}>`
      })
      .join('')
    rowsHtml += `<tr style="height:${(row.heightMm * pxPerMm).toFixed(3)}px">${cells}</tr>`
  }
  if (currentKind !== null) {
    sections.push(
      `<${sectionTag(currentKind)}>${rowsHtml}</${sectionTag(currentKind)}>`,
    )
  }

  const tableStyle: Record<string, string> = {
    borderCollapse: 'collapse',
    // fixed 压缩模式撑满定界框；auto 模式按自然行高
    height:
      props.heightMode === 'fixed'
        ? `calc(100% - ${(resolveTableBorderHeightMm(props) * pxPerMm).toFixed(3)}px)`
        : 'auto',
    tableLayout: 'fixed',
    width: '100%',
  }

  const containerStyle = styleToString({
    background: isVisibleColor(props.background)
      ? props.background
      : 'transparent',
  })
  return `<div style="width:100%;height:100%;overflow:hidden;${containerStyle}"><table style="${styleToString(tableStyle)}">${colgroup}${sections.join('')}</table></div>`
}
