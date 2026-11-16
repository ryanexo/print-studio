/**
 * 表格 HTML 渲染：画布预览与 HTML 解析器共用同一份输出（所见即所得）。
 * 输入为布局引擎（table-layout）求值结果，输出 XHTML 片段——必须是合法的
 * 闭合标签（PDF 解析器会经 foreignObject 光栅化该片段）。
 *
 * 样式三级继承在此落地：单元格覆盖 > 列样式 > 表格默认。
 */

import { styleToString } from '@/core/render/html'
import { renderUnit } from '@/core/render/render-unit'
import { renderRichTextLayoutHtml } from '@/core/render/rich-text-layout'
import { ptToPx, PX_PER_MM } from '@/core/units'

import type {
  TableLayout,
  TableLayoutCell,
  TableLayoutOptions,
  TableRowKind,
} from './table-layout'
import type { TableBorderStyle, TableProps } from './table-style'

import {
  resolveTableCellStyle,
  TABLE_BLANK_CELL_FONT_SIZE_PT,
  TABLE_BLANK_CELL_PADDING_MM,
} from './table-cell-style'
import { layoutTableCellText } from './table-rich-text'
import { isVisibleColor, resolveTableBorderHeightMm } from './table-style'
import { reportTableCellFailure } from './table-warning'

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

function cellStyleCss(
  props: TableProps,
  cell: TableLayoutCell,
  pxPerMm: number,
): Record<string, string> {
  const resolved = resolveTableCellStyle(props, cell)
  const style: Record<string, string> = {
    borderBottom: borderCss('bottom', cell.edges.bottom, pxPerMm),
    borderLeft: borderCss('left', cell.edges.left, pxPerMm),
    borderRight: borderCss('right', cell.edges.right, pxPerMm),
    borderTop: borderCss('top', cell.edges.top, pxPerMm),
    boxSizing: 'border-box',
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
  if (isVisibleColor(resolved.background)) {
    style.background = resolved.background
  }
  if (resolved.wrap) {
    style.wordBreak = 'break-word'
  } else {
    style.whiteSpace = 'nowrap'
    style.textOverflow = 'ellipsis'
  }
  return style
}

function sectionTag(
  kind: TableRowKind,
  summaryTop: boolean,
): 'tbody' | 'tfoot' | 'thead' {
  if (kind === 'header') {
    return 'thead'
  }
  return kind === 'summary' && !summaryTop ? 'tfoot' : 'tbody'
}

/**
 * 渲染表格 HTML：外层裁剪容器保证表格永不溢出定界框
 * （auto 高度禁止跨页时的裁剪、fixed 压缩模式的兜底都依赖它）。
 * 打印输出与画布预览共用，缩放经 pxPerMm 换算。
 */
export function renderTableLayoutHtml(
  props: TableProps,
  options: TableLayoutOptions,
  layout: TableLayout,
  pxPerMm: number = PX_PER_MM,
): string {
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
          `<${sectionTag(currentKind, props.summary?.position === 'top')}>${rowsHtml}</${sectionTag(currentKind, props.summary?.position === 'top')}>`,
        )
      }
      currentKind = row.kind
      rowsHtml = ''
    }
    const cells = row.cells
      .map((cell) => {
        const span =
          (cell.colSpan > 1 ? ` colspan="${cell.colSpan}"` : '') +
          (cell.rowSpan > 1 ? ` rowspan="${cell.rowSpan}"` : '')
        const tag = row.kind === 'header' ? 'th' : 'td'
        return renderUnit(
          () => {
            const style = cellStyleCss(props, cell, pxPerMm)
            const width = layout.colWidthsMm
              .slice(cell.col, cell.col + cell.colSpan)
              .reduce((sum, value) => sum + value, 0)
            const content =
              props.richText && cell.text
                ? renderRichTextLayoutHtml(
                    layoutTableCellText(props, cell, width),
                    pxPerMm,
                  )
                : escapeHtml(cell.text)
            return `<${tag}${span} style="${styleToString(style)}">${content}</${tag}>`
          },
          (error) => reportTableCellFailure(cell, error, options.onWarning),
          () => {
            cell.blank = true
            cell.text = ''
            return `<${tag}${span} style="padding:${TABLE_BLANK_CELL_PADDING_MM}mm;font-size:${TABLE_BLANK_CELL_FONT_SIZE_PT}pt"></${tag}>`
          },
        )
      })
      .join('')
    rowsHtml += `<tr style="height:${(row.heightMm * pxPerMm).toFixed(3)}px">${cells}</tr>`
  }
  if (currentKind !== null) {
    sections.push(
      `<${sectionTag(currentKind, props.summary?.position === 'top')}>${rowsHtml}</${sectionTag(currentKind, props.summary?.position === 'top')}>`,
    )
  }

  const tableStyle: Record<string, string> = {
    borderCollapse: 'collapse',
    borderSpacing: '0',
    boxSizing: 'border-box',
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
