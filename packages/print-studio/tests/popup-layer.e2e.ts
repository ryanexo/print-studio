import { expect, test } from '@playwright/test'

for (const mode of ['iframe', 'standalone'] as const) {
  for (const entry of ['source', 'release'] as const) {
    test(`styles nested color picker popups in ${mode} mode from ${entry}`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: 'dark' })
      await page.goto('/tests/standalone-print-preview.html')
      const id = await page.evaluate(
        async ({ entry, mode }) => {
          const path =
            entry === 'source' ? '/@sdk/index.ts' : '/@sdk-release/index.js'
          const { createDesigner }: typeof import('@printstack/print-studio') =
            await import(path)
          const studio = createDesigner({ storage: false })
          await studio.mount({
            el: '#preview',
            mode,
            startup: { showLoading: false },
          })
          return studio.page.active.elements.add({
            height: 20,
            type: 'text',
            width: 80,
            x: 20,
            y: 20,
          }).id
        },
        { entry, mode },
      )
      const view =
        mode === 'iframe'
          ? page.frameLocator('iframe[title="Print Studio"]')
          : page
      await view.locator(`[data-element-id="${id}"]`).click()
      await view
        .locator(
          '[data-panel-content="control"] [data-component="field-color"]',
        )
        .first()
        .getByRole('button', { exact: true, name: '颜色' })
        .click()

      const picker = view.locator('.t-color-picker__panel:visible')
      const format = picker.locator('.t-color-picker__format-mode-select input')
      await expect(format).toHaveValue('CSS')
      await format.click()

      const options = view.locator('.t-color-picker__select-options:visible')
      await expect(options).toBeVisible()
      expect(
        await options.evaluate((element) =>
          Boolean(element.closest('[data-print-studio]')),
        ),
      ).toBe(true)
      await expect(options.locator('.t-popup__content')).not.toHaveCSS(
        'background-color',
        'rgba(0, 0, 0, 0)',
      )
      await expect(options.locator('.t-select__list')).toHaveCSS(
        'list-style-type',
        'none',
      )
      await options.getByText('RGBA', { exact: true }).click()
      await expect(format).toHaveValue('RGBA')
      await expect(options).toBeHidden()
    })
  }
}
