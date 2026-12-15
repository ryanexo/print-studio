import type { HtmlElementContext } from '../../core/element-registry'
import type { InspectorSection } from '../../core/types'

import {
  containsExpression,
  elementWarningSource,
  scopedWarning,
} from '../../core/data-context'
import { defineElement } from '../../core/element-registry'
import { drawBarcodeLayout, renderBarcodeSvg } from '../../core/render/barcode'
import { trans } from '../../locales/runtime'
import { barcodeFormatOptions } from '../shared/barcode-formats'
import { FONT_SIZE_PRESETS } from '../shared/font-size-presets'
import {
  barcodeDefaults,
  drawInvalidCode,
  invalidCodeHtml,
  prepareBarcode,
} from '../shared/media-appearance'

/** 解析输出阶段使用已求值内容，按元素标识上报非阻断尺寸提示。 */
function outputBarcode({ node, onWarning, props }: HtmlElementContext) {
  const barcode = prepareBarcode(props, node)
  for (const message of barcode.layout?.warnings ?? []) {
    onWarning?.(scopedWarning(elementWarningSource(node), message))
  }
  return barcode
}

const inspectorSections: InspectorSection[] = [
  {
    fields: [
      {
        binding: { appendable: true },
        feedback(node) {
          if (containsExpression(node.props.value)) {
            return { help: trans('elements.barcodeElement.boundSizeHelp') }
          }
          const { layout } = prepareBarcode(node.props, node)
          return { help: layout?.warnings.join(' ') || undefined }
        },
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
      ...barcodeDefaults,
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
    const { layout, options } = outputBarcode(ctx)
    if (!layout) {
      return invalidCodeHtml(trans('elements.barcodeElement.invalidBarcode'))
    }
    return renderBarcodeSvg(layout, options)
  },
  toolOptions: ['format', 'displayValue', 'fontSize', 'color', 'background'],
  async toPdf(ctx) {
    const { layout, options } = outputBarcode(ctx)
    if (!layout) {
      drawInvalidCode(ctx)
      return
    }
    await drawBarcodeLayout(ctx.draw, layout, ctx.node, options)
  },
  type: 'barcode',
})
