import { expect, test } from '@playwright/test'
import { writeFile } from 'node:fs/promises'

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
  expect(warnings).toEqual([])
  expect(readings).toHaveLength(12)
  for (const reading of readings) {
    expect(
      reading.results,
      `page ${reading.page} at ${reading.dpi} dpi`,
    ).toEqual([reading.expected])
  }
})

test('decodes bound table cells in exported PDF at 203 and 300 dpi', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  const { readings, warnings } = await page.evaluate(async () => {
    const { scanPdfCodes } = await import('/tests/pdf-codes-fixture.ts')
    return scanPdfCodes(true)
  })
  expect(warnings).toEqual([])
  expect(readings).toHaveLength(36)
  for (const reading of readings) {
    expect(
      reading.results,
      `table page ${reading.page} at ${reading.dpi} dpi`,
    ).toEqual([reading.expected])
  }
})
