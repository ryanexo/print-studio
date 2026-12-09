import { expect } from '@playwright/test'

import { test } from './desktop-fixture'

test('centers history statistics next to their labels', async ({
  desktop: { app },
}) => {
  const page = await app.firstWindow()
  const sidebar = page.getByRole('navigation', { name: '主菜单' })
  await sidebar.getByRole('button', { exact: true, name: '打印任务' }).click()
  await sidebar.getByRole('button', { exact: true, name: '任务历史' }).click()

  const statistics = page.getByRole('region', { name: '任务统计' })
  const labels = statistics.locator('dt')
  await expect(statistics).toBeVisible()
  await expect(labels).toHaveCount(5)

  const offsets = await labels.evaluateAll((terms) =>
    terms.map((term) => {
      const value = term.nextElementSibling
      if (value?.tagName !== 'DD') {
        throw new Error(`Missing count for ${term.textContent}`)
      }
      const labelBounds = term.getBoundingClientRect()
      const valueBounds = value.getBoundingClientRect()
      const labelCenter = labelBounds.top + labelBounds.height / 2
      const valueCenter = valueBounds.top + valueBounds.height / 2
      return {
        label: term.textContent.trim(),
        offset: Math.abs(labelCenter - valueCenter),
      }
    }),
  )
  for (const { label, offset } of offsets) {
    expect(offset, label).toBeLessThanOrEqual(1)
  }
})
