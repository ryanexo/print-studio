import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/standalone.html')
  await page.waitForFunction(() => Boolean(window.__designer))
  await expect(
    page.getByRole('progressbar', { exact: true, name: 'Print Studio' }),
  ).toBeHidden()
})

const palettes = [
  {
    border: 'rgb(203, 211, 223)',
    info: 'rgb(0, 82, 217)',
    mode: 'light',
    success: 'rgb(21, 128, 61)',
    surface: 'rgb(255, 255, 255)',
    text: 'rgb(17, 24, 39)',
  },
  {
    border: 'rgb(48, 52, 61)',
    info: 'rgb(57, 120, 255)',
    mode: 'dark',
    success: 'rgb(53, 201, 138)',
    surface: 'rgb(34, 37, 43)',
    text: 'rgb(240, 241, 244)',
  },
] as const

for (const {
  border,
  info: infoColor,
  mode,
  success: successColor,
  surface,
  text,
} of palettes) {
  test(`shows compact messages above the ${mode} designer`, async ({
    page,
  }) => {
    await page.evaluate((theme) => {
      window.__designer.store().ui.setThemeMode(theme)
    }, mode)
    await expect(page.locator('html')).toHaveAttribute('theme-mode', mode)
    await page.evaluate(() => {
      const { ui } = window.__designer.store()
      ui.toast('已更新动态跟随规则', 'success')
      ui.toast('普通提示')
    })

    const success = page
      .getByRole('status')
      .filter({ hasText: '已更新动态跟随规则' })
    const info = page.getByRole('status').filter({ hasText: '普通提示' })
    for (const message of [success, info]) {
      await expect(message).toHaveCSS('background-color', surface)
      await expect(message).toHaveCSS('color', text)
      await expect(message).toHaveCSS('border-color', border)
      await expect(message).toHaveCSS('height', '32px')
      await expect(message).toHaveCSS('border-radius', '16px')
    }
    await expect(success.locator('[data-part="message-icon"]')).toHaveCSS(
      'color',
      successColor,
    )
    await expect(info.locator('[data-part="message-icon"]')).toHaveCSS(
      'color',
      infoColor,
    )
    await success.getByRole('button').press('Enter')
    await expect(success).toHaveCount(0)
  })
}

test('wraps long messages and keeps errors in a notification', async ({
  page,
}) => {
  const longMessage = 'long-message-'.repeat(100)
  await page.evaluate((text) => {
    const { ui } = window.__designer.store()
    ui.toast(text)
    ui.toast('测试错误', 'error')
  }, longMessage)

  const message = page.getByRole('status').filter({ hasText: longMessage })
  await expect(message).toBeVisible()
  const dimensions = await message.evaluate((element) => {
    return {
      clientWidth: element.clientWidth,
      height: element.clientHeight,
      scrollWidth: element.scrollWidth,
    }
  })
  expect(dimensions.height).toBeGreaterThan(32)
  expect(dimensions.scrollWidth).toBe(dimensions.clientWidth)
  const error = page.getByRole('alert').filter({ hasText: '测试错误' })
  await expect(error).toHaveAttribute(
    'data-component',
    'designer-feedback__notification',
  )
  await expect(error).toHaveCSS('border-left-width', '3px')
})
