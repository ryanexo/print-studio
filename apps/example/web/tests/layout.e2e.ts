import { expect, test } from '@playwright/test'

test('menu, breadcrumb and title follow the current route', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page).toHaveURL(/\/orders$/)
  await expect(page).toHaveTitle(/^生产订单 - /)

  await page.getByText('订单报表', { exact: true }).click()
  await expect(page).toHaveURL(/\/reports$/)
  await expect(page).toHaveTitle(/^订单报表 - /)
  await expect(page.locator('.t-breadcrumb')).toContainText('订单报表')
})

test('sidebar preference is restored after reload', async ({ page }) => {
  await page.goto('/orders')
  await page.getByRole('button', { name: '收起侧栏' }).click()
  await expect(page.getByRole('button', { name: '展开侧栏' })).toBeVisible()

  await page.reload()
  await expect(page.getByRole('button', { name: '展开侧栏' })).toBeVisible()
  await page.getByRole('button', { name: '展开侧栏' }).click()
  await expect(page.getByRole('button', { name: '收起侧栏' })).toBeVisible()
})
