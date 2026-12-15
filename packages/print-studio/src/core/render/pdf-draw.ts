/**
 * PDF 绘制原语：以页面左上角为原点，使用毫米坐标绘制形状、图片和文本。
 * 内置拉丁字体输出矢量文本，其他字体通过 Canvas 光栅化。
 */

import type { Color, PDFDocument, PDFFont, PDFPage } from 'pdf-lib'

import type { Rect } from '../geometry'
import type { ElementNode } from '../types'
import type { PaddingMm } from './padding'
import type { TextWrapMode } from './text-wrap'

import { clamp, mmToPt, ptToMm, ptToPx, PX_PER_MM } from '../units'
import { isNoColor, parseCssColor } from './color'
import { dataUrlFormat } from './image'
import { paddingSides } from './padding'
import {
  buildFontCss,
  ellipsizeTextLine,
  isCjkFamily,
  isLatinOnly,
  measureTextBaselinePx,
  measureTextWidth,
  PDF_BUILTIN_FONT,
  wrapTextLines,
} from './text-layout'

/** pdf-lib 模块的类型引用：提供嵌入字体图片、绘制原语等底层能力。 */
type PdfLib = typeof import('pdf-lib')

const documentFonts = new WeakMap<PDFDocument, Map<string, Promise<PDFFont>>>()

/** 默认光栅化密度：每毫米对应的物理像素数（300 dpi）。 */
export const RASTER_PX_PER_MM = 300 / 25.4

/** 文本块绘制参数：位置与尺寸单位为毫米，排版语义与 CSS 对应。 */
export interface PdfTextOptions {
  /** 水平对齐方式；'justify' 按 'left' 绘制。 */
  align: 'center' | 'justify' | 'left' | 'right'
  /** 文本颜色（CSS 颜色值）；无色时跳过绘制。 */
  color: string
  /** 字体族名称。 */
  fontFamily: string
  /** 字号（pt）。 */
  fontSizePt: number
  /** 字体样式，如 'italic'。 */
  fontStyle?: string
  /** 字重，如 400、'bold'。 */
  fontWeight: number | string
  /** 文本盒高度（mm）。 */
  height: number
  /** 字间距（pt）。 */
  letterSpacingPt: number
  /** 行高倍数；不大于 0 时按 1.2 处理。 */
  lineHeight: number
  /** 内边距（mm），缺省为 0。 */
  paddingMm?: PaddingMm
  /** 单行模式：不换行，超宽以省略号截断。 */
  singleLine?: boolean
  /** 文本内容。 */
  text: string
  /** 文本装饰。 */
  textDecoration?: 'line-through' | 'none' | 'underline'
  /** 垂直对齐方式。 */
  verticalAlign: 'bottom' | 'middle' | 'top'
  /** 文本盒宽度（mm）。 */
  width: number
  /** 自动换行的断点规则；单行模式下忽略。 */
  wrapMode?: TextWrapMode
  /** 文本盒左上角横坐标（mm）。 */
  x: number
  /** 文本盒左上角纵坐标（mm）。 */
  y: number
}

/** 矢量形状绘制参数：颜色取值与 CSS 一致，尺寸单位为毫米。 */
export interface PdfShapeOptions {
  /** 虚线样式（毫米 dash 数组）；空数组为实线。 */
  dashMm?: number[]
  /** 填充色；无色时不填充。 */
  fill?: string
  /** 圆角半径（mm）。 */
  radiusMm?: number
  /** 描边色；无色时不描边。 */
  stroke?: string
  /** 描边宽度（mm）；为 0 时不描边。 */
  strokeWidthMm?: number
}

/** 图片裁剪范围，坐标和尺寸单位为毫米。 */
export interface PdfImageClip {
  /** 裁剪区域高度（mm）。 */
  height: number
  /** 裁剪区域宽度（mm）。 */
  width: number
  /** 裁剪区域左上角横坐标（mm）。 */
  x: number
  /** 裁剪区域左上角纵坐标（mm）。 */
  y: number
}

/** PDF 绘制助手，供解析器与元素定义的 toPdf 钩子使用。 */
export class PdfDraw {
  private elementOpacity = 1
  private readonly fonts: Map<string, Promise<PDFFont>>
  private readonly webFonts = new Set<string>()

  constructor(
    readonly pdf: PDFDocument,
    readonly page: PDFPage,
    readonly pdfLib: PdfLib,
  ) {
    let fonts = documentFonts.get(pdf)
    if (!fonts) {
      fonts = new Map()
      documentFonts.set(pdf, fonts)
    }
    this.fonts = fonts
    if (typeof document !== 'undefined') {
      document.fonts?.forEach((face) => {
        if (face.status === 'loaded') {
          this.webFonts.add(
            face.family.replace(/^["']|["']$/g, '').toLowerCase(),
          )
        }
      })
    }
  }

  /** 按基线和锚点绘制粗体等宽码值；坐标以毫米、字号以点表示。 */
  async codeLabel(options: {
    align: 'center' | 'left' | 'right'
    color: string
    fontSizePt: number
    text: string
    x: number
    y: number
  }): Promise<void> {
    const paint = this.color(options.color)
    if (!paint || !options.text) {
      return
    }
    const font = await this.nativeFont({
      fontFamily: 'monospace',
      fontWeight: 'bold',
    })
    const width = font.widthOfTextAtSize(options.text, options.fontSizePt)
    this.page.drawText(options.text, {
      color: paint.value,
      font,
      opacity: paint.opacity,
      size: options.fontSizePt,
      x: textStartX(options.align, mmToPt(options.x), width),
      y: this.page.getHeight() - mmToPt(options.y),
    })
  }

  /** 绘制椭圆，参数为外接矩形。 */
  ellipse(
    x: number,
    y: number,
    width: number,
    height: number,
    options: PdfShapeOptions,
  ): void {
    const style = this.shapeStyle(options)
    if (!style) {
      return
    }
    this.page.drawEllipse({
      ...style,
      x: mmToPt(x + width / 2),
      xScale: mmToPt(width / 2),
      y: this.page.getHeight() - mmToPt(y + height / 2),
      yScale: mmToPt(height / 2),
    })
  }

  /** 将同色矩形写入同一条 PDF 填充路径，坐标与尺寸均为毫米。 */
  fillRects(rectangles: readonly Rect[], fill: string): void {
    const paint = this.color(fill)
    if (!paint || rectangles.length === 0) {
      return
    }
    const state = this.pdf.context.obj({ ca: paint.opacity, Type: 'ExtGState' })
    const key = this.page.node.newExtGState('FillOpacity', state)
    const pageHeight = this.page.getHeight()
    this.page.pushOperators(
      this.pdfLib.pushGraphicsState(),
      this.pdfLib.setGraphicsState(key),
      this.pdfLib.setFillingColor(paint.value),
    )
    try {
      for (const { height, width, x, y } of rectangles) {
        this.page.pushOperators(
          this.pdfLib.rectangle(
            mmToPt(x),
            pageHeight - mmToPt(y + height),
            mmToPt(width),
            mmToPt(height),
          ),
        )
      }
      this.page.pushOperators(this.pdfLib.fill())
    } finally {
      this.page.pushOperators(
        this.pdfLib.endPath(),
        this.pdfLib.popGraphicsState(),
      )
    }
  }

  /** 绘制 PNG 或 JPEG 图片，可指定裁剪范围。 */
  async image(
    imageData: HTMLCanvasElement | string,
    format: null | string,
    x: number,
    y: number,
    width: number,
    height: number,
    clip?: PdfImageClip,
  ): Promise<void> {
    const data =
      typeof imageData === 'string'
        ? imageData
        : imageData.toDataURL('image/png')
    const imageFormat = format?.toUpperCase() ?? dataUrlFormat(data)
    const image =
      imageFormat === 'JPEG' || imageFormat === 'JPG'
        ? await this.pdf.embedJpg(data)
        : await this.pdf.embedPng(data)
    await this.withClip(clip, () => {
      this.page.drawImage(image, {
        height: mmToPt(height),
        opacity: this.elementOpacity,
        width: mmToPt(width),
        x: mmToPt(x),
        y: this.page.getHeight() - mmToPt(y + height),
      })
    })
  }

  /** 绘制线段，无色或宽度为 0 时跳过。 */
  line(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    options: { color: string; dashMm?: number[]; widthMm: number },
  ): void {
    const color = this.color(options.color)
    if (!color || options.widthMm <= 0) {
      return
    }
    this.page.drawLine({
      color: color.value,
      dashArray: options.dashMm?.map(mmToPt),
      end: { x: mmToPt(x2), y: this.page.getHeight() - mmToPt(y2) },
      opacity: color.opacity,
      start: { x: mmToPt(x1), y: this.page.getHeight() - mmToPt(y1) },
      thickness: mmToPt(Math.max(0.05, options.widthMm)),
    })
  }

  /** 绘制 SVG 路径，路径坐标和描边尺寸均以毫米表示。 */
  path(pathData: string, options: PdfShapeOptions): void {
    const style = this.shapeStyle(options)
    if (!style) {
      return
    }
    this.page.pushOperators(
      this.pdfLib.pushGraphicsState(),
      this.pdfLib.setLineJoin(this.pdfLib.LineJoinStyle.Round),
    )
    try {
      this.page.drawSvgPath(pathData, {
        ...style,
        borderDashArray: options.dashMm,
        borderLineCap: this.pdfLib.LineCapStyle.Round,
        borderWidth: ptToMm(style.borderWidth),
        scale: mmToPt(1),
        y: this.page.getHeight(),
      })
    } finally {
      this.page.pushOperators(this.pdfLib.popGraphicsState())
    }
  }

  /** 绘制矩形，radiusMm 大于 0 时绘制圆角矩形。 */
  rect(
    x: number,
    y: number,
    width: number,
    height: number,
    options: PdfShapeOptions,
  ): void {
    const radius = Math.min(
      Math.max(0, options.radiusMm ?? 0),
      width / 2,
      height / 2,
    )
    if (radius > 0) {
      const right = x + width
      const bottom = y + height
      const curve = radius * 0.5522847498
      this.path(
        [
          ['M', x + radius, y].join(' '),
          ['L', right - radius, y].join(' '),
          [
            'C',
            right - radius + curve,
            y,
            right,
            y + radius - curve,
            right,
            y + radius,
          ].join(' '),
          ['L', right, bottom - radius].join(' '),
          [
            'C',
            right,
            bottom - radius + curve,
            right - radius + curve,
            bottom,
            right - radius,
            bottom,
          ].join(' '),
          ['L', x + radius, bottom].join(' '),
          [
            'C',
            x + radius - curve,
            bottom,
            x,
            bottom - radius + curve,
            x,
            bottom - radius,
          ].join(' '),
          ['L', x, y + radius].join(' '),
          [
            'C',
            x,
            y + radius - curve,
            x + radius - curve,
            y,
            x + radius,
            y,
          ].join(' '),
          'Z',
        ].join(' '),
        options,
      )
      return
    }
    const style = this.shapeStyle(options)
    if (!style) {
      return
    }
    this.page.drawRectangle({
      ...style,
      height: mmToPt(height),
      width: mmToPt(width),
      x: mmToPt(x),
      y: this.page.getHeight() - mmToPt(y + height),
    })
  }

  /** 绘制完整文本块，支持换行、对齐、字间距和文本装饰。 */
  async text(options: PdfTextOptions): Promise<void> {
    if (isNoColor(options.color) || !options.text) {
      return
    }
    const padding = paddingSides(options.paddingMm ?? 0)
    const boxX = options.x + padding.left
    const boxY = options.y + padding.top
    const boxW = options.width - padding.left - padding.right
    const boxH = options.height - padding.top - padding.bottom
    if (boxW <= 0 || boxH <= 0) {
      return
    }
    const fontSizePt = Math.max(1, options.fontSizePt)
    const letterSpacingPx = ptToPx(options.letterSpacingPt)
    const lineHeight = options.lineHeight > 0 ? options.lineHeight : 1.2
    const fontCss = buildFontCss(
      {
        fontFamily: options.fontFamily,
        fontSize: fontSizePt,
        fontStyle: options.fontStyle,
        fontWeight: options.fontWeight,
      },
      ptToPx(fontSizePt),
    )
    const maxWidthPx = boxW * PX_PER_MM
    const lines = options.singleLine
      ? [ellipsizeTextLine(options.text, fontCss, maxWidthPx, letterSpacingPx)]
      : wrapTextLines(
          options.text,
          fontCss,
          maxWidthPx,
          letterSpacingPx,
          options.wrapMode,
        )
    const useNative =
      lines.every((line) => isLatinOnly(line) && !/[\t\r\n]/.test(line)) &&
      !isCjkFamily(options.fontFamily) &&
      options.fontFamily in PDF_BUILTIN_FONT &&
      !this.webFonts.has(options.fontFamily.toLowerCase())
    const lineAdvMm = ptToMm(fontSizePt * lineHeight)
    const baselineOffsetMm =
      measureTextBaselinePx(fontCss, ptToPx(fontSizePt), lineHeight) / PX_PER_MM
    const startY = verticalStartY(
      options.verticalAlign,
      boxY,
      boxH,
      lines.length * lineAdvMm,
    )

    if (useNative) {
      await this.withClip(options, () =>
        this.drawTextNative(
          options,
          lines,
          boxX,
          boxW,
          fontSizePt,
          startY,
          lineAdvMm,
          baselineOffsetMm,
        ),
      )
    } else {
      await this.drawTextRaster(
        options,
        lines,
        boxX,
        boxW,
        fontCss,
        fontSizePt,
        letterSpacingPx,
        startY,
        lineAdvMm,
        baselineOffsetMm,
      )
    }
  }

  /** 在独立图形状态中应用元素不透明度与绕中心点的顺时针旋转。 */
  async withElementTransform(
    node: Pick<
      ElementNode,
      'height' | 'opacity' | 'rotation' | 'width' | 'x' | 'y'
    >,
    render: () => Promise<void>,
  ): Promise<void> {
    const previousOpacity = this.elementOpacity
    const opacity = clamp(node.opacity, 0, 1)
    this.page.pushOperators(this.pdfLib.pushGraphicsState())
    try {
      this.elementOpacity = opacity
      const state = this.pdf.context.obj({
        CA: opacity,
        ca: opacity,
        Type: 'ExtGState',
      })
      const key = this.page.node.newExtGState('ElementOpacity', state)
      this.page.pushOperators(this.pdfLib.setGraphicsState(key))
      if (node.rotation) {
        const angle = (-node.rotation * Math.PI) / 180
        const sin = Math.sin(angle)
        const cos = Math.cos(angle)
        const centerX = mmToPt(node.x + node.width / 2)
        const centerY = this.page.getHeight() - mmToPt(node.y + node.height / 2)
        this.page.pushOperators(
          this.pdfLib.concatTransformationMatrix(
            cos,
            sin,
            -sin,
            cos,
            centerX * (1 - cos) + centerY * sin,
            centerY * (1 - cos) - centerX * sin,
          ),
        )
      }
      await render()
    } finally {
      this.page.pushOperators(this.pdfLib.popGraphicsState())
      this.elementOpacity = previousOpacity
    }
  }

  private color(
    value: string | undefined,
  ): null | { opacity: number; value: Color } {
    if (isNoColor(value)) {
      return null
    }
    const parsed = parseCssColor(value)
    if (!parsed) {
      return null
    }
    return {
      opacity: this.elementOpacity * parsed.alpha,
      value: this.pdfLib.rgb(parsed.r / 255, parsed.g / 255, parsed.b / 255),
    }
  }

  private async drawTextNative(
    options: PdfTextOptions,
    lines: string[],
    boxX: number,
    boxW: number,
    fontSizePt: number,
    startY: number,
    lineAdvMm: number,
    baselineOffsetMm: number,
  ): Promise<void> {
    const color = this.color(options.color)
    if (!color) {
      return
    }
    const font = await this.nativeFont(options)
    for (const [index, line] of lines.entries()) {
      if (!line) {
        continue
      }
      const textWidthPt =
        font.widthOfTextAtSize(line, fontSizePt) +
        Math.max(0, Array.from(line).length - 1) * options.letterSpacingPt
      const xPos = alignX(options.align, boxX, boxW)
      const startX = textStartX(options.align, mmToPt(xPos), textWidthPt)
      const baselineY = startY + index * lineAdvMm + baselineOffsetMm
      this.page.pushOperators(
        this.pdfLib.pushGraphicsState(),
        this.pdfLib.setCharacterSpacing(options.letterSpacingPt),
      )
      try {
        this.page.drawText(line, {
          color: color.value,
          font,
          opacity: color.opacity,
          size: fontSizePt,
          x: startX,
          y: this.page.getHeight() - mmToPt(baselineY),
        })
      } finally {
        this.page.pushOperators(this.pdfLib.popGraphicsState())
      }
      if (options.textDecoration && options.textDecoration !== 'none') {
        const decorationY =
          options.textDecoration === 'underline'
            ? baselineY + ptToMm(fontSizePt * 0.12)
            : startY + (index + 0.5) * lineAdvMm
        this.line(
          ptToMm(startX),
          decorationY,
          ptToMm(startX + textWidthPt),
          decorationY,
          {
            color: options.color,
            widthMm: ptToMm(Math.max(0.5, fontSizePt / 14)),
          },
        )
      }
    }
  }

  private async drawTextRaster(
    options: PdfTextOptions,
    lines: string[],
    boxX: number,
    boxW: number,
    fontCss: string,
    fontSizePt: number,
    letterSpacingPx: number,
    startY: number,
    lineAdvMm: number,
    baselineOffsetMm: number,
  ): Promise<void> {
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(options.width * RASTER_PX_PER_MM))
    canvas.height = Math.max(1, Math.round(options.height * RASTER_PX_PER_MM))
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      return
    }
    ctx.scale(RASTER_PX_PER_MM / PX_PER_MM, RASTER_PX_PER_MM / PX_PER_MM)
    ctx.font = fontCss
    const supportsLetterSpacing = 'letterSpacing' in ctx
    if (supportsLetterSpacing) {
      ctx.letterSpacing = `${letterSpacingPx}px`
    }
    ctx.fillStyle = options.color
    ctx.textBaseline = 'alphabetic'
    ctx.textAlign = options.align === 'justify' ? 'left' : options.align
    const xPos = alignX(options.align, boxX - options.x, boxW)
    const centerOffsetPx =
      supportsLetterSpacing && options.align === 'center'
        ? letterSpacingPx / 2
        : 0
    const drawXPx = xPos * PX_PER_MM + centerOffsetPx
    for (const [index, line] of lines.entries()) {
      if (!line) {
        continue
      }
      const baselineY =
        startY - options.y + index * lineAdvMm + baselineOffsetMm
      ctx.fillText(line, drawXPx, baselineY * PX_PER_MM)
      if (options.textDecoration && options.textDecoration !== 'none') {
        const lineWidth =
          measureTextWidth(line, fontCss, letterSpacingPx) / PX_PER_MM
        const startX = textStartX(options.align, xPos, lineWidth)
        const decorationY =
          options.textDecoration === 'underline'
            ? baselineY + ptToMm(fontSizePt * 0.12)
            : startY - options.y + (index + 0.5) * lineAdvMm
        ctx.fillRect(
          startX * PX_PER_MM,
          (decorationY - ptToMm(Math.max(0.5, fontSizePt / 28))) * PX_PER_MM,
          lineWidth * PX_PER_MM,
          ptToPx(Math.max(0.5, fontSizePt / 14)),
        )
      }
    }
    await this.image(
      canvas,
      'PNG',
      options.x,
      options.y,
      options.width,
      options.height,
    )
  }

  private nativeFont(
    options: Pick<PdfTextOptions, 'fontFamily' | 'fontStyle' | 'fontWeight'>,
  ): Promise<PDFFont> {
    const family = PDF_BUILTIN_FONT[options.fontFamily] ?? 'helvetica'
    const bold =
      String(options.fontWeight) === '700' || options.fontWeight === 'bold'
    const italic = options.fontStyle === 'italic'
    let suffix: 'bold' | 'boldItalic' | 'italic' | 'normal' = 'normal'
    if (bold && italic) {
      suffix = 'boldItalic'
    } else if (bold) {
      suffix = 'bold'
    } else if (italic) {
      suffix = 'italic'
    }
    const key = family + ':' + suffix
    let font = this.fonts.get(key)
    if (!font) {
      const standardFonts = this.pdfLib.StandardFonts
      const families = {
        courier: {
          bold: standardFonts.CourierBold,
          boldItalic: standardFonts.CourierBoldOblique,
          italic: standardFonts.CourierOblique,
          normal: standardFonts.Courier,
        },
        helvetica: {
          bold: standardFonts.HelveticaBold,
          boldItalic: standardFonts.HelveticaBoldOblique,
          italic: standardFonts.HelveticaOblique,
          normal: standardFonts.Helvetica,
        },
        times: {
          bold: standardFonts.TimesRomanBold,
          boldItalic: standardFonts.TimesRomanBoldItalic,
          italic: standardFonts.TimesRomanItalic,
          normal: standardFonts.TimesRoman,
        },
      }
      const variants =
        families[family as keyof typeof families] ?? families.helvetica
      font = this.pdf.embedFont(variants[suffix])
      this.fonts.set(key, font)
    }
    return font
  }

  private shapeStyle(options: PdfShapeOptions) {
    const fill = this.color(options.fill)
    const stroke =
      (options.strokeWidthMm ?? 0) > 0 ? this.color(options.stroke) : null
    if (!fill && !stroke) {
      return null
    }
    return {
      borderColor: stroke?.value,
      borderDashArray: options.dashMm?.map(mmToPt),
      borderOpacity: stroke?.opacity,
      borderWidth: stroke
        ? mmToPt(Math.max(0.05, options.strokeWidthMm ?? 0))
        : 0,
      color: fill?.value,
      opacity: fill?.opacity,
    }
  }

  /** 在绘制期间限制可见区域，结束后恢复调用方的图形状态。 */
  private async withClip(
    clip: Rect | undefined,
    draw: () => Promise<void> | void,
  ): Promise<void> {
    if (!clip) {
      await draw()
      return
    }
    this.page.pushOperators(
      this.pdfLib.pushGraphicsState(),
      this.pdfLib.rectangle(
        mmToPt(clip.x),
        this.page.getHeight() - mmToPt(clip.y + clip.height),
        mmToPt(clip.width),
        mmToPt(clip.height),
      ),
      this.pdfLib.clip(),
      this.pdfLib.endPath(),
    )
    try {
      await draw()
    } finally {
      this.page.pushOperators(this.pdfLib.popGraphicsState())
    }
  }
}

function verticalStartY(
  verticalAlign: string,
  boxY: number,
  boxH: number,
  blockHeightMm: number,
): number {
  if (verticalAlign === 'middle') {
    return boxY + Math.max(0, (boxH - blockHeightMm) / 2)
  }
  if (verticalAlign === 'bottom') {
    return boxY + Math.max(0, boxH - blockHeightMm)
  }
  return boxY
}

function alignX(align: string, boxX: number, boxW: number): number {
  if (align === 'center') {
    return boxX + boxW / 2
  }
  if (align === 'right') {
    return boxX + boxW
  }
  return boxX
}

function textStartX(align: string, position: number, width: number): number {
  if (align === 'center') {
    return position - width / 2
  }
  if (align === 'right') {
    return position - width
  }
  return position
}
