import type { PrintSettings } from '@printstack/bridge'

import {
  decodePDFRawStream,
  degrees,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRawStream,
  rgb,
} from 'pdf-lib'
import { describe, expect, it } from 'vitest'

import { PrintPreparationError } from '../main/core/queue'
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

/** 获取打印产物的首个嵌入页面，以检查其内容流和绘制资源。 */
async function firstEmbeddedPage(bytes: Uint8Array): Promise<PDFRawStream> {
  const document = await PDFDocument.load(bytes)
  const { XObject } = document.getPage(0).node.normalizedEntries()
  const [pageKey] = XObject.keys()
  const embeddedPage = XObject.lookup(pageKey)
  if (!(embeddedPage instanceof PDFRawStream)) {
    throw new Error('Missing embedded page stream')
  }
  return embeddedPage
}

/** 解码嵌入页面内容流中的绘制算子。 */
async function embeddedPageOperations(bytes: Uint8Array): Promise<string> {
  const embeddedPage = await firstEmbeddedPage(bytes)
  return new TextDecoder().decode(decodePDFRawStream(embeddedPage).decode())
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

  it('rejects visible printable annotations only on selected pages', async () => {
    const input = await PDFDocument.load(await sourcePdf(2))
    for (const [page, flags] of [
      [0, 0],
      [0, 6],
      [1, 4],
    ] as const) {
      const appearance = input.context.register(
        input.context.flateStream('1 0 0 rg 0 0 80 80 re f', {
          BBox: [0, 0, 80, 80],
          Subtype: 'Form',
          Type: 'XObject',
        }),
      )
      input.getPage(page).node.addAnnot(
        input.context.register(
          input.context.obj({
            AP: { N: appearance },
            F: flags,
            Rect: [10, 10, 90, 90],
            Subtype: 'Stamp',
            Type: 'Annot',
          }),
        ),
      )
    }
    const bytes = await input.save()
    await expect(composePrintPdf(bytes, {}, 2)).rejects.toThrow(
      'PDF page 2 contains printable annotations',
    )
    await expect(
      composePrintPdf(bytes, { pageParity: 'odd' }, 2),
    ).resolves.toMatchObject({ pages: 1 })
  })

  it('draws selected printable widgets without reading other widget appearances', async () => {
    const input = await PDFDocument.load(await sourcePdf(2))
    const field = input.getForm().createTextField('label')
    field.setText('Print this value')
    const firstPage = input.getPage(0)
    field.addToPage(firstPage)
    field.addToPage(firstPage, { hidden: true })
    field.addToPage(input.getPage(1))
    const [, hidden, unselected] = field.acroField.getWidgets()
    hidden.dict.delete(PDFName.of('AP'))
    unselected.dict.delete(PDFName.of('AP'))

    const bytes = await input.save({ updateFieldAppearances: false })
    const result = await composePrintPdf(bytes, { pageParity: 'odd' }, 2)
    expect(result.pages).toBe(1)
    const operations = await embeddedPageOperations(result.bytes)
    expect(operations.match(/\/PrintWidget-[^ ]+ Do/g)).toHaveLength(1)

    const failure = composePrintPdf(bytes, { pageParity: 'even' }, 2)
    await expect(failure).rejects.toBeInstanceOf(PrintPreparationError)
    await expect(failure).rejects.toMatchObject({
      cause: expect.any(Error),
      message: expect.stringMatching(/PDF page 2 .*Flatten the form/),
    })
  })

  it('does not draw hidden widgets or widgets without the Print flag', async () => {
    const input = await PDFDocument.load(await sourcePdf())
    const field = input.getForm().createTextField('label')
    field.setText('Screen only')
    const page = input.getPage(0)
    field.addToPage(page)
    field.addToPage(page, { hidden: true })
    const [screenOnly] = field.acroField.getWidgets()
    screenOnly.dict.delete(PDFName.of('F'))

    const result = await composePrintPdf(await input.save(), {}, 1)
    expect(await embeddedPageOperations(result.bytes)).not.toContain(
      '/PrintWidget-',
    )
  })

  it('uses the widget appearance state and maps its transformed bounds to the widget rectangle', async () => {
    const input = await PDFDocument.create()
    const page = input.addPage([200, 300])
    const makeAppearance = (operators: string) =>
      input.context.register(
        input.context.flateStream(operators, {
          BBox: [10, 20, 30, 50],
          Matrix: [0, 1, -1, 0, 0, 0],
          Subtype: 'Form',
          Type: 'XObject',
        }),
      )
    const appearance = input.context.obj({
      AP: { N: { Off: makeAppearance('0 g'), Yes: makeAppearance('1 g') } },
      AS: 'Yes',
      F: 4,
      Rect: [100, 140, 40, 60],
      Subtype: 'Widget',
      Type: 'Annot',
    })
    page.node.addAnnot(input.context.register(appearance))

    const result = await composePrintPdf(await input.save(), {}, 1)
    expect(await embeddedPageOperations(result.bytes)).toContain(
      '2 0 0 4 140 20 cm',
    )
    const embeddedPage = await firstEmbeddedPage(result.bytes)
    const resources = embeddedPage.dict.lookup(PDFName.of('Resources'), PDFDict)
    const widgets = resources.lookup(PDFName.of('XObject'), PDFDict)
    const [widgetKey] = widgets.keys()
    const widget = widgets.lookup(widgetKey)
    if (!(widget instanceof PDFRawStream)) {
      throw new Error('Missing embedded widget stream')
    }
    expect(new TextDecoder().decode(decodePDFRawStream(widget).decode())).toBe(
      '1 g',
    )
  })

  it('does not leak widget resources across pages sharing a resource dictionary', async () => {
    const input = await PDFDocument.load(await sourcePdf(2))
    const [first, second] = input.getPages()
    const field = input.getForm().createTextField('label')
    field.setText('Print on the first page only')
    field.addToPage(first)
    const resources = first.node.normalizedEntries().Resources
    second.node.set(PDFName.of('Resources'), input.context.register(resources))

    const result = await composePrintPdf(await input.save(), {}, 2)
    const output = await PDFDocument.load(result.bytes)
    const widgetKeys = output.getPages().map((page) => {
      const { XObject } = page.node.normalizedEntries()
      const [pageKey] = XObject.keys()
      const embedded = XObject.lookup(pageKey)
      if (!(embedded instanceof PDFRawStream)) {
        throw new Error('Missing embedded page stream')
      }
      const embeddedResources = embedded.dict.lookup(
        PDFName.of('Resources'),
        PDFDict,
      )
      const objects = embeddedResources.lookupMaybe(
        PDFName.of('XObject'),
        PDFDict,
      )
      return (
        objects
          ?.keys()
          .filter((key) => key.asString().startsWith('/PrintWidget-')).length ??
        0
      )
    })
    expect(widgetKeys).toEqual([1, 0])
  })

  it('rejects a printable widget that does not follow page rotation', async () => {
    const input = await PDFDocument.load(await sourcePdf())
    const page = input.getPage(0)
    page.setRotation(degrees(90))
    const field = input.getForm().createTextField('label')
    field.addToPage(page)
    const [widget] = field.acroField.getWidgets()
    widget.dict.set(PDFName.of('F'), PDFNumber.of(20))

    await expect(
      composePrintPdf(await input.save(), {}, 1),
    ).rejects.toMatchObject({
      cause: expect.objectContaining({
        message: 'Widget appearance does not follow page rotation',
      }),
      message: expect.stringContaining('Flatten the form'),
    })
  })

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
    await expect(
      composePrintPdf(source, { pageRanges: [{ from: 1, to: 1 }] }, 4),
    ).rejects.toMatchObject({
      maxPages: 4,
      message: 'Document has 5 pages; the limit is 4',
      pages: 5,
    })
  })
})
