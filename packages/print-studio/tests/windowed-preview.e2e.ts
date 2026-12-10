import { expect, test } from '@playwright/test'

for (const mode of ['designer', 'printer'] as const) {
  test(`${mode} paints a cancellable shell before rendering a 500-page table`, async ({
    page,
  }) => {
    await page.goto('/tests/preview-perf.html')
    await page.locator('[name="mode"]').selectOption(mode)
    await page.locator('[name="pages"]').fill('500')
    await page.locator('button[type="submit"]').click()

    const loading = page.locator('#host [data-preview-loading] button')
    // 用真实用户输入而不是调用 AbortController，验证等待期的按钮可用。
    await loading.click({ timeout: 5000 })
    await expect(page.locator('#host > *')).toHaveCount(0)
  })
}

test('designer virtualizes content and thumbnail windows past the former frame limit', async ({
  page,
}) => {
  await page.goto('/tests/preview-perf.html')
  await page.locator('[name="scenario"]').selectOption('light')
  await page.locator('[name="pages"]').fill('1200')
  await page.locator('button[type="submit"]').click()

  const shell = page.frameLocator('[data-print-studio-preview] > iframe')
  const body = shell.frameLocator('iframe[data-designer-preview-frame]')
  const pageInput = shell.locator(
    '[data-component="preview-dialog__page-input"] input',
  )
  await expect(body.locator('[data-preview-track]')).toHaveAttribute(
    'data-preview-page-count',
    '1200',
  )
  await expect(
    body.locator('[data-preview-slot="0"] [data-print-page]'),
  ).toContainText('Page 1')
  await expect(pageInput).toBeEnabled()
  await pageInput.fill('1200')
  await pageInput.press('Enter')
  await expect(
    body.locator('[data-preview-slot="1199"] [data-print-page]'),
  ).toContainText('Page 1200')
  await expect(body.locator('[data-preview-slot="0"]')).toHaveCount(0)
  const thumbnail = shell.locator('[data-preview-page-index="1199"] iframe')
  await expect(thumbnail).toHaveAttribute('srcdoc', /Page 1200/)
  expect(
    await shell
      .locator('[data-component="preview-dialog__thumbnail"] iframe')
      .count(),
  ).toBeLessThan(13)
  expect(await body.locator('[data-print-page]').count()).toBeLessThan(13)
})

test('printing a windowed preview dispatches the complete document', async ({
  page,
}) => {
  await page.goto('/tests/designer-frame.html')
  await expect(
    page.frameLocator('#designer > iframe').locator('[data-designer-shell]'),
  ).toBeVisible()
  await page.evaluate(async () => {
    const fixture = window as unknown as { designer: { ready: Promise<void> } }
    await fixture.designer.ready
    const { createPage } = await import('/@sdk/core/document-model')
    const ctx = window.__designer
    const pages = Array.from({ length: 20 }, () => createPage())
    ctx
      .store()
      .document.loadJson(
        JSON.stringify({ name: 'Windowed print', pages, version: '1.0' }),
      )
    ctx.commands.register({
      id: 'preview.print',
      run(_, value) {
        const target = value as Window
        document.body.setAttribute(
          'data-printed-pages',
          String(target.document.querySelectorAll('[data-print-page]').length),
        )
        target.dispatchEvent(new Event('afterprint'))
      },
      title: 'Count pages instead of opening the print dialog',
    })
    await ctx.commands.invoke('output.preview', {}, { mode: 'designer' })
  })
  const shell = page.frameLocator('[data-print-studio-preview] > iframe')
  const body = shell.frameLocator('iframe[data-designer-preview-frame]')
  await expect(body.locator('[data-preview-track]')).toHaveAttribute(
    'data-preview-page-count',
    '20',
  )
  expect(await body.locator('[data-print-page]').count()).toBeLessThan(20)
  await shell.getByRole('button', { exact: true, name: '打印' }).click()
  await expect(page.locator('body')).toHaveAttribute('data-printed-pages', '20')
})
