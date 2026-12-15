import { expect, test } from '@playwright/test'
import { writeFile } from 'node:fs/promises'

import type { scanPrintedPages } from './pdf-codes-fixture'

/** 每个测试页在两种打印分辨率下都必须识别出唯一且正确的码值。 */
function expectDecoded(
  readings: Awaited<ReturnType<typeof scanPrintedPages>>,
  count: number,
) {
  expect(readings).toHaveLength(count)
  for (const reading of readings) {
    expect(
      reading.results,
      `page ${reading.page} at ${reading.dpi} dpi`,
    ).toEqual([reading.expected])
  }
}

test('decodes printed-size PDF barcodes and QR codes at 203 and 300 dpi', async ({
  page,
}, testInfo) => {
  await page.goto('/tests/standalone.html')
  const { bytes, readings, warnings } = await page.evaluate(async () => {
    const { scanPdfCodes } = await import('/tests/pdf-codes-fixture.ts')
    return scanPdfCodes()
  })
  const samplePath = testInfo.outputPath('pdf-code-print-samples.pdf')
  await writeFile(samplePath, Buffer.from(bytes))
  await testInfo.attach('pdf-code-print-samples', {
    contentType: 'application/pdf',
    path: samplePath,
  })
  expect(warnings).toEqual([expect.stringContaining('18.28 mm')])
  expectDecoded(readings, 12)
})

test('decodes bound table cells in exported PDF at 203 and 300 dpi', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  const { readings, warnings } = await page.evaluate(async () => {
    const { scanPdfCodes } = await import('/tests/pdf-codes-fixture.ts')
    return scanPdfCodes('table')
  })
  expect(warnings).toHaveLength(3)
  for (const row of [0, 1, 2]) {
    expect(warnings).toContainEqual(
      expect.stringMatching(`body:${row}:0.*18[.]28 mm`),
    )
  }
  expectDecoded(readings, 36)
})

test('decodes short EAN13 and narrow CODE128 labels on 50 × 30 mm PDF pages without suppressing warnings', async ({
  page,
}, testInfo) => {
  await page.goto('/tests/standalone.html')
  const { bytes, readings, warnings } = await page.evaluate(async () => {
    const { scanPdfCodes } = await import('/tests/pdf-codes-fixture.ts')
    return scanPdfCodes('labels')
  })
  const samplePath = testInfo.outputPath('barcodes-50x30mm.pdf')
  await writeFile(samplePath, Buffer.from(bytes))
  await testInfo.attach('barcodes-50x30mm.pdf', {
    contentType: 'application/pdf',
    path: samplePath,
  })
  expect(warnings).toEqual([
    expect.stringContaining('18.28 mm'),
    expect.stringContaining('18.28 mm'),
    expect.stringContaining('38.5 mm'),
  ])
  expectDecoded(readings, 20)
})

test('decodes browser-printed HTML labels at actual size', async ({ page }) => {
  await page.goto('/tests/standalone.html')
  const { html, warnings } = await page.evaluate(async () => {
    const { printLabelHtml } = await import('/tests/pdf-codes-fixture.ts')
    return printLabelHtml()
  })
  expect(warnings).toHaveLength(3)
  const output = await page.context().newPage()
  await output.setContent(html)
  const codes = output.locator('svg').filter({ hasText: '1234567890' })
  await expect(codes).toHaveCount(3)
  for (const code of await codes.all()) {
    const png = await code.screenshot()
    const screen = await page.evaluate(async (bytes) => {
      const { scanScreenLabel } = await import('/tests/pdf-codes-fixture.ts')
      return scanScreenLabel(bytes)
    }, Array.from(png))
    expect(screen.values).toEqual(['1234567890'])
  }
  const pdf = await output.pdf({
    preferCSSPageSize: true,
    printBackground: true,
  })
  await output.close()
  const readings = await page.evaluate(async (bytes) => {
    const { scanPrintedPages } = await import('/tests/pdf-codes-fixture.ts')
    return scanPrintedPages(new Uint8Array(bytes))
  }, Array.from(pdf))
  expectDecoded(readings, 20)
})

test('keeps short EAN13 bars distinct in the designer and print preview on 50 × 30 mm paper', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  await page.waitForFunction(() => Boolean(window.__designer))
  await expect(
    page.getByRole('progressbar', { exact: true, name: 'Print Studio' }),
  ).toBeHidden()
  const id = await page.evaluate(() => {
    const store = window.__designer.store()
    store.document.create()
    store.page.update(store.page.activeId, {
      height: 30,
      templateId: 'template-none',
      width: 50,
    })
    const node = store.element.add('barcode', {
      height: 8,
      width: 40,
      x: 5,
      y: 10,
    })
    if (!node) {
      throw new Error('Missing EAN13')
    }
    store.element.updateProps(node.id, {
      format: 'EAN13',
      value: '5901234123457',
    })
    store.selection.set([node.id])
    window.__designer.commands.invoke('view.zoomActual')
    return node.id
  })
  await expect(
    page.locator('[data-inspector-key="value"][data-panel-field]').first(),
  ).toContainText('18.28 mm')
  await page.evaluate(() => window.__designer.store().selection.clear())
  const canvas = page.locator(`[data-element-id="${id}"] svg`)
  const scan = async (png: Buffer) => {
    return page.evaluate(async (bytes) => {
      const { scanScreenLabel } = await import('/tests/pdf-codes-fixture.ts')
      return scanScreenLabel(bytes)
    }, Array.from(png))
  }
  const screen = await scan(await canvas.screenshot())
  expect(screen.pixels.length).toBeGreaterThanOrEqual(150)
  expect(screen.pixels.length).toBeLessThanOrEqual(153)
  const runs = screen.pixels.filter(
    (value, i) => value < 50 && screen.pixels[i - 1] > 230,
  )
  expect(runs).toHaveLength(30)
  expect(screen.values).toEqual(['5901234123457'])
  await page.evaluate(() => window.__designer.commands.invoke('view.zoomFit'))
  const fit = await scan(await canvas.screenshot())
  expect(fit.values).toEqual(['5901234123457'])
  await page.evaluate(() =>
    window.__designer.commands.execute('export.preview'),
  )
  const preview = page
    .frameLocator('[data-test-part="preview-dialog__frame"]')
    .locator('svg')
    .first()
  await expect(preview).toBeVisible()
  await expect(
    page.locator('[data-component="preview-dialog__warnings"]'),
  ).toContainText('18.28 mm')
  await expect
    .poll(async () => {
      const bounds = await preview.boundingBox()
      return bounds?.width ?? 0
    })
    .toBeGreaterThan(400)
  const printed = await scan(await preview.screenshot())
  expect(printed.values).toEqual(['5901234123457'])
  await page.locator('[data-component=preview-dialog__zoom-select]').click()
  await page
    .locator('.t-select-option:visible')
    .getByText('100%', { exact: true })
    .click()
  const actual = await scan(await preview.screenshot())
  expect(actual.pixels.length).toBeLessThanOrEqual(153)
  expect(actual.values).toEqual(['5901234123457'])
  await page.emulateMedia({ media: 'print' })
  await expect(preview.locator('path').first()).toBeVisible()
  await expect(preview.locator('path').last()).toBeHidden()
})
