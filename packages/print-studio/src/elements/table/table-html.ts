/**
 * 表格 HTML 渲染：画布预览与 HTML 解析器共用同一份输出（所见即所得）。
 * 输入为布局引擎（table-layout）求值结果，输出 XHTML 片段——必须是合法的
 * 闭合标签（PDF 解析器会经 foreignObject 光栅化该片段）。
 *
 * 样式三级继承在此落地：单元格覆盖 > 列样式 > 表格默认。
 */

import type {
  TableLayout,
  TableLayoutCell,
  TableLayoutOptions,
  TableRowKind,
} from './table-layout'
import type { TableBorderStyle, TableProps } from './table-style'

import { escapeHtml, styleToString } from '../../core/render/html'
import { renderUnit } from '../../core/render/render-unit'
import { textWrapCss } from '../../core/render/text-wrap'
import { ptToPx, PX_PER_MM } from '../../core/units'
import {
  resolveTableCellStyle,
  TABLE_BLANK_CELL_FONT_SIZE_PT,
  TABLE_BLANK_CELL_PADDING_MM,
} from './table-cell-style'
import { createCellRect } from './table-geometry'
import { tableMediaHtml } from './table-media'
import {
  isVisibleColor,
  resolveTableBorderHeightMm,
  TABLE_LINE_HEIGHT,
} from './table-style'
import { reportTableCellFailure, tableCellKey } from './table-warning'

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
  const { paddingMm } = resolved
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
    lineHeight: String(TABLE_LINE_HEIGHT),
    overflow: 'hidden',
    padding: Array.isArray(paddingMm)
      ? paddingMm.map((value) => `${value * pxPerMm}px`).join(' ')
      : `${paddingMm * pxPerMm}px`,
    textAlign: resolved.align,
    verticalAlign: resolved.vAlign,
    ...textWrapCss(props.wrapMode, resolved.wrap),
  }
  if (isVisibleColor(resolved.background)) {
    style.background = resolved.background
  }
  if (!resolved.wrap) {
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
 *
 * @param pxPerMm - 每毫米对应的 CSS 像素数；画布缩放预览传入当前值。
 * @param mutedBodyRowsFrom - 自该源数据行索引起的表体行以半透明呈现
 * （容量预览中的空白容量行弱化显示）。
 */
export function renderTableLayoutHtml(
  props: TableProps,
  options: TableLayoutOptions,
  layout: TableLayout,
  pxPerMm: number = PX_PER_MM,
  mutedBodyRowsFrom?: number,
  measure = false,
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
  const cellRect = createCellRect(layout, { x: 0, y: 0 })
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
            let content = escapeHtml(cell.text)
            const empty =
              row.kind === 'body' &&
              !cell.column.rowNumber &&
              ((options.rows ?? props.rows)[cell.sourceRowIndex]?.[cell.col] ??
                '') === ''
            if (
              options.settingsPreview === 'wireframe' &&
              row.kind === 'body' &&
              !empty
            ) {
              content = cell.column.bind ? escapeHtml(cell.column.bind) : '•'
            } else if (
              cell.media &&
              !cell.blank &&
              options.settingsPreview !== 'wireframe'
            ) {
              style.position = 'relative'
              const media = cell.media
              content = renderUnit(
                () =>
                  tableMediaHtml(
                    cell,
                    media,
                    cellRect(cell),
                    resolveTableCellStyle(props, cell),
                    pxPerMm,
                    measure,
                    options,
                  ),
                (error) =>
                  reportTableCellFailure(cell, error, options.onWarning),
                () => '',
              )
            }
            const context =
              cell.media && !measure
                ? ` data-print-resource-context="${tableCellKey(cell)}"`
                : ''
            const marker =
              options.settingsPreview && empty
                ? ' data-settings-empty="true"'
                : ''
            return `<${tag}${span}${context}${marker} style="${styleToString(style)}">${content}</${tag}>`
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
    const muted =
      row.kind === 'body' &&
      mutedBodyRowsFrom !== undefined &&
      row.sourceRowIndex >= mutedBodyRowsFrom
    const style: Record<string, string> = {
      height: `${(row.heightMm * pxPerMm).toFixed(3)}px`,
    }
    if (muted) {
      style.opacity = '0.35'
    }
    const region = options.settingsPreview
      ? ` data-settings-row="${row.kind}"`
      : ''
    rowsHtml += `<tr${region} style="${styleToString(style)}">${cells}</tr>`
  }
  if (currentKind !== null) {
    sections.push(
      `<${sectionTag(currentKind, props.summary?.position === 'top')}>${rowsHtml}</${sectionTag(currentKind, props.summary?.position === 'top')}>`,
    )
  }

  const tableStyle: Record<string, string> = {
    background: isVisibleColor(props.background)
      ? props.background
      : 'transparent',
    borderCollapse: 'collapse',
    borderSpacing: '0',
    boxSizing: 'border-box',
    // fixed 压缩模式撑满定界框；auto 模式按自然行高
    height:
      props.heightMode === 'fixed'
        ? `calc(100% - ${(resolveTableBorderHeightMm(props) * pxPerMm).toFixed(3)}px)`
        : 'auto',
    tableLayout: 'fixed',
    width:
      Math.abs(totalWidthMm - options.elementWidthMm) < 0.001
        ? '100%'
        : `${(totalWidthMm * pxPerMm).toFixed(3)}px`,
  }

  return `<div style="width:100%;height:100%;overflow:hidden"><table style="${styleToString(tableStyle)}">${colgroup}${sections.join('')}</table></div>`
}
