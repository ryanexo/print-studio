// @vitest-environment jsdom
import * as pdfLib from 'pdf-lib'
import { describe, expect, it, vi } from 'vitest'

import { createElement, createPage } from '../../core/document-model'
import { mmToPt } from '../../core/units'
import { registerBuiltinElements } from '../../elements'
import { PdfParser } from '../v1.0.0/pdf-parser'

registerBuiltinElements()

function readPageContent(page: pdfLib.PDFPage): string {
  const contents = page.node.Contents()
  if (!(contents instanceof pdfLib.PDFArray)) {
    throw new Error('Missing PDF content')
  }
  const stream = contents.lookup(0, pdfLib.PDFRawStream)
  return new TextDecoder().decode(pdfLib.decodePDFRawStream(stream).decode())
}

function graphicsStates(page: pdfLib.PDFPage) {
  const resources = page.node.Resources()
  if (!resources) {
    throw new Error('Missing PDF resources')
  }
  const states = resources.lookup(
    pdfLib.PDFName.of('ExtGState'),
    pdfLib.PDFDict,
  )
  return states.entries().map(([, object]) => {
    const state = page.doc.context.lookup(object, pdfLib.PDFDict)
    return {
      fill: state
        .lookupMaybe(pdfLib.PDFName.of('ca'), pdfLib.PDFNumber)
        ?.asNumber(),
      stroke: state
        .lookupMaybe(pdfLib.PDFName.of('CA'), pdfLib.PDFNumber)
        ?.asNumber(),
    }
  })
}

describe('PDF output', () => {
  it('writes PDF 1.7 with independent page sizes and opacity for fills and strokes', async () => {
    const first = createPage(100, 50, 'Landscape')
    first.elements = [
      createElement('rect', {
        height: 20,
        opacity: 0.5,
        props: {
          fill: 'rgba(255, 0, 0, 0.4)',
          stroke: 'rgba(0, 0, 255, 0.6)',
          strokeWidth: 1,
        },
        width: 30,
        x: 10,
        y: 5,
      }),
      createElement('rect', {
        opacity: 0,
        props: { fill: '#000000', stroke: 'none' },
      }),
      createElement('rect', {
        opacity: 1,
        props: { fill: '#00ff00', stroke: 'none' },
      }),
    ]
    const second = createPage(40, 80, 'Portrait')
    const blob = await new PdfParser().parse({
      name: 'Opacity',
      pages: [first, second],
      version: '1.0',
    })
    const bytes = new Uint8Array(await blob.arrayBuffer())
    expect(new TextDecoder().decode(bytes.slice(0, 8))).toBe('%PDF-1.7')
    const pdf = await pdfLib.PDFDocument.load(bytes)
    expect(pdf.getPageCount()).toBe(2)
    expect(pdf.getPage(0).getWidth()).toBeCloseTo((100 * 72) / 25.4)
    expect(pdf.getPage(0).getHeight()).toBeCloseTo((50 * 72) / 25.4)
    expect(pdf.getPage(1).getWidth()).toBeCloseTo((40 * 72) / 25.4)
    expect(pdf.getPage(1).getHeight()).toBeCloseTo((80 * 72) / 25.4)
    const states = graphicsStates(pdf.getPage(0))
    expect(states).toContainEqual({ fill: 0.2, stroke: 0.3 })
    expect(states).toContainEqual({ fill: 0, stroke: 0 })
    expect(states).toContainEqual({ fill: 1, stroke: 1 })
  })

  it('clips cover images and embeds their alpha channel and element opacity', async () => {
    const png =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAANSURBVBhXY/jPwNAAAASBAYADkGjwAAAAAElFTkSuQmCC'
    const page = createPage(50, 40)
    page.elements = [
      createElement('image', {
        height: 10,
        opacity: 0.5,
        props: { fit: 'cover', src: png },
        width: 20,
        x: 5,
        y: 7,
      }),
    ]
    class TestImage {
      crossOrigin = ''
      naturalHeight = 1
      naturalWidth = 1
      onerror: (() => void) | null = null
      onload: (() => void) | null = null
      set src(_value: string) {
        queueMicrotask(() => this.onload?.())
      }
      removeAttribute() {}
    }
    vi.stubGlobal('Image', TestImage)
    try {
      const warnings: string[] = []
      const blob = await new PdfParser().parse(
        { name: 'Image', pages: [page], version: '1.0' },
        { onWarning: (warning) => warnings.push(warning) },
      )
      expect(warnings).toEqual([])
      const pdf = await pdfLib.PDFDocument.load(
        new Uint8Array(await blob.arrayBuffer()),
      )
      const outputPage = pdf.getPage(0)
      const contents = outputPage.node.Contents()
      if (!(contents instanceof pdfLib.PDFArray)) {
        throw new Error('Missing PDF content')
      }
      const stream = contents.lookup(0, pdfLib.PDFRawStream)
      const content = new TextDecoder().decode(
        pdfLib.decodePDFRawStream(stream).decode(),
      )
      expect(content).toMatch(/ re\s+W\s+n/)
      const resources = outputPage.node.Resources()
      if (!resources) {
        throw new Error('Missing PDF resources')
      }
      const images = resources.lookup(
        pdfLib.PDFName.of('XObject'),
        pdfLib.PDFDict,
      )
      const embedded = pdf.context.lookup(images.entries()[0][1])
      if (!(embedded instanceof pdfLib.PDFRawStream)) {
        throw new Error('Missing PDF image')
      }
      expect(embedded.dict.has(pdfLib.PDFName.of('SMask'))).toBe(true)
      expect(graphicsStates(outputPage)).toContainEqual({
        fill: 0.5,
        stroke: undefined,
      })
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('rotates around the element center without embedding a bitmap', async () => {
    const page = createPage(40, 40)
    page.elements = [
      createElement('rect', {
        height: 8,
        opacity: 0.25,
        props: { fill: '#ff0000' },
        rotation: 30,
        width: 12,
        x: 5,
        y: 7,
      }),
      createElement('rect', { props: { fill: '#0000ff' } }),
    ]
    const warnings: string[] = []
    const blob = await new PdfParser().parse(
      { name: 'Rotated', pages: [page], version: '1.0' },
      { onWarning: (warning) => warnings.push(warning) },
    )
    expect(warnings).toEqual([])
    const pdf = await pdfLib.PDFDocument.load(
      new Uint8Array(await blob.arrayBuffer()),
    )
    const outputPage = pdf.getPage(0)
    const content = readPageContent(outputPage)
    const transform = content
      .split('\n')
      .find((line) => line.endsWith(' cm') && line.startsWith('0.866'))
    if (!transform) {
      throw new Error('Missing rotation transform')
    }
    const [scaleX, skewY, skewX, scaleY, offsetX, offsetY] = transform
      .split(' ')
      .slice(0, 6)
      .map(Number)
    expect(scaleX).toBeCloseTo(Math.sqrt(3) / 2)
    expect(skewY).toBeCloseTo(-0.5)
    expect(skewX).toBeCloseTo(0.5)
    expect(scaleY).toBeCloseTo(Math.sqrt(3) / 2)
    const centerX = mmToPt(11)
    const centerY = mmToPt(29)
    expect(scaleX * centerX + skewX * centerY + offsetX).toBeCloseTo(centerX)
    expect(skewY * centerX + scaleY * centerY + offsetY).toBeCloseTo(centerY)
    expect(content).toMatch(/Q\s+Q\s+q\s+\/ElementOpacity-/)
    expect(content).not.toMatch(/\sDo\b/)
    expect(graphicsStates(outputPage)).toContainEqual({
      fill: 0.25,
      stroke: 0.25,
    })
  })

  it.each([
    [
      'barcode',
      { displayValue: true, format: 'CODE128', value: 'ABC123' },
      true,
    ],
    [
      'barcode',
      { displayValue: false, format: 'CODE128', value: 'ABC123' },
      false,
    ],
    [
      'barcode',
      { displayValue: true, format: 'EAN13', value: '5901234123457' },
      true,
    ],
    ['qrcode', { margin: 4, value: 'Print Studio', version: 2 }, false],
    ['qrcode', { margin: 4, value: 'Print Studio', version: 40 }, false],
  ] as const)(
    'writes a %s as paths with no image',
    async (type, props, hasLabel) => {
      const page = createPage(80, 80)
      page.elements = [
        createElement(type, { height: 28, props, rotation: 15, width: 54 }),
      ]
      const warnings: string[] = []
      const blob = await new PdfParser().parse(
        { name: type, pages: [page], version: '1.0' },
        { onWarning: (warning) => warnings.push(warning) },
      )
      expect(warnings).toEqual([])
      const pdf = await pdfLib.PDFDocument.load(
        new Uint8Array(await blob.arrayBuffer()),
      )
      const content = readPageContent(pdf.getPage(0))
      expect(content).toMatch(/ re\s+[^\n]+ re\s+[^\n]+ re/)
      expect(content).not.toMatch(/\sDo\b/)
      expect(/\sTj\b/.test(content)).toBe(hasLabel)
    },
  )
})
