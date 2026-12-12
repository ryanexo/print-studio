import type { InspectorSection } from '../../core/types'
import type { BarcodeProps } from '../shared/media-appearance'

import { defineElement } from '../../core/element-registry'
/**
 * 条形码元素：值 + 码制 + 外观。HTML 端输出内联 SVG（矢量），
 * PDF 端使用条纹路径与原生码值文本。
 */
import {
  drawBarcodeLayout,
  layoutBarcode,
  renderBarcodeSvg,
} from '../../core/render/barcode'
import { escapeHtml } from '../../core/render/html'
import { trans } from '../../locales/runtime'
import { barcodeFormatOptions } from '../shared/barcode-formats'
import { FONT_SIZE_PRESETS } from '../shared/font-size-presets'
import { barcodeOptions } from '../shared/media-appearance'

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
        options: barcodeFormatOptions,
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
        numberPresets: FONT_SIZE_PRESETS,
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
    panel: { primary: ['value'] },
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
    await drawBarcodeLayout(ctx.draw, layout, ctx.node, options)
  },
  type: 'barcode',
})
