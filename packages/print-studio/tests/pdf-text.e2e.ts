import { expect, test } from '@playwright/test'
import { writeFile } from 'node:fs/promises'

test('aligns PDF text baselines with browser line boxes', async ({ page }) => {
  await page.goto('/tests/standalone.html')
  const results = await page.evaluate(async () => {
    const { PdfDraw } = await import('/@sdk/core/render/pdf-draw.ts')
    const { loadPdfLib } = await import('/@sdk/core/render/pdf-lib-loader.ts')
    const { buildTextStyle } =
      await import('/@sdk/elements/shared/text-style.ts')
    const { PX_PER_MM } = await import('/@sdk/core/units.ts')
    const pdfLib = await loadPdfLib()
    const results = []

    for (const fontFamily of ['SimSun', 'Microsoft YaHei', 'Arial']) {
      for (const lineHeight of [1, 1.25, 1.6]) {
        for (const verticalAlign of ['top', 'middle', 'bottom'] as const) {
          for (const multiline of [false, true]) {
            const text = fontFamily === 'Arial' ? 'Sample gyp' : '项目名称'
            const props = {
              autoHeight: false,
              background: 'transparent',
              color: '#000000',
              fontFamily,
              fontSize: 7.5,
              fontStyle: 'normal',
              fontWeight: multiline ? '400' : '700',
              letterSpacing: 0,
              lineHeight,
              padding: 0.5,
              text: multiline ? `${text}\n\n${text}` : text,
              textAlign: 'left' as const,
              textDecoration: 'none' as const,
              verticalAlign,
            }
            const host = document.createElement('div')
            Object.assign(host.style, buildTextStyle(props), {
              height: `${20 * PX_PER_MM}px`,
              left: '0',
              position: 'fixed',
              top: '0',
              width: `${100 * PX_PER_MM}px`,
            })
            const paddingMm: [number, number, number, number] | number =
              multiline ? props.padding : [1, 2, 3, 4]
            if (Array.isArray(paddingMm)) {
              host.style.padding = paddingMm
                .map((side) => `${side * PX_PER_MM}px`)
                .join(' ')
            }
            const content = document.createElement('div')
            const marker = document.createElement('span')
            marker.style.cssText =
              'display:inline-block;width:0;height:0;vertical-align:baseline'
            content.append(marker, document.createTextNode(props.text))
            host.append(content)
            document.body.append(host)
            const browserY =
              marker.getBoundingClientRect().top -
              host.getBoundingClientRect().top
            host.remove()

            const pdf = await pdfLib.PDFDocument.create()
            const pdfPage = pdf.addPage()
            const draw = new PdfDraw(pdf, pdfPage, pdfLib)
            const baselines: number[] = []
            const originalFillText = CanvasRenderingContext2D.prototype.fillText
            CanvasRenderingContext2D.prototype.fillText = function (
              text,
              x,
              y,
            ) {
              baselines.push(y)
              originalFillText.call(this, text, x, y)
            }
            pdfPage.drawText = function (_text, options) {
              baselines.push(
                ((pdfPage.getHeight() - (options?.y ?? 0)) * 25.4 * PX_PER_MM) /
                  72,
              )
            }
            try {
              await draw.text({
                align: props.textAlign,
                color: props.color,
                fontFamily,
                fontSizePt: props.fontSize,
                fontWeight: props.fontWeight,
                height: 20,
                letterSpacingPt: 0,
                lineHeight,
                paddingMm,
                text: props.text,
                verticalAlign,
                width: 100,
                x: 0,
                y: 0,
              })
            } finally {
              CanvasRenderingContext2D.prototype.fillText = originalFillText
            }
            results.push({
              baselines,
              browserY,
              fontFamily,
              lineHeight,
              multiline,
              verticalAlign,
            })
          }
        }
      }
    }
    return results
  })

  for (const result of results) {
    expect(result.baselines, JSON.stringify(result)).toHaveLength(
      result.multiline ? 2 : 1,
    )
    // Browser line metrics round to device-independent pixels.
    expect(
      Math.abs(result.baselines[0] - result.browserY),
      JSON.stringify(result),
    ).toBeLessThan(1)
    if (result.multiline) {
      expect(result.baselines[1] - result.baselines[0]).toBeCloseTo(
        2 * 10 * result.lineHeight,
      )
    }
  }
})

test('exports opacity, clipped images and visible rotated content', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  const result = await page.evaluate(async () => {
    const { registerBuiltinElements } = await import('/@sdk/elements/index.ts')
    const { createElement, createPage } =
      await import('/@sdk/core/document-model.ts')
    const { loadPdfLib } = await import('/@sdk/core/render/pdf-lib-loader.ts')
    const { PdfParser } = await import('/@sdk/parser/v1.0.0/pdf-parser.ts')
    const pdfLib = await loadPdfLib()
    registerBuiltinElements()
    const canvas = document.createElement('canvas')
    canvas.width = 40
    canvas.height = 20
    const context = canvas.getContext('2d')
    if (!context) {
      throw new Error('Canvas unavailable')
    }
    context.fillStyle = 'red'
    context.fillRect(10, 0, 20, 20)
    const sheet = createPage(100, 100)
    sheet.elements = [
      createElement('rect', {
        height: 20,
        props: { fill: '#0000ff', stroke: 'none' },
        width: 20,
        x: 5,
        y: 5,
      }),
      createElement('rect', {
        height: 20,
        opacity: 0.5,
        props: { fill: 'rgba(255, 0, 0, 0.5)', stroke: 'none' },
        width: 20,
        x: 5,
        y: 5,
      }),
      createElement('rect', {
        height: 20,
        props: { fill: '#0000ff', stroke: 'none' },
        width: 20,
        x: 35,
        y: 5,
      }),
      createElement('image', {
        height: 20,
        opacity: 0.5,
        props: { fit: 'cover', src: canvas.toDataURL() },
        width: 20,
        x: 35,
        y: 5,
      }),
      createElement('rect', {
        height: 20,
        props: { fill: '#0000ff', stroke: 'none' },
        width: 20,
        x: 65,
        y: 5,
      }),
      createElement('rect', {
        height: 20,
        opacity: 0.6,
        props: { fill: '#ff0000', stroke: 'none' },
        rotation: 45,
        width: 20,
        x: 65,
        y: 5,
      }),
      createElement('rect', {
        height: 20,
        props: { fill: '#0000ff', stroke: 'none' },
        width: 20,
        x: 5,
        y: 35,
      }),
      createElement('rect', {
        height: 20,
        opacity: 0,
        props: { fill: '#ff0000', stroke: 'none' },
        width: 20,
        x: 5,
        y: 35,
      }),
      createElement('rect', {
        height: 20,
        props: { fill: '#0000ff', stroke: 'none' },
        width: 20,
        x: 35,
        y: 35,
      }),
      createElement('rect', {
        height: 20,
        opacity: 0.5,
        props: { fill: 'none', stroke: 'rgba(255, 0, 0, 0.5)', strokeWidth: 4 },
        width: 20,
        x: 35,
        y: 35,
      }),
    ]
    const warnings: string[] = []
    const blob = await new PdfParser().parse(
      { name: 'Opacity', pages: [sheet], version: '1.0' },
      { onWarning: (warning) => warnings.push(warning) },
    )
    const bytes = new Uint8Array(await blob.arrayBuffer())
    const pdf = await pdfLib.PDFDocument.load(bytes)
    const outputPage = pdf.getPage(0)
    const resources = outputPage.node.Resources()
    const contents = outputPage.node.Contents()
    if (!resources || !(contents instanceof pdfLib.PDFArray)) {
      throw new Error('Missing PDF resources')
    }
    const contentStream = contents.lookup(0, pdfLib.PDFRawStream)
    const content = new TextDecoder().decode(
      pdfLib.decodePDFRawStream(contentStream).decode(),
    )
    const states = resources.lookup(
      pdfLib.PDFName.of('ExtGState'),
      pdfLib.PDFDict,
    )
    const opacity = states.entries().map(([, object]) => {
      const state = pdf.context.lookup(object, pdfLib.PDFDict)
      return {
        fill: state
          .lookupMaybe(pdfLib.PDFName.of('ca'), pdfLib.PDFNumber)
          ?.asNumber(),
        stroke: state
          .lookupMaybe(pdfLib.PDFName.of('CA'), pdfLib.PDFNumber)
          ?.asNumber(),
      }
    })
    const objects = resources.lookup(
      pdfLib.PDFName.of('XObject'),
      pdfLib.PDFDict,
    )
    const images = objects.entries().map(([, object]) => {
      const image = pdf.context.lookup(object)
      if (!(image instanceof pdfLib.PDFRawStream)) {
        throw new Error('Missing image')
      }
      const width = image.dict
        .lookup(pdfLib.PDFName.of('Width'), pdfLib.PDFNumber)
        .asNumber()
      const height = image.dict
        .lookup(pdfLib.PDFName.of('Height'), pdfLib.PDFNumber)
        .asNumber()
      const mask = image.dict.lookup(pdfLib.PDFName.of('SMask'))
      if (!(mask instanceof pdfLib.PDFRawStream)) {
        throw new Error('Missing image alpha mask')
      }
      const rgb = pdfLib.decodePDFRawStream(image).decode()
      const alpha = pdfLib.decodePDFRawStream(mask).decode()
      const center = Math.floor(height / 2) * width + Math.floor(width / 2)
      return {
        pixel: [...rgb.slice(center * 3, center * 3 + 3), alpha[center]],
        width,
      }
    })
    return {
      content,
      header: new TextDecoder().decode(bytes.slice(0, 8)),
      images,
      opacity,
      warnings,
    }
  })
  expect(result.warnings).toEqual([])
  expect(result.header).toBe('%PDF-1.7')
  expect(result.content).toMatch(/ re\s+W\s+n/)
  expect(result.images).toEqual([{ pixel: [255, 0, 0, 255], width: 40 }])
  expect(result.content).toMatch(
    /0\.707\d+ -0\.707\d+ 0\.707\d+ 0\.707\d+ .* cm/,
  )
  expect(result.opacity).toContainEqual({ fill: 0.25, stroke: undefined })
  expect(result.opacity).toContainEqual({ fill: 0.6, stroke: 0.6 })
  expect(result.opacity).toContainEqual({ fill: undefined, stroke: 0.25 })
  expect(result.opacity).toContainEqual({ fill: 0.5, stroke: undefined })
  expect(result.opacity).toContainEqual({ fill: 0, stroke: 0 })
})

test('exports the invoice with sample data', async ({ page }, testInfo) => {
  await page.goto('/tests/standalone.html')
  const result = await page.evaluate(async () => {
    const { registerBuiltinElements } = await import('/@sdk/elements/index.ts')
    const { deserializeDocument } = await import('/@sdk/core/document-model.ts')
    const { buildSampleInput } = await import('/@sdk/core/data-source.ts')
    const { renderPrintTemplatePdf } = await import('/@sdk/parser/index.ts')
    const invoice =
      await import('/@sdk/designer/template-library/builtin/invoice.json')
    registerBuiltinElements()
    const { document } = deserializeDocument(invoice.default)
    const { blob, warnings } = await renderPrintTemplatePdf(
      document,
      buildSampleInput(document),
    )
    const bytes = await blob.arrayBuffer()
    return { bytes: Array.from(new Uint8Array(bytes)), warnings }
  })
  expect(result.warnings).toEqual([])
  expect(result.bytes.length).toBeGreaterThan(1000)
  const path = testInfo.outputPath('invoice.pdf')
  await writeFile(path, Buffer.from(result.bytes))
  await testInfo.attach('invoice.pdf', { contentType: 'application/pdf', path })
})
