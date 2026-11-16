/**
 * PDF 绘制原语：对 jsPDF 的一层封装，提供与 HTML/CSS 语义对应的绘制
 * 方法（颜色 / 虚线 / 透明度 / 图片 / 文本块）。元素定义的 toPdf 钩子
 * 只面对这层 API，不直接操作 jsPDF 细节。
 *
 * 文本策略：
 *  - 纯拉丁文本 + 非中文字族 → jsPDF 内置字体（矢量，可选中，打印锐利）
 *  - 含中文 / 中文字族 → 离屏 Canvas 光栅化（300dpi），保证中文字形正确
 * 两种路径共用同一套测量与换行逻辑（core/render/text-layout），排版一致。
 *
 * jspdf 保持懒加载：jsPDF 实例与 GState 构造器由调用方在
 * `loadJspdf()` 完成后注入，模块静态图不包含 jspdf。
 */

import type { GState, jsPDF } from 'jspdf'

import type { RichTextLayout } from './rich-text-layout'

import { ptToMm, ptToPx, PX_PER_MM } from '../units'
import { isNoColor, parseCssColor } from './color'
import {
  buildFontCss,
  ellipsizeTextLine,
  isCjkFamily,
  isLatinOnly,
  measureTextWidth,
  PDF_BUILTIN_FONT,
  wrapTextLines,
} from './text-layout'

export const RASTER_PX_PER_MM = 300 / 25.4

/** CSS 参考密度：浏览器中 1 CSS px = 1/96 in。foreignObject 内的 mm 尺寸按此换算为 px。 */
export const CSS_PX_PER_MM = 96 / 25.4

export interface PdfTextOptions {
  align: 'center' | 'justify' | 'left' | 'right'
  color: string
  fontFamily: string
  fontSizePt: number
  fontStyle?: string
  fontWeight: number | string
  height: number
  letterSpacingPt: number
  lineHeight: number
  paddingMm?: number
  /** 单行模式：不换行，超宽以省略号截断（对应 CSS nowrap + ellipsis） */
  singleLine?: boolean
  text: string
  textDecoration?: 'line-through' | 'none' | 'underline'
  verticalAlign: 'bottom' | 'middle' | 'top'
  width: number
  /** 文本盒（mm），含内边距 */
  x: number
  y: number
}

export interface PdfShapeOptions {
  dashMm?: number[]
  fill?: string
  radiusMm?: number
  stroke?: string
  strokeWidthMm?: number
}

export class PdfDraw {
  private elementOpacity = 1
  private readonly webFonts = new Set<string>()

  constructor(
    public pdf: jsPDF,
    private readonly gStateCtor: typeof GState,
  ) {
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

  ellipse(
    x: number,
    y: number,
    width: number,
    height: number,
    options: PdfShapeOptions,
  ): void {
    const hasFill = !isNoColor(options.fill)
    const hasStroke =
      !isNoColor(options.stroke) && (options.strokeWidthMm ?? 0) > 0
    if (!hasFill && !hasStroke) {
      return
    }
    this.setDash(options.dashMm ?? [])
    if (hasStroke) {
      this.setStrokeColor(options.stroke as string)
      this.setStrokeWidth(options.strokeWidthMm as number)
    }
    if (hasFill) {
      this.setFillColor(options.fill as string)
    }
    const style = shapeStyle(hasFill, hasStroke)
    this.pdf.ellipse(
      x + width / 2,
      y + height / 2,
      width / 2,
      height / 2,
      style,
    )
    this.setDash([])
  }

  image(
    imageData: HTMLCanvasElement | string,
    format: null | string,
    x: number,
    y: number,
    width: number,
    height: number,
  ): void {
    if (typeof imageData === 'string') {
      if (format) {
        this.pdf.addImage(imageData, format, x, y, width, height)
      } else {
        this.pdf.addImage(imageData, x, y, width, height)
      }
      return
    }
    this.pdf.addImage(imageData, x, y, width, height)
  }

  line(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    options: { color: string; dashMm?: number[]; widthMm: number },
  ): void {
    if (isNoColor(options.color) || options.widthMm <= 0) {
      return
    }
    this.setStrokeColor(options.color)
    this.setStrokeWidth(options.widthMm)
    this.setDash(options.dashMm ?? [])
    this.pdf.line(x1, y1, x2, y2)
    this.setDash([])
  }

  rect(
    x: number,
    y: number,
    width: number,
    height: number,
    options: PdfShapeOptions,
  ): void {
    const hasFill = !isNoColor(options.fill)
    const hasStroke =
      !isNoColor(options.stroke) && (options.strokeWidthMm ?? 0) > 0
    if (!hasFill && !hasStroke) {
      return
    }
    this.setDash(options.dashMm ?? [])
    if (hasStroke) {
      this.setStrokeColor(options.stroke as string)
      this.setStrokeWidth(options.strokeWidthMm as number)
    }
    if (hasFill) {
      this.setFillColor(options.fill as string)
    }
    const style = shapeStyle(hasFill, hasStroke)
    const radius = Math.max(0, options.radiusMm ?? 0)
    if (radius > 0) {
      this.pdf.roundedRect(x, y, width, height, radius, radius, style)
    } else {
      this.pdf.rect(x, y, width, height, style)
    }
    this.setDash([])
  }

  resetElementOpacity(): void {
    this.elementOpacity = 1
    this.pdf.setGState(new this.gStateCtor({ opacity: 1 }))
  }

  /** 按共享行布局绘制富文本，保留所有标记；裁剪严格限定在内容盒内。 */
  richText(
    layout: RichTextLayout,
    box: { height: number; width: number; x: number; y: number },
  ): void {
    if (box.width <= 0 || box.height <= 0 || layout.lines.length === 0) {
      return
    }
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.ceil(box.width * RASTER_PX_PER_MM))
    canvas.height = Math.max(1, Math.ceil(box.height * RASTER_PX_PER_MM))
    const context = canvas.getContext('2d')
    if (!context) {
      throw new Error('Canvas 2D rendering is unavailable')
    }
    context.scale(RASTER_PX_PER_MM, RASTER_PX_PER_MM)
    context.textBaseline = 'alphabetic'
    const links: {
      height: number
      href: string
      width: number
      x: number
      y: number
    }[] = []
    for (const line of layout.lines) {
      if (line.y >= box.height) {
        break
      }
      for (const run of line.runs) {
        const size = ptToMm(run.style.fontSize)
        if (!isNoColor(run.style.background)) {
          context.fillStyle = run.style.background
          context.fillRect(run.x, run.y, run.width, size)
        }
        context.font = buildFontCss(run.style, size)
        context.fillStyle = run.style.color
        context.fillText(run.text, run.x, run.y + size * 0.8)
        const thickness = Math.max(0.05, size / 16)
        if (run.style.underline) {
          context.fillRect(run.x, run.y + size * 0.92, run.width, thickness)
        }
        if (run.style.strike) {
          context.fillRect(run.x, run.y + size * 0.5, run.width, thickness)
        }
        if (run.href && /^https?:\/\//i.test(run.href)) {
          const width = Math.min(run.width, box.width - run.x)
          const height = Math.min(size, box.height - run.y)
          if (width > 0 && height > 0) {
            links.push({ height, href: run.href, width, x: run.x, y: run.y })
          }
        }
      }
    }
    this.image(canvas, 'PNG', box.x, box.y, box.width, box.height)
    for (const link of links) {
      this.pdf.link(box.x + link.x, box.y + link.y, link.width, link.height, {
        url: link.href,
      })
    }
  }

  setDash(patternMm: number[]): void {
    if (patternMm.length === 0) {
      this.pdf.setLineDashPattern([], 0)
    } else {
      this.pdf.setLineDashPattern(patternMm, 0)
    }
  }

  setElementOpacity(value: number): void {
    this.elementOpacity = Math.max(0.02, Math.min(1, value))
    this.pdf.setGState(new this.gStateCtor({ opacity: this.elementOpacity }))
  }

  setFillColor(color: string): void {
    this.applyColor(color, false)
  }

  setStrokeColor(color: string): void {
    this.applyColor(color, true)
  }

  setStrokeWidth(mm: number): void {
    this.pdf.setLineWidth(Math.max(0.05, mm))
  }

  setTextColor(color: string): void {
    this.applyColor(color, false, true)
  }

  /**
   * 绘制一个完整文本块：换行、对齐、行高、字间距、下划线/删除线。
   * 自动决定矢量路径或光栅路径（详见文件头注释）。
   */
  text(options: PdfTextOptions): void {
    if (isNoColor(options.color) || !options.text) {
      return
    }
    const padding = options.paddingMm ?? 0
    const boxX = options.x + padding
    const boxY = options.y + padding
    const boxW = Math.max(2, options.width - padding * 2)
    const boxH = Math.max(2, options.height - padding * 2)
    const text = options.text
    const fontSizePt = Math.max(1, options.fontSizePt)
    const letterSpacingPx = ptToPx(options.letterSpacingPt)
    const lineHeight = options.lineHeight > 0 ? options.lineHeight : 1.2
    const maxWidthPx = boxW * PX_PER_MM

    const useNative =
      isLatinOnly(text) &&
      !isCjkFamily(options.fontFamily) &&
      options.fontFamily in PDF_BUILTIN_FONT &&
      !this.webFonts.has(options.fontFamily.toLowerCase())
    if (useNative) {
      this.drawTextNative(
        options,
        text,
        boxX,
        boxY,
        boxW,
        boxH,
        fontSizePt,
        letterSpacingPx,
        maxWidthPx,
        lineHeight,
      )
      return
    }
    this.drawTextRaster(
      options,
      text,
      boxX,
      boxY,
      boxW,
      boxH,
      fontSizePt,
      letterSpacingPx,
      maxWidthPx,
      lineHeight,
    )
  }

  private applyColor(color: string, stroke: boolean, text = false): void {
    const parsed = parseCssColor(color)
    if (!parsed) {
      return
    }
    this.pdf.setGState(
      new this.gStateCtor({ opacity: this.elementOpacity * parsed.alpha }),
    )
    if (text) {
      this.pdf.setTextColor(parsed.r, parsed.g, parsed.b)
    } else if (stroke) {
      this.pdf.setDrawColor(parsed.r, parsed.g, parsed.b)
    } else {
      this.pdf.setFillColor(parsed.r, parsed.g, parsed.b)
    }
  }

  private drawDecorationPdf(
    options: PdfTextOptions,
    line: string,
    xPos: number,
    align: 'center' | 'left' | 'right',
    baselineY: number,
    fontSizePt: number,
    lineTopMm: number,
    lineBottomMm: number,
  ): void {
    const decoration = options.textDecoration ?? 'none'
    if (decoration === 'none') {
      return
    }
    const widthMm = this.pdf.getTextWidth(line)
    const startX = textStartX(align, xPos, widthMm)
    const y =
      decoration === 'underline'
        ? baselineY + ptToMm(fontSizePt * 0.12)
        : (lineTopMm + lineBottomMm) / 2
    this.pdf.setLineWidth(ptToMm(Math.max(0.5, fontSizePt / 14)))
    this.pdf.line(startX, y, startX + widthMm, y)
  }

  private drawTextNative(
    options: PdfTextOptions,
    text: string,
    boxX: number,
    boxY: number,
    boxW: number,
    boxH: number,
    fontSizePt: number,
    letterSpacingPx: number,
    maxWidthPx: number,
    lineHeight: number,
  ): void {
    const fontCss = buildFontCss(
      {
        fontFamily: options.fontFamily,
        fontSize: fontSizePt,
        fontStyle: options.fontStyle,
        fontWeight: options.fontWeight,
      },
      ptToPx(fontSizePt),
    )
    const lines = options.singleLine
      ? [ellipsizeTextLine(text, fontCss, maxWidthPx, letterSpacingPx)]
      : wrapTextLines(text, fontCss, maxWidthPx, letterSpacingPx)
    const builtin = PDF_BUILTIN_FONT[options.fontFamily] ?? 'helvetica'
    const pdf = this.pdf
    pdf.setFont(builtin, this.nativeFontStyle(options))
    pdf.setFontSize(fontSizePt)
    this.setTextColor(options.color)

    const lineAdvMm = ptToMm(fontSizePt * lineHeight)
    const ascentMm = ptToMm(fontSizePt * 0.8)
    const blockHeightMm = lines.length * lineAdvMm
    const startY = verticalStartY(
      options.verticalAlign,
      boxY,
      boxH,
      blockHeightMm,
    )
    const charSpaceMm = ptToMm(options.letterSpacingPt)

    lines.forEach((line, index) => {
      if (line === '') {
        return
      }
      const baselineY = startY + index * lineAdvMm + ascentMm
      const alignForPdf = options.align === 'justify' ? 'left' : options.align
      const xPos = alignX(options.align, boxX, boxW)
      pdf.text(line, xPos, baselineY, {
        align: alignForPdf,
        charSpace: charSpaceMm,
      })
      this.drawDecorationPdf(
        options,
        line,
        xPos,
        alignForPdf,
        baselineY,
        fontSizePt,
        startY + index * lineAdvMm,
        startY + (index + 1) * lineAdvMm,
      )
    })
  }

  private drawTextRaster(
    options: PdfTextOptions,
    text: string,
    boxX: number,
    boxY: number,
    boxW: number,
    boxH: number,
    fontSizePt: number,
    letterSpacingPx: number,
    maxWidthPx: number,
    lineHeight: number,
  ): void {
    const fontCss = buildFontCss(
      {
        fontFamily: options.fontFamily,
        fontSize: fontSizePt,
        fontStyle: options.fontStyle,
        fontWeight: options.fontWeight,
      },
      ptToPx(fontSizePt),
    )
    const lines = options.singleLine
      ? [ellipsizeTextLine(text, fontCss, maxWidthPx, letterSpacingPx)]
      : wrapTextLines(text, fontCss, maxWidthPx, letterSpacingPx)
    const lineAdvMm = ptToMm(fontSizePt * lineHeight)
    const ascentMm = ptToMm(fontSizePt * 0.8)
    const blockHeightMm = lines.length * lineAdvMm
    // canvas 原点是元素左上角，绘制坐标必须从页面坐标平移到元素局部坐标
    const localBoxX = boxX - options.x
    const localBoxY = boxY - options.y
    const startY = verticalStartY(
      options.verticalAlign,
      localBoxY,
      boxH,
      blockHeightMm,
    )

    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(options.width * RASTER_PX_PER_MM))
    canvas.height = Math.max(1, Math.round(options.height * RASTER_PX_PER_MM))
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      return
    }
    // 之后全部以毫米为绘制单位
    ctx.scale(RASTER_PX_PER_MM, RASTER_PX_PER_MM)
    const fontMm = ptToMm(fontSizePt)
    const weight = String(options.fontWeight || '400')
    const italic = options.fontStyle === 'italic' ? 'italic ' : ''
    ctx.font = `${italic}${weight} ${fontMm}px "${options.fontFamily}"`
    try {
      ;(
        ctx as CanvasRenderingContext2D & { letterSpacing: string }
      ).letterSpacing = `${ptToMm(options.letterSpacingPt)}px`
    } catch {
      // 旧浏览器不支持 letterSpacing，忽略
    }
    ctx.fillStyle = options.color
    ctx.textBaseline = 'alphabetic'

    lines.forEach((line, index) => {
      if (line === '') {
        return
      }
      const baselineY = startY + index * lineAdvMm + ascentMm
      const xPos = alignX(options.align, localBoxX, boxW)
      ctx.textAlign = options.align === 'justify' ? 'left' : options.align
      ctx.fillText(line, xPos, baselineY)
      const decoration = options.textDecoration ?? 'none'
      if (decoration !== 'none') {
        const lineW =
          measureTextWidth(line, fontCss, letterSpacingPx) / PX_PER_MM
        const startX = textStartX(options.align, xPos, lineW)
        const decoY =
          decoration === 'underline'
            ? baselineY + ptToMm(fontSizePt * 0.12)
            : startY + (index + 0.5) * lineAdvMm
        ctx.fillRect(
          startX,
          decoY - ptToMm(Math.max(0.5, fontSizePt / 28)),
          lineW,
          ptToMm(Math.max(0.5, fontSizePt / 14)),
        )
      }
    })

    this.pdf.addImage(
      canvas,
      'PNG',
      options.x,
      options.y,
      options.width,
      options.height,
    )
  }

  private nativeFontStyle(options: PdfTextOptions): string {
    const bold =
      String(options.fontWeight) === '700' ||
      String(options.fontWeight) === 'bold'
    const italic = options.fontStyle === 'italic'
    if (bold && italic) {
      return 'bolditalic'
    }
    if (bold) {
      return 'bold'
    }
    if (italic) {
      return 'italic'
    }
    return 'normal'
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

function shapeStyle(hasFill: boolean, hasStroke: boolean): 'F' | 'FD' | 'S' {
  if (hasFill && hasStroke) {
    return 'FD'
  }
  return hasFill ? 'F' : 'S'
}

function textStartX(align: string, position: number, width: number): number {
  if (align === 'left') {
    return position
  }
  if (align === 'center') {
    return position - width / 2
  }
  return position - width
}
