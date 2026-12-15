import type { PdfElementContext } from '../../core/element-registry'
import type { Rect } from '../../core/geometry'
import type { BarcodeOptions } from '../../core/render/barcode'
import type { QrCodeOptions } from '../../core/render/qrcode'

import { layoutBarcode } from '../../core/render/barcode'
import { escapeHtml } from '../../core/render/html'
import { imageToDataUrl, loadImageElement } from '../../core/render/image'
import { DEFAULT_QR_MARGIN } from '../../core/render/qrcode'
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
export interface BarcodeProps {
  /** 背景颜色（CSS 颜色字符串）；默认为 `'transparent'`。 */
  background: string
  /** 条码线条与值文本颜色（CSS 颜色字符串）；默认为 `'#111111'`。 */
  color: string
  /** 是否在条形码下方显示可读文本；默认为 `true`。 */
  displayValue: boolean
  /** 下方可读文本字号上限，单位 pt，取值范围 `4`–`40`；默认为 `9`。 */
  fontSize: number
  /** 条形码码制，支持 `CODE128`、`CODE39`、`EAN13`、`EAN8`、`UPC`、`ITF14`、`ITF`、`MSI`、`pharmacode`、`codabar`；默认为 `'CODE128'`。 */
  format: string
  /** 最小留白，左右同时保留码制所需的静默区，单位 mm，取值范围 `0`–`5`；默认为 `0.5`。 */
  margin: number
  /** 条形码编码内容，支持绑定表达式；默认为 `'1234567890'`。 */
  value: string
}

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
 *   margin: 4,
 *   value: 'https://example.com',
 *   version: 0,
 * }
 * ```
 */
export interface QrCodeProps {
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
  /** 静区留白宽度，单位为模块数，取值范围 `0`–`6`；默认为 `4`。 */
  margin: number
  /** 二维码编码内容，支持绑定表达式；默认为 `'https://example.com'`。 */
  value: string
  /** 二维码版本号，取值范围 `0`–`40`；`0` 表示根据内容与纠错级别自动选择最小版本。 */
  version: number
}

/** 码图编码失败时使用的打印占位样式，独立于设计器主题。 */
const invalidCodeStyle = {
  fill: '#fff5f5',
  stroke: '#cc3333',
  strokeWidthMm: 0.2,
}

/** 在 HTML 输出的码图框内显示编码失败原因。 */
export function invalidCodeHtml(message: string): string {
  const { stroke, strokeWidthMm } = invalidCodeStyle
  return `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;border:${strokeWidthMm}mm dashed ${stroke};color:${stroke};font-size:8pt">${escapeHtml(message)}</div>`
}

/** PDF 使用原生矩形标记无效码图的位置。 */
export function drawInvalidCode({ draw, node }: PdfElementContext): void {
  draw.rect(node.x, node.y, node.width, node.height, invalidCodeStyle)
}

/** 条形码元素和表格媒体列共用的默认外观。 */
export const barcodeDefaults = {
  background: 'transparent',
  color: '#111111',
  displayValue: true,
  fontSize: 9,
  format: 'CODE128',
  margin: 0.5,
} satisfies Omit<BarcodeProps, 'value'>

/** 将元素属性或表格列配置转换为同一份绘制参数和毫米布局。 */
export function prepareBarcode(
  props: Partial<BarcodeProps> & { minModuleMm?: number },
  bounds: Pick<Rect, 'height' | 'width'> & { rotation?: number; x?: number },
  value = props.value,
) {
  const options: BarcodeOptions = {
    background: props.background ?? barcodeDefaults.background,
    displayValue: props.displayValue ?? barcodeDefaults.displayValue,
    fontSize: Number(props.fontSize ?? barcodeDefaults.fontSize),
    format: props.format ?? barcodeDefaults.format,
    lineColor: props.color ?? barcodeDefaults.color,
    margin: Number(props.margin ?? barcodeDefaults.margin),
    minModuleMm: props.minModuleMm,
    pageX: bounds.rotation === 0 ? bounds.x : undefined,
  }
  return {
    layout: layoutBarcode(String(value ?? ''), options, bounds),
    options,
  }
}

/** 统一独立元素与表体二维码的编码与配色默认值。 */
export function qrOptions(
  props: Partial<QrCodeProps>,
  value: string,
): QrCodeOptions {
  return {
    background: props.background ?? '#ffffff',
    color: props.color ?? '#111111',
    level: props.level ?? 'M',
    margin: props.margin ?? DEFAULT_QR_MARGIN,
    value,
    version: props.version || undefined,
  }
}

/** 在二维码上叠加同尺寸外框和居中 Logo。 */
export async function drawQrDecoration(
  ctx: PdfElementContext,
  props: Partial<QrCodeProps>,
  rect: Rect,
): Promise<void> {
  const { width: sizeMm, x: offsetX, y: offsetY } = rect
  const borderWidth = Math.min(sizeMm, props.borderWidth ?? 0)
  if (borderWidth > 0 && props.borderColor !== 'transparent') {
    const inset = borderWidth / 2
    ctx.draw.rect(
      offsetX + inset,
      offsetY + inset,
      Math.max(0, sizeMm - borderWidth),
      Math.max(0, sizeMm - borderWidth),
      {
        stroke: props.borderColor,
        strokeWidthMm: borderWidth,
      },
    )
  }
  if (props.logo) {
    const logo = await imageToDataUrl(
      props.logo,
      ctx.signal,
      ctx.imageLoadTimeoutMs,
    )
    if (!logo) {
      ctx.onWarning?.(trans('core.image.loadFailedHint'))
      return
    }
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
