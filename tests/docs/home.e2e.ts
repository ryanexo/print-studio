import { expect, test } from '@playwright/test'

test('首页一键加载设计器并使用样例数据，不离开首页', async ({ page }) => {
  await page.goto('/')
  const hero = page.locator('.ps-hero')
  const nav = page.locator('.VPNavBarMenu')
  await expect(nav.getByRole('link')).toHaveText([
    '指南',
    '在线设计器',
    '核心特色',
    '示例',
    'API 参考',
  ])
  await expect(hero.getByRole('img')).toHaveJSProperty('naturalWidth', 1440)
  const demo = page.locator('.ps-code-demo')
  await expect(demo).toHaveCount(0)
  await hero.getByRole('link', { name: '在线体验设计器' }).click()
  await expect(page).toHaveURL(/\/#online-demo$/)
  await expect(demo.getByRole('status')).toHaveText('运行完成', {
    timeout: 45000,
  })
  const designer = demo
    .frameLocator('iframe[title="在线体验：快递面单"]')
    .frameLocator('iframe[title="Playground 运行预览"]')
    .frameLocator('iframe[title="Print Studio"]')
  await designer.getByText('数据预览', { exact: true }).click()
  await expect(
    designer.getByText('SF102600118', { exact: true }).first(),
  ).toBeVisible()
})

test('首页和快速开始共享可复制的完整接入代码', async ({ page }) => {
  await page.goto('/#minimal-integration')
  await expect(page).toHaveURL(/\/#minimal-integration$/)
  for (const path of ['/', '/getting-started/quick-start']) {
    if (path !== '/') await page.goto(path)
    await expect(
      page.getByText('pnpm add @printstack/print-studio', { exact: true }),
    ).toBeVisible()
    await expect(page.getByText('index.html', { exact: true })).toBeVisible()
    await expect(page.getByText('main.ts', { exact: true })).toBeVisible()
  }
})

test('发票教程的在线样张生成不同尺寸的附页', async ({ page }) => {
  await page.goto('/features/table-overflow')
  await expect(
    page.getByRole('img', { name: '第 2 页：A4 销货清单' }),
  ).toHaveJSProperty('complete', true)
  const popup = page.waitForEvent('popup')
  await page.getByRole('link', { name: '打开可编辑的发票样张' }).click()
  const designerPage = await popup
  const designer = designerPage.frameLocator('iframe[title="Print Studio"]')
  await designer.getByRole('button', { exact: true, name: '文件' }).click()
  await designer.getByRole('button', { exact: true, name: '打印预览…' }).click()
  const preview = designer.getByRole('dialog', { name: '打印预览' })
  await expect(preview.getByRole('button', { name: '第 1 页' })).toContainText(
    '240 × 140 mm',
  )
  await expect(preview.getByRole('button', { name: '第 2 页' })).toContainText(
    '210 × 297 mm',
  )
  await expect(preview.getByText('预览已就绪')).toBeVisible()
})
