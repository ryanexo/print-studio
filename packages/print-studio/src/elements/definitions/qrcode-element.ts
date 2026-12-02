import type { InspectorSection } from '../../core/types'
/**
 * 二维码元素：内容 + 纠错级别 + 配色。HTML 端输出 PNG dataURL（img），
 * PDF 端直接把同一 Canvas 加入 PDF，视觉完全一致。
 */

import { defineElement } from '../../core/element-registry'
import { escapeHtml } from '../../core/render/html'
import { imageToDataUrl, loadImageElement } from '../../core/render/image'
import { qrCanvasToDataUrl, renderQrCanvas } from '../../core/render/qrcode'
import { trans } from '../../locales/runtime'
import { getQrCodeFeedback, setQrCodeContent } from '../shared/qrcode-inspector'

/**
 * 二维码元素属性：定义编码内容、纠错级别、版本、配色、外框与中心 Logo。
 *
 * @example
 * ```ts
 * const props: QrCodeProps = {
 *   background: '#ffffff',
 *   borderColor: 'transparent',
 *   borderWidth: 0,
 *   color: '#111111',
 *   level: 'M',
 *   logo: '',
 *   logoSize: 20,
 *   margin: 1,
 *   value: 'https://example.com',
 *   version: 0,
 * }
 * ```
 */
interface QrCodeProps {
  /** 背景颜色（CSS 颜色字符串）；默认为 `'#ffffff'`。 */
  background: string
  /** 外框边框颜色（CSS 颜色字符串）；默认为 `'transparent'`，为透明或 `borderWidth <= 0` 时不绘制边框。 */
  borderColor: string
  /** 外框边框宽度，单位 mm，取值范围 `0`–`10`；默认为 `0`。 */
  borderWidth: number
  /** 二维码码点前景色（CSS 颜色字符串）；默认为 `'#111111'`。 */
  color: string
  /** 纠错级别：`'L'`（约 7%）、`'M'`（约 15%）、`'Q'`（约 25%）、`'H'`（约 30%）；默认为 `'M'`。 */
  level: 'H' | 'L' | 'M' | 'Q'
  /** 中心 Logo 图片地址（URL 或 Data URL），支持数据绑定；空串时不绘制 Logo。 */
  logo: string
  /** 中心 Logo 占二维码边长的百分比，取值范围 `10`–`30`（%）；默认为 `20`。 */
  logoSize: number
  /** 静区留白宽度，单位为模块数，取值范围 `0`–`6`；默认为 `1`。 */
  margin: number
  /** 二维码编码内容，支持绑定表达式；默认为 `'https://example.com'`。 */
  value: string
  /** 二维码版本号，取值范围 `0`–`40`；`0` 表示根据内容与纠错级别自动选择最小版本。 */
  version: number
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
      margin: 1,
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
    const canvas = renderQrCanvas(
      {
        background: props.background ?? '#ffffff',
        color: props.color ?? '#111111',
        level: props.level ?? 'M',
        margin: props.margin ?? 1,
        value: props.value ?? '',
        version: props.version || undefined,
      },
      sizePx,
    )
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
    const sizePx = Math.min(ctx.node.width, ctx.node.height) * (96 / 25.4)
    const canvas = renderQrCanvas(
      {
        background: props.background ?? '#ffffff',
        color: props.color ?? '#111111',
        level: props.level ?? 'M',
        margin: props.margin ?? 1,
        value: props.value ?? '',
        version: props.version || undefined,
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
    await ctx.draw.image(canvas, 'PNG', offsetX, offsetY, sizeMm, sizeMm)
    if (props.borderWidth > 0 && props.borderColor !== 'transparent') {
      const inset = props.borderWidth / 2
      ctx.draw.rect(
        offsetX + inset,
        offsetY + inset,
        Math.max(0, sizeMm - props.borderWidth),
        Math.max(0, sizeMm - props.borderWidth),
        {
          stroke: props.borderColor,
          strokeWidthMm: props.borderWidth,
        },
      )
    }
    if (props.logo) {
      const logo = await imageToDataUrl(
        props.logo,
        ctx.signal,
        ctx.imageLoadTimeoutMs,
      )
      if (logo) {
        const image = await loadImageElement(
          logo,
          ctx.signal,
          ctx.imageLoadTimeoutMs,
        )
        const logoSize =
          (sizeMm * Math.max(10, Math.min(30, props.logoSize ?? 20))) / 100
        const logoX = offsetX + (sizeMm - logoSize) / 2
        const logoY = offsetY + (sizeMm - logoSize) / 2
        ctx.draw.rect(logoX, logoY, logoSize, logoSize, {
          fill: props.background ?? '#ffffff',
        })
        const scale =
          logoSize / Math.max(image.naturalWidth, image.naturalHeight, 1)
        const width = image.naturalWidth * scale
        const height = image.naturalHeight * scale
        await ctx.draw.image(
          logo,
          null,
          logoX + (logoSize - width) / 2,
          logoY + (logoSize - height) / 2,
          width,
          height,
        )
      }
    }
  },
  type: 'qrcode',
  worker: { canExpand: () => true, html: false },
})
