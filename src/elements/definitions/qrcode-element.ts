import type { InspectorSection } from '@/core/types'
/**
 * 二维码元素：内容 + 纠错级别 + 配色。HTML 端输出 PNG dataURL（img），
 * PDF 端直接把同一 Canvas 加入 PDF，视觉完全一致。
 */

import { defineElement } from '@/core/element-registry'
import { escapeHtml } from '@/core/render/html'
import { qrCanvasToDataUrl, renderQrCanvas } from '@/core/render/qrcode'
import { trans } from '@/locales/runtime'

interface QrCodeProps {
  background: string
  color: string
  level: 'H' | 'L' | 'M' | 'Q'
  margin: number
  value: string
}

const levelOptions = [
  {
    get label() {
      return trans('elements.qrcodeElement.lowCorrectionOption')
    },
    value: 'L',
  },
  {
    get label() {
      return trans('elements.qrcodeElement.mediumCorrectionOption')
    },
    value: 'M',
  },
  {
    get label() {
      return trans('elements.qrcodeElement.quartileCorrectionOption')
    },
    value: 'Q',
  },
  {
    get label() {
      return trans('elements.qrcodeElement.highCorrectionOption')
    },
    value: 'H',
  },
]

const inspectorSections: InspectorSection[] = [
  {
    fields: [
      {
        binding: { appendable: true },
        key: 'value',
        get label() {
          return trans('elements.qrcodeElement.contentLabel')
        },
        get placeholder() {
          return trans('elements.qrcodeElement.contentPlaceholder')
        },
        type: 'textarea',
      },
      {
        key: 'level',
        get label() {
          return trans('elements.qrcodeElement.correctionLevelLabel')
        },
        options: levelOptions,
        type: 'select',
      },
      {
        key: 'margin',
        get label() {
          return trans('elements.qrcodeElement.quietZoneLabel')
        },
        max: 6,
        min: 0,
        step: 1,
        type: 'number',
        get unit() {
          return trans('elements.qrcodeElement.moduleUnit')
        },
      },
    ],
    get title() {
      return trans('elements.qrcodeElement.qrCodeSection')
    },
  },
  {
    fields: [
      {
        key: 'color',
        get label() {
          return trans('elements.qrcodeElement.dotColorLabel')
        },
        type: 'color',
      },
      {
        key: 'background',
        get label() {
          return trans('elements.qrcodeElement.backgroundColorLabel')
        },
        type: 'color',
      },
    ],
    get title() {
      return trans('elements.qrcodeElement.colorSection')
    },
  },
]

export const qrcodeElement = defineElement({
  createProps: () => {
    return {
      background: '#ffffff',
      color: '#111111',
      level: 'M',
      margin: 1,
      value: 'https://example.com',
    }
  },
  defaultSize: { height: 24, width: 24 },
  icon: 'qrcode',
  inspectorSections,
  get label() {
    return trans('elements.qrcodeElement.qrCodeSection')
  },
  order: 70,
  shortcut: 'q',
  toHtml(ctx) {
    const props = ctx.props as unknown as QrCodeProps
    const sizePx = Math.min(ctx.node.width, ctx.node.height) * (96 / 25.4)
    const canvas = renderQrCanvas(
      {
        background: props.background ?? '#ffffff',
        color: props.color ?? '#111111',
        level: props.level ?? 'M',
        margin: props.margin ?? 1,
        value: props.value ?? '',
      },
      sizePx,
    )
    if (!canvas) {
      return `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;border:0.2mm dashed #cc3333;color:#cc3333;font-size:8pt">${escapeHtml(trans('elements.qrcodeElement.invalidContent'))}</div>`
    }
    return `<img src="${qrCanvasToDataUrl(canvas)}" style="width:100%;height:100%;object-fit:contain;display:block" />`
  },
  toPdf(ctx) {
    const props = ctx.props as unknown as QrCodeProps
    const sizePx = Math.min(ctx.node.width, ctx.node.height) * (96 / 25.4)
    const canvas = renderQrCanvas(
      {
        background: props.background ?? '#ffffff',
        color: props.color ?? '#111111',
        level: props.level ?? 'M',
        margin: props.margin ?? 1,
        value: props.value ?? '',
      },
      sizePx,
    )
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
  type: 'qrcode',
})
