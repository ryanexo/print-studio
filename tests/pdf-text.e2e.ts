import { expect, test } from '@playwright/test'
import { writeFile } from 'node:fs/promises'

test('aligns PDF text baselines with browser line boxes', async ({ page }) => {
  await page.goto('/')
  const results = await page.evaluate(async () => {
    const { PdfDraw } = await import('/@sdk/core/render/pdf-draw.ts')
    const { loadJspdf } = await import('/@sdk/core/render/jspdf-loader.ts')
    const { buildTextStyle } =
      await import('/@sdk/elements/shared/text-style.ts')
    const { PX_PER_MM } = await import('/@sdk/core/units.ts')
    const jspdf = await loadJspdf()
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

            const pdf = new jspdf.jsPDF()
            const draw = new PdfDraw(pdf, jspdf.GState)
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
            pdf.text = function (_text, _x, y) {
              baselines.push(y * PX_PER_MM)
              return pdf
            }
            try {
              draw.text({
                align: props.textAlign,
                color: props.color,
                fontFamily,
                fontSizePt: props.fontSize,
                fontWeight: props.fontWeight,
                height: 20,
                letterSpacingPt: 0,
                lineHeight,
                paddingMm: props.padding,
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

test('exports the invoice with sample data', async ({ page }, testInfo) => {
  await page.goto('/')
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
