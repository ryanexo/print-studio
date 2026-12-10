import { expect } from '@playwright/test'

import { test } from './desktop-fixture'

test('shows diagnostic severity as text and searches structured details', async ({
  desktop: { app },
}) => {
  const page = await app.firstWindow()
  await page.getByRole('button', { exact: true, name: '运行日志' }).click()
  const startup = page.getByRole('row').filter({ hasText: '应用启动' })
  await expect(startup.getByText('信息', { exact: true })).toBeVisible()
  await expect(startup.getByText(/version=/)).toBeVisible()
  await expect(page.getByRole('status').getByText(/日志文件合计/)).toBeVisible()

  const search = page.getByRole('textbox', { name: '搜索日志内容' })
  await search.fill('"version"')
  await expect(
    page.getByRole('row').filter({ hasText: '服务启动' }),
  ).toHaveCount(0)
  await expect(startup).toBeVisible()
  await page.getByRole('button', { name: '重置筛选' }).click()
  await expect(
    page.getByRole('row').filter({ hasText: '服务启动' }),
  ).toBeVisible()
})
