import type { Page } from 'playwright'

import { expect } from '@playwright/test'
import {
  createBuiltinElementRegistry,
  createElement,
  createPage,
} from '@printstack/print-studio/core'

import { test } from './desktop-fixture'

/** 创建每条数据展开一页的模板，验证实际页数而非模板页数。 */
function repeatingTemplate() {
  const page = createPage(90, 60, 'Label')
  const label = createElement(
    'barcode',
    {
      height: 22,
      props: { format: 'CODE128', value: '{{ code }}' },
      width: 70,
      x: 10,
      y: 12,
    },
    createBuiltinElementRegistry(),
  )
  page.elements.push(label)
  return {
    name: 'Page limit',
    pages: [page],
    repeatGroups: [
      {
        collection: 'labels',
        columns: 1,
        direction: 'page',
        elementIds: [label.id],
        gapX: 0,
        gapY: 0,
        id: 'labels',
        name: 'Labels',
        pageId: page.id,
      },
    ],
    version: '1.0',
  }
}

/** 在快速打印中选择模板并粘贴指定条数的打印数据。 */
async function openQuickPrint(workspace: Page, pages: number) {
  await workspace
    .getByRole('region', { name: '最近任务' })
    .getByRole('button', { name: '快速打印' })
    .click()
  const wizard = workspace.getByRole('dialog', { name: '快速打印' })
  await wizard.locator('input[type=file]').setInputFiles({
    buffer: Buffer.from(JSON.stringify(repeatingTemplate())),
    mimeType: 'application/json',
    name: 'page-limit.json',
  })
  await wizard.getByRole('textbox', { name: '输入数据（JSON）' }).fill(
    JSON.stringify({
      labels: Array.from({ length: pages }, (_, index) => ({
        code: `8200${String(index + 1).padStart(4, '0')}`,
      })),
    }),
  )
  await wizard.getByRole('button', { name: '下一步' }).click()
}

test('previews 2000 pages by default and reports both counts after changing the limit', async ({
  desktop,
}) => {
  const workspace = await desktop.app.firstWindow()
  const firstPreview = desktop.app.waitForEvent(
    'window',
    (page) => page !== workspace,
  )
  await openQuickPrint(workspace, 2000)
  const preview = await firstPreview
  await expect(preview.getByLabel('共 2000 页')).toBeVisible()
  await preview.getByRole('button', { exact: true, name: '末页' }).click()
  await expect(
    preview.locator('iframe[title="第 2000 / 2000 页"]'),
  ).toBeVisible()
  await preview.getByRole('button', { exact: true, name: '关闭窗口' }).click()
  await workspace
    .getByRole('dialog', { name: '快速打印' })
    .getByRole('button', { name: '取消' })
    .click()

  await workspace.getByRole('button', { exact: true, name: '设置' }).click()
  const maxPages = workspace.getByRole('textbox', { name: '单任务页数上限' })
  await expect(maxPages).toHaveValue('2000')
  await maxPages.fill('1')
  await maxPages.press('Enter')
  await expect
    .poll(async () => {
      const preferences = await workspace.evaluate(() =>
        window.desktop.getPrintPreferences(),
      )
      return preferences.maxPages
    })
    .toBe(1)
  await workspace.getByRole('button', { exact: true, name: '工作台' }).click()

  const nextPreview = desktop.app.waitForEvent(
    'window',
    (page) => page !== workspace,
  )
  await openQuickPrint(workspace, 2)
  const limited = await nextPreview
  await expect(limited.getByRole('alert')).toContainText(
    '任务共 2 页，超过当前上限 1 页',
  )
  await limited.getByRole('button', { exact: true, name: '关闭窗口' }).click()
  expect(
    await workspace.evaluate(() => window.desktop.listJobs()),
  ).toHaveLength(0)
})
