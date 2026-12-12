import type { InspectorSection } from '../../core/types'
/**
 * 二维码元素：内容 + 纠错级别 + 配色。HTML 端输出 PNG dataURL（img），
 * PDF 端将同一编码矩阵绘制为矢量路径。
 */
import type { QrCodeProps } from '../shared/media-appearance'

import { defineElement } from '../../core/element-registry'
import { escapeHtml } from '../../core/render/html'
import {
  DEFAULT_QR_MARGIN,
  layoutQrCode,
  qrCanvasToDataUrl,
  renderQrCanvas,
} from '../../core/render/qrcode'
import { trans } from '../../locales/runtime'
import { drawQrDecoration, qrOptions } from '../shared/media-appearance'
import { getQrCodeFeedback, setQrCodeContent } from '../shared/qrcode-inspector'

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
        feedback(node) {
          const { error, help } = getQrCodeFeedback(node)
          return { error, help }
        },
        key: 'value',
        get label() {
          return trans('elements.qrcodeElement.contentLabel')
        },
        get placeholder() {
          return trans('elements.qrcodeElement.contentPlaceholder')
        },
        type: 'textarea',
        value: {
          get(node) {
            return node.props.value
          },
          set(node, value) {
            return setQrCodeContent(node, 'value', value)
          },
        },
      },
      {
        advanced: true,
        key: 'level',
        get label() {
          return trans('elements.qrcodeElement.correctionLevelLabel')
        },
        options: levelOptions,
        type: 'select',
        value: {
          get(node) {
            return node.props.level
          },
          set(node, value) {
            return setQrCodeContent(node, 'level', value)
          },
        },
      },
      {
        advanced: true,
        feedback: getQrCodeFeedback,
        get help() {
          return trans('elements.qrcodeElement.versionHelp')
        },
        key: 'version',
        get label() {
          return trans('elements.qrcodeElement.versionLabel')
        },
        max: 40,
        min: 0,
        step: 1,
        type: 'number',
        get unit() {
          return trans('elements.qrcodeElement.versionUnit')
        },
      },
      {
        advanced: true,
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
    panel: { primary: ['value'] },
    get title() {
      return trans('elements.qrcodeElement.qrCodeSection')
    },
  },
  {
    fields: [
      {
        advanced: true,
        bindable: true,
        get help() {
          return trans('elements.qrcodeElement.logoHelp')
        },
        key: 'logo',
        get label() {
          return trans('elements.qrcodeElement.logoLabel')
        },
        type: 'image',
      },
      {
        advanced: true,
        key: 'logoSize',
        get label() {
          return trans('elements.qrcodeElement.logoSizeLabel')
        },
        max: 30,
        min: 10,
        step: 1,
        type: 'number',
        unit: '%',
      },
      {
        advanced: true,
        key: 'borderColor',
        get label() {
          return trans('elements.qrcodeElement.borderColorLabel')
        },
        type: 'color',
      },
      {
        advanced: true,
        key: 'borderWidth',
        get label() {
          return trans('elements.qrcodeElement.borderWidthLabel')
        },
        max: 10,
        min: 0,
        step: 0.1,
        type: 'number',
        get unit() {
          return trans('elements.qrcodeElement.borderUnit')
        },
      },
      {
        batchEditable: true,
        key: 'color',
        get label() {
          return trans('elements.qrcodeElement.dotColorLabel')
        },
        type: 'color',
      },
      {
        batchEditable: true,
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

/**
 * 二维码元素定义（type `qrcode`）：内容 + 纠错级别（L / M / Q / H）+ 版本 +
 * 配色 + 边框与中心 Logo；固定 1:1 宽高比，HTML 与 PDF 端共用同一 Canvas
 * 渲染结果；属性面板对内容容量与版本提供实时校验反馈。
 */
export const qrcodeElement = defineElement({
  aspectRatio: 1,
  createProps: () => {
    return {
      background: '#ffffff',
      borderColor: 'transparent',
      borderWidth: 0,
      color: '#111111',
      level: 'M',
      logo: '',
      logoSize: 20,
      margin: DEFAULT_QR_MARGIN,
      value: 'https://example.com',
      version: 0,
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
    const canvas = renderQrCanvas(qrOptions(props, props.value ?? ''), sizePx)
    if (!canvas) {
      return `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;border:0.2mm dashed #cc3333;color:#cc3333;font-size:8pt">${escapeHtml(trans('elements.qrcodeElement.invalidContent'))}</div>`
    }
    const border =
      props.borderWidth > 0 && props.borderColor !== 'transparent'
        ? `<div style="position:absolute;inset:0;border:${props.borderWidth}mm solid ${props.borderColor};box-sizing:border-box;pointer-events:none"></div>`
        : ''
    const logoSize = Math.max(10, Math.min(30, props.logoSize ?? 20))
    const logoOffset = (100 - logoSize) / 2
    const logo = props.logo
      ? `<img src="${escapeHtml(props.logo)}" style="position:absolute;left:${logoOffset}%;top:${logoOffset}%;width:${logoSize}%;height:${logoSize}%;object-fit:contain;background:${props.background ?? '#ffffff'}" />`
      : ''
    return `<div style="position:relative;width:100%;height:100%;display:flex;align-items:center;justify-content:center"><img src="${qrCanvasToDataUrl(canvas)}" style="width:100%;height:100%;object-fit:contain;display:block" />${logo}${border}</div>`
  },
  toolOptions: ['level', 'margin', 'color', 'background'],
  async toPdf(ctx) {
    const props = ctx.props as unknown as QrCodeProps
    const sizeMm = Math.min(ctx.node.width, ctx.node.height)
    const offsetX = ctx.node.x + (ctx.node.width - sizeMm) / 2
    const offsetY = ctx.node.y + (ctx.node.height - sizeMm) / 2
    const background = props.background ?? '#ffffff'
    const color = props.color ?? '#111111'
    const modules = layoutQrCode(qrOptions(props, props.value ?? ''), {
      height: sizeMm,
      width: sizeMm,
      x: offsetX,
      y: offsetY,
    })
    if (!modules) {
      ctx.draw.rect(ctx.node.x, ctx.node.y, ctx.node.width, ctx.node.height, {
        fill: '#fff5f5',
        stroke: '#cc3333',
        strokeWidthMm: 0.2,
      })
      return
    }
    ctx.draw.rect(offsetX, offsetY, sizeMm, sizeMm, { fill: background })
    ctx.draw.fillRects(modules, color)
    await drawQrDecoration(ctx, props, {
      height: sizeMm,
      width: sizeMm,
      x: offsetX,
      y: offsetY,
    })
  },
  type: 'qrcode',
})
