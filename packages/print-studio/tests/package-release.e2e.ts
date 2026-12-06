import { expect, test } from '@playwright/test'

test('renders with the packaged ESM parser', async ({ page }) => {
  await page.goto('/tests/standalone-print-preview.html')
  const result = await page.evaluate(async () => {
    const { createBlankDocument, createPrinter } =
      await import('/@sdk-release/index.js')
    const printer = createPrinter()
    try {
      return await printer.toHTML(createBlankDocument(), {})
    } finally {
      printer.dispose()
    }
  })
  expect(result.html).toContain('<section data-print-page')
  expect(result.execution.durationMs).toBeGreaterThanOrEqual(0)
})
