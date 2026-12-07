import { expect, test } from '@playwright/test'

test.use({
  channel: 'chromium',
  launchOptions: {
    args: ['--disable-features=OverlayScrollbar'],
    ignoreDefaultArgs: ['--hide-scrollbars'],
  },
  viewport: { height: 1080, width: 1905 },
})

test('mounts only the selected column settings without browser layout errors', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  await page.waitForFunction(() => Boolean(window.__designer))
  const browserErrors = await page.evaluateHandle(() => {
    const messages: string[] = []
    window.addEventListener('error', (event) => messages.push(event.message))
    const store = window.__designer.store()
    store.document.create()
    const node = store.element.add('table')
    if (!node) {
      throw new Error('Missing table')
    }
    store.selection.set([node.id])
    store.ui.openDialog('element')
    return messages
  })

  const workspace = page.locator('[data-component="settings-workspace"]')
  const entries = workspace.locator('[data-component="field-table__entry"]')
  await workspace.getByRole('button', { name: '表格结构' }).click()
  await expect(entries.getByText('第 1 列', { exact: true })).toBeVisible()
  const grid = workspace.locator('[data-test-part="table-structure__viewport"]')
  const measureHorizontalBounds = () => {
    return Promise.all(
      [grid, entries].map((locator) => {
        return locator.evaluate((element) => {
          const { width, x } = element.getBoundingClientRect()
          return { width, x }
        })
      }),
    )
  }
  const scroller = workspace.locator(
    '[data-test-part="settings-workspace__scroll"]',
  )
  const measureScrollHeight = () => {
    return scroller.evaluate((element) => element.scrollHeight)
  }
  const inheritedHeight = await measureScrollHeight()
  const inheritedBounds = await measureHorizontalBounds()
  const bodyStyle = entries
    .locator('[data-test-part="table-column-style"]')
    .last()
  const independentFields = bodyStyle.locator(
    '[data-test-part="table-style-editor__grid"]',
  )
  await bodyStyle.getByText('独立设置', { exact: true }).click()
  await expect(independentFields).toBeVisible()
  await expect.poll(measureScrollHeight).toBeGreaterThan(inheritedHeight)
  await expect
    .poll(() => {
      return scroller.evaluate((element) => {
        return (
          Math.round(element.getBoundingClientRect().width) -
          element.clientWidth
        )
      })
    })
    .toBeGreaterThan(0)
  await expect.poll(measureHorizontalBounds).toEqual(inheritedBounds)
  await workspace.locator('[data-table-column-button="1"]').click()
  await expect(entries.getByText('第 2 列', { exact: true })).toBeVisible()
  await expect(independentFields).toHaveCount(0)
  await expect.poll(measureScrollHeight).toBe(inheritedHeight)
  await expect.poll(measureHorizontalBounds).toEqual(inheritedBounds)
  await workspace.locator('[data-table-column-button="0"]').click()
  await expect(independentFields).toBeVisible()
  await expect.poll(measureScrollHeight).toBeGreaterThan(inheritedHeight)
  await expect.poll(measureHorizontalBounds).toEqual(inheritedBounds)

  const errorToasts = await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    })
    return window.__designer.store().ui.toasts.filter(({ kind }) => {
      return kind === 'error'
    })
  })
  expect(await browserErrors.jsonValue()).toEqual([])
  await browserErrors.dispose()
  expect(errorToasts).toEqual([])
  await expect(entries).toHaveCount(1)
})
