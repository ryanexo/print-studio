import { expect, test } from '@playwright/test'

test('mounts the self-contained package in a Vue host without sharing its runtime', async ({
  page,
}) => {
  const refWarnings: string[] = []
  page.on('console', (message) => {
    if (message.text().includes('Missing ref owner context')) {
      refWarnings.push(message.text())
    }
  })

  await page.goto('/tests/designer-frame.html?mode=vue-host&release')
  const frame = page.getByTitle('Print Studio')
  await expect(
    frame.contentFrame().locator('[data-designer-shell]'),
  ).toBeVisible()
  expect(refWarnings).toEqual([])

  await page.evaluate(async () => {
    const { designer } = window as unknown as Window & {
      designer: { ready: Promise<void>; unmount(): void }
    }
    await designer.ready
    designer.unmount()
  })
  await expect(frame).toHaveCount(0)
})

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
