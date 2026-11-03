/**
 * 二维码元素：内容 + 纠错级别 + 配色。HTML 端输出 PNG dataURL（img），
 * PDF 端直接把同一 Canvas 加入 PDF，视觉完全一致。
 */

import { defineElement } from '@/core/element-registry'
import { qrCanvasToDataUrl, renderQrCanvas } from '@/core/render/qrcode'
import type { InspectorSection } from '@/core/types'
import QrcodePreview from '../previews/qrcode-preview.vue'

interface QrCodeProps {
  value: string
  level: 'L' | 'M' | 'Q' | 'H'
  color: string
  background: string
  margin: number
}

const levelOptions = [
  { label: 'L（7%，容量大）', value: 'L' },
  { label: 'M（15%，常用）', value: 'M' },
  { label: 'Q（25%）', value: 'Q' },
  { label: 'H（30%，最可靠）', value: 'H' },
]

const inspectorSections: InspectorSection[] = [
  {
    title: '二维码',
    fields: [
      { key: 'value', label: '编码内容', type: 'textarea', placeholder: 'URL 或任意文本，可绑定数据字段', bindable: true },
      { key: 'level', label: '纠错级别', type: 'select', options: levelOptions },
      { key: 'margin', label: '静默区', type: 'number', min: 0, max: 6, step: 1, unit: '模块' },
    ],
  },
  {
    title: '颜色',
    fields: [
      { key: 'color', label: '码点颜色', type: 'color' },
      { key: 'background', label: '背景色', type: 'color' },
    ],
  },
]

export const qrcodeElement = defineElement({
  type: 'qrcode',
  label: '二维码',
  icon: 'qrcode',
  order: 70,
  shortcut: 'q',
  defaultSize: { width: 24, height: 24 },
  createProps: () => ({
    value: 'https://example.com',
    level: 'M',
    color: '#111111',
    background: '#ffffff',
    margin: 1,
  }),
  inspectorSections,
  previewComponent: QrcodePreview,
  toHtml(ctx) {
    const props = ctx.props as unknown as QrCodeProps
    const sizePx = Math.min(ctx.node.width, ctx.node.height) * (96 / 25.4)
    const canvas = renderQrCanvas({
      value: props.value ?? '',
      level: props.level ?? 'M',
      color: props.color ?? '#111111',
      background: props.background ?? '#ffffff',
      margin: props.margin ?? 1,
    }, sizePx)
    if (!canvas) {
      return `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;border:0.2mm dashed #cc3333;color:#cc3333;font-size:8pt">无效内容</div>`
    }
    return `<img src="${qrCanvasToDataUrl(canvas)}" style="width:100%;height:100%;object-fit:contain;display:block" />`
  },
  toPdf(ctx) {
    const props = ctx.props as unknown as QrCodeProps
    const sizePx = Math.min(ctx.node.width, ctx.node.height) * (96 / 25.4)
    const canvas = renderQrCanvas({
      value: props.value ?? '',
      level: props.level ?? 'M',
      color: props.color ?? '#111111',
      background: props.background ?? '#ffffff',
      margin: props.margin ?? 1,
    }, sizePx)
    if (!canvas) {
      ctx.draw.rect(ctx.node.x, ctx.node.y, ctx.node.width, ctx.node.height, {
        fill: '#fff5f5',
        stroke: '#cc3333',
        strokeWidthMm: 0.2,
      })
      return
    }
    // 码图恒为正方形，与 HTML 端 object-fit:contain 对齐：
    // 在元素盒内等比取 min(宽, 高) 居中绘制，避免非正方形元素把码拉伸到不可扫
    const sizeMm = Math.min(ctx.node.width, ctx.node.height)
    const offsetX = ctx.node.x + (ctx.node.width - sizeMm) / 2
    const offsetY = ctx.node.y + (ctx.node.height - sizeMm) / 2
    ctx.pdf.addImage(canvas, 'PNG', offsetX, offsetY, sizeMm, sizeMm)
  },
})
