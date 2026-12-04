import type { BarcodeOptions } from '../../core/render/barcode'
import type { InspectorSection } from '../../core/types'
/**
 * 条形码元素：值 + 码制 + 外观。HTML 端输出内联 SVG（矢量），
 * PDF 端使用条纹路径与原生码值文本。
 */

import { defineElement } from '../../core/element-registry'
import { layoutBarcode, renderBarcodeSvg } from '../../core/render/barcode'
import { escapeHtml } from '../../core/render/html'
import { mmToPt } from '../../core/units'
import { trans } from '../../locales/runtime'

/**
 * 条形码元素属性：定义编码内容、码制、配色及下方可读文本样式。
 *
 * @example
 * ```ts
 * const props: BarcodeProps = {
 *   background: 'transparent',
 *   color: '#111111',
 *   displayValue: true,
 *   fontSize: 9,
 *   format: 'CODE128',
 *   margin: 0.5,
 *   value: '1234567890',
 * }
 * ```
 */
interface BarcodeProps {
  /** 背景颜色（CSS 颜色字符串）；默认为 `'transparent'`。 */
  background: string
  /** 条码线条与值文本颜色（CSS 颜色字符串）；默认为 `'#111111'`。 */
  color: string
  /** 是否在条形码下方显示可读文本；默认为 `true`。 */
  displayValue: boolean
  /** 下方可读文本字号，单位 pt，取值范围 `4`–`40`；默认为 `9`。 */
  fontSize: number
  /** 条形码码制，支持 `CODE128`、`CODE39`、`EAN13`、`EAN8`、`UPC`、`ITF14`、`ITF`、`MSI`、`pharmacode`、`codabar`；默认为 `'CODE128'`。 */
  format: string
  /** 静区留白宽度，单位 mm，取值范围 `0`–`5`；默认为 `0.5`。 */
  margin: number
  /** 条形码编码内容，支持绑定表达式；默认为 `'1234567890'`。 */
  value: string
}

const formatOptions = [
  {
    get label() {
      return trans('elements.barcodeElement.code128Format')
    },
    value: 'CODE128',
  },
  {
    get label() {
      return trans('elements.barcodeElement.code39Format')
    },
    value: 'CODE39',
  },
  {
    get label() {
      return trans('elements.barcodeElement.ean13Format')
    },
    value: 'EAN13',
  },
  {
    get label() {
      return trans('elements.barcodeElement.ean8Format')
    },
    value: 'EAN8',
  },
  {
    get label() {
      return trans('elements.barcodeElement.upcFormat')
    },
    value: 'UPC',
  },
  {
    get label() {
      return trans('elements.barcodeElement.itf14Format')
    },
    value: 'ITF14',
  },
  {
    get label() {
      return trans('elements.barcodeElement.itfFormat')
    },
    value: 'ITF',
  },
  {
    get label() {
      return trans('elements.barcodeElement.msiFormat')
    },
    value: 'MSI',
  },
  {
    get label() {
      return trans('elements.barcodeElement.pharmacodeFormat')
    },
    value: 'pharmacode',
  },
  {
    get label() {
      return trans('elements.barcodeElement.codabarFormat')
    },
    value: 'codabar',
  },
]

const inspectorSections: InspectorSection[] = [
  {
    fields: [
      {
        binding: { appendable: true },
        key: 'value',
        get label() {
          return trans('elements.barcodeElement.contentLabel')
        },
        get placeholder() {
          return trans('elements.barcodeElement.contentPlaceholder')
        },
        type: 'string',
      },
      {
        key: 'format',
        get label() {
          return trans('elements.barcodeElement.formatLabel')
        },
        options: formatOptions,
        type: 'select',
      },
      {
        key: 'displayValue',
        get label() {
          return trans('elements.barcodeElement.displayValueLabel')
        },
        type: 'boolean',
      },
      {
        advanced: true,
        batchEditable: true,
        key: 'fontSize',
        get label() {
          return trans('elements.barcodeElement.valueFontSizeLabel')
        },
        max: 40,
        min: 4,
        showIf: (props) => props.displayValue !== false,
        step: 0.5,
        type: 'number',
        get unit() {
          return trans('elements.barcodeElement.fontSizeUnit')
        },
      },
      {
        advanced: true,
        key: 'margin',
        get label() {
          return trans('elements.barcodeElement.quietZoneLabel')
        },
        max: 5,
        min: 0,
        step: 0.1,
        type: 'number',
        get unit() {
          return trans('elements.barcodeElement.distanceUnit')
        },
      },
    ],
    get title() {
      return trans('elements.barcodeElement.barcodeSection')
    },
  },
  {
    fields: [
      {
        batchEditable: true,
        key: 'color',
        get label() {
          return trans('elements.barcodeElement.barColorLabel')
        },
        type: 'color',
      },
      {
        batchEditable: true,
        get help() {
          return trans('elements.barcodeElement.transparentBackgroundHint')
        },
        key: 'background',
        get label() {
          return trans('elements.barcodeElement.backgroundColorLabel')
        },
        type: 'color',
      },
    ],
    get title() {
      return trans('elements.barcodeElement.colorSection')
    },
  },
]

/** 读取 HTML 与 PDF 共用的条码渲染参数。 */
function barcodeOptions(props: BarcodeProps): BarcodeOptions {
  return {
    background: props.background ?? 'transparent',
    displayValue: props.displayValue !== false,
    fontSize: props.fontSize ?? 9,
    format: props.format ?? 'CODE128',
    lineColor: props.color ?? '#111111',
    margin: props.margin ?? 0.5,
  }
}

/**
 * 条形码元素定义（type `barcode`）：内容值 + 码制（CODE128 / EAN13 等 10 种）+
 * 配色；HTML 端输出矢量 SVG，PDF 端输出原生矢量条纹与码值文本；
 * 内容无法按当前码制编码时输出占位提示。
 */
export const barcodeElement = defineElement({
  createProps: () => {
    return {
      background: 'transparent',
      color: '#111111',
      displayValue: true,
      fontSize: 9,
      format: 'CODE128',
      margin: 0.5,
      value: '1234567890',
    }
  },
  defaultSize: { height: 18, width: 50 },
  icon: 'barcode',
  inspectorSections,
  get label() {
    return trans('elements.barcodeElement.barcodeSection')
  },
  order: 60,
  shortcut: 'b',
  toHtml(ctx) {
    const props = ctx.props as unknown as BarcodeProps
    const options = barcodeOptions(props)
    const rendered = renderBarcodeSvg(props.value ?? '', options)
    if (!rendered) {
      return `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;border:0.2mm dashed #cc3333;color:#cc3333;font-size:8pt">${escapeHtml(trans('elements.barcodeElement.invalidBarcode'))}</div>`
    }
    // 包含缩放：保持纵横比居中放入元素框
    const fit = Math.min(
      ctx.node.width / rendered.width,
      ctx.node.height / rendered.height,
    )
    const widthMm = rendered.width * fit
    const heightMm = rendered.height * fit
    const svg = rendered.svg
      .replace(/width="[^"]*"/, `width="${widthMm.toFixed(2)}mm"`)
      .replace(/height="[^"]*"/, `height="${heightMm.toFixed(2)}mm"`)
      .replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"')
    return `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;box-sizing:border-box;background:${options.background}">${svg}</div>`
  },
  toolOptions: ['format', 'displayValue', 'fontSize', 'color', 'background'],
  async toPdf(ctx) {
    const props = ctx.props as unknown as BarcodeProps
    const options = barcodeOptions(props)
    const layout = layoutBarcode(props.value ?? '', options)
    if (!layout) {
      ctx.draw.rect(ctx.node.x, ctx.node.y, ctx.node.width, ctx.node.height, {
        fill: '#fff5f5',
        stroke: '#cc3333',
        strokeWidthMm: 0.2,
      })
      return
    }
    const scale = Math.min(
      ctx.node.width / layout.width,
      ctx.node.height / layout.height,
    )
    const left = ctx.node.x + (ctx.node.width - layout.width * scale) / 2
    const top = ctx.node.y + (ctx.node.height - layout.height * scale) / 2
    ctx.draw.rect(ctx.node.x, ctx.node.y, ctx.node.width, ctx.node.height, {
      fill: options.background,
    })
    const bars = layout.bars.map(({ height, width, x, y }) => {
      return {
        height: height * scale,
        width: width * scale,
        x: left + x * scale,
        y: top + y * scale,
      }
    })
    ctx.draw.fillRects(bars, options.lineColor)
    for (const label of layout.labels) {
      await ctx.draw.codeLabel({
        align: label.align,
        color: options.lineColor,
        fontSizePt: mmToPt(label.fontSize * scale),
        text: label.text,
        x: left + label.x * scale,
        y: top + label.y * scale,
      })
    }
  },
  type: 'barcode',
})
