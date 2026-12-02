import { expect, test } from '@playwright/test'

test('renders with the packaged ESM parser', async ({ page }) => {
  await page.goto('/tests/standalone-print-preview.html')
  const result = await page.evaluate(async () => {
    const { createSeedDocument } = await import('/@sdk-release/core.js')
    const { createPrinter } = await import('/@sdk-release/printer.js')
    const printer = createPrinter()
    try {
      return await printer.toHTML(createSeedDocument(), {})
    } finally {
      printer.dispose()
    }
  })
  expect(result.html).toContain('<section data-print-page')
  expect(result.execution.durationMs).toBeGreaterThanOrEqual(0)
})
