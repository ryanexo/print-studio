import type { Download, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { loadBuiltinDocument } from '@printstack/print-studio'
import { readFile } from 'node:fs/promises'

import scenes from '../../docs/playground/examples/scenes.json' with { type: 'json' }
import tutorials from '../../docs/playground/examples/tutorials.json' with { type: 'json' }
import { loadPdfLib } from '../../packages/print-studio/src/core/render/pdf-lib-loader'

const playground = '/playground/index.html'
const status = '[data-test-part="pg-editor__status"]'
const runner = 'iframe[title="Playground 运行预览"]'
const printPreview = 'iframe[title="打印成品"]'

function printedPage(page: Page) {
  return page.frameLocator(runner).frameLocator(printPreview)
}

test('独立设计器首次打开欢迎模板并恢复保存的文档', async ({ page }) => {
  await page.goto('/designer/index.html')
  const designer = page.frameLocator('iframe[title="Print Studio"]')
  await expect(
    designer.getByText('欢迎来到', { exact: false }).first(),
  ).toBeVisible({ timeout: 20000 })

  const saved = await loadBuiltinDocument('welcome')
  saved.name = '已保存的文档'
  await page.evaluate((document) => {
    localStorage.setItem(
      'print-studio:designer:document',
      JSON.stringify(document),
    )
  }, saved)
  await page.reload()
  await expect(
    designer.getByText('已保存的文档', { exact: true }).first(),
  ).toBeVisible({ timeout: 20000 })
})

test('独立设计器在替换有内容的文档前请求确认', async ({ page }) => {
  await page.goto('/designer/index.html')
  const designer = page.frameLocator('iframe[title="Print Studio"]')
  const welcome = designer.getByText('欢迎来到', { exact: false }).first()
  const file = designer.getByRole('button', { exact: true, name: '文件' })
  const dialog = designer.getByRole('dialog', { name: '新建文档' })

  await expect(welcome).toBeVisible({ timeout: 20000 })
  await file.click()
  await designer.getByText('新建文档', { exact: true }).click()
  await dialog.getByRole('button', { exact: true, name: '取消' }).click()
  await expect(dialog).toBeHidden()
  await expect(welcome).toBeVisible()

  await file.click()
  await designer.getByText('新建文档', { exact: true }).click()
  await dialog.getByRole('button', { exact: true, name: '确认新建' }).click()
  await expect(dialog).toBeHidden()
  await expect(welcome).toHaveCount(0)
})

test('独立 Playground 默认显示快递面单并恢复三种视图', async ({ page }) => {
  await page.goto(playground)
  const picker = page.getByRole('combobox', { name: '示例' })
  await expect(picker).toHaveValue('shipping-label')
  await expect(picker.locator('option')).toHaveText(
    scenes.map((scene) => scene.label),
  )
  await expect(
    page.getByRole('button', { exact: true, name: '两栏' }),
  ).toHaveAttribute('aria-pressed', 'true')
  const workspace = page.getByRole('region', { name: '代码工作区' })
  const preview = page.getByRole('region', { name: '运行预览' })
  await expect(
    workspace.getByRole('button', { exact: true, name: 'main.ts' }),
  ).toBeVisible()
  await expect(
    workspace.getByRole('button', { exact: true, name: 'template.json' }),
  ).toBeVisible()
  await expect(
    workspace.getByRole('button', { exact: true, name: 'index.html' }),
  ).toHaveCount(0)
  await expect(page.locator(status)).toHaveText('运行完成', { timeout: 45000 })
  await expect(
    printedPage(page).getByText('SF102600118', { exact: true }).first(),
  ).toBeVisible()
  await expect(
    printedPage(page).locator('[data-print-page]').first(),
  ).toHaveAttribute('style', /width:100mm;height:150mm/)
  await page.getByRole('button', { exact: true, name: '代码' }).click()
  await expect(preview).toBeHidden()
  await expect(workspace).toBeVisible()
  await page.getByRole('button', { exact: true, name: '预览' }).click()
  await expect(preview).toBeVisible()
  await expect(workspace).toBeHidden()
  await page.getByRole('button', { exact: true, name: '两栏' }).click()
  await expect(workspace).toBeVisible()
  await expect(preview).toBeVisible()
  const aligned = await page
    .getByRole('button', { exact: true, name: '重置' })
    .evaluate((button) => {
      const siblings = [
        ...(button.parentElement?.querySelectorAll('button') ?? []),
      ].filter((item) =>
        ['复制', '导入', '导出', '重置'].includes(item.textContent.trim()),
      )
      return siblings.map((item) => {
        const { height, top } = item.getBoundingClientRect()
        return [top, height, getComputedStyle(item).alignItems]
      })
    })
  expect(aligned).toHaveLength(4)
  expect(
    aligned.every(
      (item) => JSON.stringify(item) === JSON.stringify(aligned[0]),
    ),
  ).toBe(true)
  expect(aligned[0]?.[2]).toBe('center')
})

test('独立 Playground 不接受非 TypeScript 或 JSON 项目文件', async ({
  page,
}) => {
  await page.goto(playground)
  const input = page.locator('input[type=file]')
  await expect(input).toHaveAttribute('accept', '.ts,.json')
  await input.setInputFiles({
    buffer: Buffer.from('export {}'),
    mimeType: 'text/javascript',
    name: 'extra.js',
  })
  await expect(page.getByText('仅支持导入 .ts 和 .json 文件')).toBeVisible()
  await expect(page.getByRole('button', { name: 'extra.js' })).toHaveCount(0)
})

test('Playground 解析运行入口的真实类型并报告类型错误', async ({ page }) => {
  await page.goto(playground)
  await page.getByRole('checkbox', { name: '自动运行' }).uncheck()
  await expect(page.locator(status)).toHaveText('运行完成', { timeout: 45000 })
  await page.locator('input[type=file]').setInputFiles({
    buffer:
      Buffer.from(`import { createDesigner } from '@printstack/print-studio'
import { deserializeDocument } from '@printstack/print-studio/core'
import { createPrinter } from '@printstack/print-studio/printer'

export const api = { createDesigner, deserializeDocument }
export const count: number = createPrinter()
`),
    mimeType: 'text/typescript',
    name: 'type-check.ts',
  })
  const editor = page.locator('[data-test-part="pg-monaco"]')
  await expect(editor.locator('.squiggly-error')).toHaveCount(1, {
    timeout: 30000,
  })
  await editor.getByText('import', { exact: true }).first().click()
  await page.keyboard.press('Control+Home')
  await page.keyboard.press('F8')
  await expect(editor.locator('.marker-widget')).toContainText(
    "is not assignable to type 'number'.(2322)",
  )
})

test('文档示例默认展开，可复制当前文件并跳转场景', async ({
  context,
  page,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/examples/shipping-label')
  const demo = page.locator('.ps-code-demo')
  const source = demo.getByRole('region', { name: '示例源码' })
  await expect(source).toBeVisible()
  await expect(demo.getByRole('status')).toHaveText('运行完成', {
    timeout: 45000,
  })
  await expect(
    source
      .getByText("import template from './template.json'", { exact: false })
      .first(),
  ).toBeVisible()
  await source.getByRole('button', { name: 'template.json' }).click()
  await expect(
    source.getByText('分拣路由', { exact: false }).first(),
  ).toBeVisible()
  const copy = source.getByRole('button', { name: '复制代码' })
  await expect(copy.locator('svg')).toBeVisible()
  await expect(
    demo
      .locator('.ps-code-demo__toolbar')
      .getByRole('button', { name: '复制代码' }),
  ).toHaveCount(0)
  await copy.hover()
  await expect(
    page.locator('.t-tooltip').filter({ hasText: '复制代码' }),
  ).toBeVisible()
  await copy.click()
  await expect(demo.getByRole('status')).toHaveText('已复制')
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  expect(JSON.parse(copied)).toMatchObject({ name: '快递面单' })
  await demo.getByRole('button', { name: '折叠代码' }).click()
  await expect(source).toHaveCount(0)
  await demo.getByRole('button', { name: '展开代码' }).click()
  await expect(source).toBeVisible()
  const popupPromise = page.waitForEvent('popup')
  await demo.getByRole('link', { name: '在 Playground 运行' }).click()
  const popup = await popupPromise
  await expect(popup.getByRole('combobox', { name: '示例' })).toHaveValue(
    'shipping-label',
  )
})

const expectedTexts: Record<string, string> = {
  'batch-codes': 'AS-1215',
  'batch-pdf': 'SF102600118',
  'multi-page-report': '本页小计',
  'pick-list': 'A-01',
  'product-label': '精品咖啡豆·耶加雪菲',
  'retail-receipt': '实收 ¥224.00',
  'sales-order': '订单合计',
  'shelf-label': 'B-01-01',
  'shipping-label': 'SF102600118',
  'warehouse-order': '封箱胶带',
}

for (const scene of scenes) {
  test(`真实场景可运行：${scene.label}`, async ({ page }) => {
    await page.goto(`/examples/${scene.id}`)
    const demo = page.locator('.ps-code-demo')
    await expect(demo.getByRole('status')).toHaveText('运行完成', {
      timeout: 45000,
    })
    const frame = demo
      .frameLocator('.ps-code-demo__iframe')
      .frameLocator(runner)
      .frameLocator(printPreview)
    await expect(
      frame.getByText(expectedTexts[scene.id], { exact: false }).first(),
    ).toBeVisible()
    if (
      [
        'batch-codes',
        'multi-page-report',
        'product-label',
        'sales-order',
        'shelf-label',
      ].includes(scene.id)
    ) {
      expect(await frame.locator('[data-print-page]').count()).toBeGreaterThan(
        1,
      )
    }
  })
}

for (const example of [
  ...tutorials,
  { id: 'quality-label', label: '工厂质检标签' },
]) {
  test(`文档专属示例可运行且不可切换：${example.label}`, async ({ page }) => {
    await page.goto(`${playground}?example=${example.id}&mode=editor`)
    await expect(page.getByRole('combobox', { name: '示例' })).toHaveCount(0)
    await expect(page.locator(status)).toHaveText('运行完成', {
      timeout: 45000,
    })
    await expect(
      page.getByRole('button', { exact: true, name: 'template.json' }),
    ).toHaveCount(example.id === 'quality-label' ? 0 : 1)
    if (example.id === 'quality-label') {
      await expect(
        printedPage(page).locator('[data-print-page]'),
      ).toHaveAttribute('style', /width:60mm;height:40mm/)
      await expect(
        printedPage(page).getByText('WO-0842', { exact: false }),
      ).toBeVisible()
    }
  })
}

test('工作区选中表格时选项栏溢出不会触发尺寸观察器错误', async ({ page }) => {
  await page.setViewportSize({ height: 850, width: 1600 })
  await page.goto(`${playground}?example=workspace&mode=editor`)
  const designer = page
    .frameLocator(runner)
    .frameLocator('iframe[title="Print Studio"]')
  const table = designer.getByRole('columnheader', {
    exact: true,
    name: '包裹',
  })
  await expect(table).toBeVisible({ timeout: 45000 })
  await table.evaluate((element) => {
    const view = element.ownerDocument.defaultView
    view?.addEventListener('error', (event) => {
      if (event.message.startsWith('ResizeObserver loop ')) {
        element.setAttribute('data-observer-error', event.message)
      }
    })
  })

  await table.click()
  await expect(designer.getByRole('button', { name: '更多属性' })).toBeVisible()
  const observerError = await table.evaluate(async (element) => {
    const view = element.ownerDocument.defaultView
    if (!view) {
      throw new Error('Missing designer iframe window')
    }
    await new Promise<void>((resolve) => {
      view.requestAnimationFrame(() => {
        view.requestAnimationFrame(() => resolve())
      })
    })
    return element.getAttribute('data-observer-error')
  })
  expect(observerError).toBeNull()
})

test('批量面单导出两份命名正确的 PDF', async ({ page }) => {
  await page.goto(`${playground}?example=batch-pdf`)
  const downloads: Download[] = []
  page.on('download', (download) => downloads.push(download))
  await page.getByRole('button', { name: '导出 PDF' }).click({ timeout: 45000 })
  await expect
    .poll(
      () => downloads.map((download) => download.suggestedFilename()).sort(),
      { timeout: 45000 },
    )
    .toEqual(['label-SF102600118.pdf', 'label-SF102600119.pdf'])
  const { PDFDocument } = await loadPdfLib()
  for (const download of downloads) {
    const file = await download.path()
    const pdf = await PDFDocument.load(await readFile(file))
    expect(pdf.getPageCount()).toBe(1)
    expect(pdf.getPage(0).getWidth()).toBeCloseTo((100 * 72) / 25.4)
    expect(pdf.getPage(0).getHeight()).toBeCloseTo((150 * 72) / 25.4)
  }
})

test('真实场景草稿按项目保存，文档预览仍运行原始示例', async ({ page }) => {
  await page.goto(playground)
  await expect(page.locator(status)).toHaveText('运行完成', { timeout: 45000 })
  await page.locator('input[type=file]').setInputFiles({
    buffer: Buffer.from(
      `export const input = { shipment: { tracking: 'DEMO-TEST-01' } }`,
    ),
    mimeType: 'text/typescript',
    name: 'data.ts',
  })
  await expect(
    printedPage(page).getByText('DEMO-TEST-01', { exact: true }).first(),
  ).toBeVisible({ timeout: 45000 })
  const picker = page.getByRole('combobox', { name: '示例' })
  await picker.selectOption('retail-receipt')
  await expect(page).toHaveURL(/example=retail-receipt/)
  await picker.selectOption('shipping-label')
  await expect(
    printedPage(page).getByText('DEMO-TEST-01', { exact: true }).first(),
  ).toBeVisible({ timeout: 45000 })
  await page.goto('/examples/shipping-label')
  const frame = page
    .locator('.ps-code-demo')
    .frameLocator('.ps-code-demo__iframe')
    .frameLocator(runner)
    .frameLocator(printPreview)
  await expect(
    frame.getByText('SF102600118', { exact: true }).first(),
  ).toBeVisible({ timeout: 45000 })
})
