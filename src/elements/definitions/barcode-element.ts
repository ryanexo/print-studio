/**
 * 条形码元素：值 + 码制 + 外观。HTML 端输出内联 SVG（矢量），
 * PDF 端经 Canvas 光栅化，两端同参渲染，视觉一致。
 */

import { defineElement } from '@/core/element-registry'
import { renderBarcodeCanvas, renderBarcodeSvg } from '@/core/render/barcode'
import { pxToMm } from '@/core/units'
import type { InspectorSection } from '@/core/types'
import BarcodePreview from '../previews/barcode-preview.vue'

interface BarcodeProps {
  value: string
  format: string
  displayValue: boolean
  color: string
  background: string
  fontSize: number
  margin: number
}

const formatOptions = [
  { label: 'CODE128（通用）', value: 'CODE128' },
  { label: 'CODE39', value: 'CODE39' },
  { label: 'EAN-13（商品码）', value: 'EAN13' },
  { label: 'EAN-8', value: 'EAN8' },
  { label: 'UPC', value: 'UPC' },
  { label: 'ITF-14（物流码）', value: 'ITF14' },
  { label: 'ITF', value: 'ITF' },
  { label: 'MSI', value: 'MSI' },
  { label: 'Pharmacode', value: 'pharmacode' },
  { label: 'Codabar', value: 'codabar' },
]

const inspectorSections: InspectorSection[] = [
  {
    title: '条形码',
    fields: [
      { key: 'value', label: '编码内容', type: 'string', placeholder: '如 6901234567892，可绑定数据字段', bindable: true },
      { key: 'format', label: '码制', type: 'select', options: formatOptions },
      { key: 'displayValue', label: '显示数值', type: 'boolean' },
      { key: 'fontSize', label: '数值字号', type: 'number', min: 4, max: 40, step: 0.5, unit: 'pt', showIf: props => props.displayValue !== false },
      { key: 'margin', label: '静默区', type: 'number', min: 0, max: 5, step: 0.1, unit: 'mm' },
    ],
  },
  {
    title: '颜色',
    fields: [
      { key: 'color', label: '条码颜色', type: 'color' },
      { key: 'background', label: '背景色', type: 'color', help: '选择"无"表示透明背景' },
    ],
  },
]

export const barcodeElement = defineElement({
  type: 'barcode',
  label: '条形码',
  icon: 'barcode',
  order: 60,
  shortcut: 'b',
  defaultSize: { width: 50, height: 18 },
  createProps: () => ({
    value: '1234567890',
    format: 'CODE128',
    displayValue: true,
    color: '#111111',
    background: 'transparent',
    fontSize: 9,
    margin: 0.5,
  }),
  inspectorSections,
  previewComponent: BarcodePreview,
  toHtml(ctx) {
    const props = ctx.props as unknown as BarcodeProps
    const rendered = renderBarcodeSvg(props.value ?? '', {
      format: props.format ?? 'CODE128',
      displayValue: props.displayValue !== false,
      lineColor: props.color ?? '#111111',
      background: props.background ?? 'transparent',
      fontSize: props.fontSize ?? 9,
      margin: props.margin ?? 0.5,
    })
    if (!rendered) {
      return `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;border:0.2mm dashed #cc3333;color:#cc3333;font-size:8pt">无效条码</div>`
    }
    // 包含缩放：保持纵横比居中放入元素框
    const naturalWidthMm = rendered.width / (96 / 25.4)
    const naturalHeightMm = rendered.height / (96 / 25.4)
    const fit = Math.min(ctx.node.width / naturalWidthMm, ctx.node.height / naturalHeightMm)
    const widthMm = pxToMm(rendered.width) * fit
    const heightMm = pxToMm(rendered.height) * fit
    const svg = rendered.svg
      .replace(/width="[^"]*"/, `width="${widthMm.toFixed(2)}mm"`)
      .replace(/height="[^"]*"/, `height="${heightMm.toFixed(2)}mm"`)
      .replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"')
    const bg = !props.background || props.background === 'transparent' ? 'transparent' : props.background
    return `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;box-sizing:border-box;background:${bg}">${svg}</div>`
  },
  toPdf(ctx) {
    const props = ctx.props as unknown as BarcodeProps
    const rendered = renderBarcodeCanvas(props.value ?? '', {
      format: props.format ?? 'CODE128',
      displayValue: props.displayValue !== false,
      lineColor: props.color ?? '#111111',
      background: props.background ?? 'transparent',
      fontSize: props.fontSize ?? 9,
      margin: props.margin ?? 0.5,
    }, ctx.node.width * (96 / 25.4), ctx.node.height * (96 / 25.4), 3)
    if (!rendered) {
      ctx.draw.rect(ctx.node.x, ctx.node.y, ctx.node.width, ctx.node.height, {
        fill: '#fff5f5',
        stroke: '#cc3333',
        strokeWidthMm: 0.2,
      })
      return
    }
    ctx.pdf.addImage(rendered, 'PNG', ctx.node.x, ctx.node.y, ctx.node.width, ctx.node.height)
  },
})
