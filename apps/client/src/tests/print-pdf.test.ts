import type { PrintSettings } from '@printstack/print-protocol'

import {
  decodePDFRawStream,
  PDFArray,
  PDFDocument,
  PDFRawStream,
  rgb,
} from 'pdf-lib'
import { describe, expect, it } from 'vitest'

import { composePrintPdf } from '../main/infrastructure/executor/print-pdf'

/** 生成带可识别图形的不同页序的 PDF。 */
async function sourcePdf(pages = 1): Promise<Uint8Array> {
  const pdf = await PDFDocument.create()
  for (let index = 1; index <= pages; index++) {
    const page = pdf.addPage([200, 300])
    page.drawRectangle({
      color: rgb(0, 0, 0),
      height: index,
      width: 10,
      x: 0,
      y: 0,
    })
  }
  return pdf.save()
}

/** 读取目标页面的绘制算子以验证实际缩放矩阵，而非仅验证参数。 */
async function firstPageOperations(bytes: Uint8Array): Promise<string> {
  const doc = await PDFDocument.load(bytes)
  const page = doc.getPage(0)
  const contents = page.node.Contents()
  if (!contents || !(contents instanceof PDFArray)) {
    throw new Error('Missing page content')
  }
  return Array.from({ length: contents.size() }, (_, index) => {
    const stream = contents.lookup(index, PDFRawStream)
    return new TextDecoder().decode(decodePDFRawStream(stream).decode())
  }).join('\n')
}

describe('print PDF composition', () => {
  it.each([
    ['actual', 1],
    ['custom', 1.25],
    ['shrink', 1],
    ['fit', (792 - (10 * 72) / 25.4) / 300],
  ] as const)(
    'implements %s scale against the target sheet',
    async (mode, expected) => {
      const scaling: NonNullable<PrintSettings['scaling']> =
        mode === 'custom' ? { mode, percent: 125 } : { mode }
      const result = await composePrintPdf(
        await sourcePdf(),
        { paperName: 'Letter', scaling },
        5,
      )
      expect(result.sheet).toEqual({ height: 792, width: 612 })
      const operations = await firstPageOperations(result.bytes)
      const factors = Array.from(
        operations.matchAll(/^([\d.]+) 0 0 ([\d.]+) 0 0 cm$/gm),
        (match) => Number(match[1]),
      )
      expect(
        factors.some((factor) => Math.abs(factor - expected) < 0.0001),
      ).toBe(true)
    },
  )

  it('selects pages by source parity, emits matching sheets and rejects out-of-range jobs', async () => {
    const source = await sourcePdf(5)
    const settings = {
      orientation: 'landscape',
      pageParity: 'odd',
      pageRanges: [{ from: 2, to: 5 }],
      paperName: 'A5',
    } as const
    const result = await composePrintPdf(
      source,
      { ...settings, pageRanges: [...settings.pageRanges] },
      10,
    )
    expect(result.pages).toBe(2)
    const pdf = await PDFDocument.load(result.bytes)
    expect(pdf.getPageCount()).toBe(2)
    expect(
      pdf.getPages().every((page) => page.getWidth() > page.getHeight()),
    ).toBe(true)
    await expect(
      composePrintPdf(source, { pageRanges: [{ from: 5, to: 6 }] }, 10),
    ).rejects.toThrow('Page selection')
    await expect(composePrintPdf(source, {}, 4)).rejects.toThrow('page limit')
  })
})
