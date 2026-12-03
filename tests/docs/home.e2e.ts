import { expect, test } from '@playwright/test'

test('首页展示设计器截图和文档入口', async ({ page }) => {
  await page.goto('/')
  const hero = page.locator('.ps-hero')
  await expect(
    hero.getByRole('heading', { level: 1, name: 'Print Studio' }),
  ).toBeVisible()
  await expect(
    hero.getByRole('img', { name: /Print Studio 可视化设计器/ }),
  ).toHaveJSProperty('naturalWidth', 1440)
  await expect(
    hero.getByRole('link', { name: '在线 Playground ↗' }),
  ).toHaveAttribute('target', '_blank')
  await hero.getByRole('link', { name: '快速开始' }).click()
  await expect(page).toHaveURL(/\/getting-started\/quick-start(?:\.html)?$/)
})
