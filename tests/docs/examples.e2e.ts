import type { Download, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { loadBuiltinDocument } from '@printstack/print-studio'
import { readFile } from 'node:fs/promises'

import { loadPdfLib } from '../../packages/print-studio/src/core/render/pdf-lib-loader'

async function readDownload(download: Download) {
  const stream = await download.createReadStream()
  const chunks: Buffer[] = []
  for await (const chunk of stream) {
    chunks.push(Buffer.from(chunk))
  }
  return Buffer.concat(chunks)
}

function openCasePreview(page: Page, example: string) {
  const params = new URLSearchParams({ example, mode: 'preview' })
  return page.goto(`/playground/index.html?${params}`)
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

test('首例可保存恢复，且页面卸载后可以重新创建', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await openCasePreview(page, 'workspace')
  const designer = page.frameLocator('iframe[title="Print Studio"]')
  await expect(
    page.getByRole('button', { exact: true, name: '保存模板' }),
  ).toBeVisible({ timeout: 20000 })
  await expect(
    designer.getByText('欢迎来到', { exact: false }).first(),
  ).toBeVisible({ timeout: 20000 })
  await page.getByRole('button', { exact: true, name: '保存模板' }).click()
  await expect(page.getByText('模板已保存', { exact: true })).toBeVisible()
  const savedName = await page.evaluate(() => {
    const saved = JSON.parse(
      localStorage.getItem('print-studio:notice') ?? 'null',
    )
    const originalName = saved.name
    saved.name = '浏览器恢复验收'
    localStorage.setItem('print-studio:notice', JSON.stringify(saved))
    return originalName
  })
  expect(savedName).toBe('欢迎模板（横向 A4）')
  await page.getByRole('button', { exact: true, name: '恢复模板' }).click()
  await expect(page.getByText('模板已恢复', { exact: true })).toBeVisible()
  await expect(
    designer.getByText('浏览器恢复验收', { exact: true }).first(),
  ).toBeVisible()
  await page.reload()
  await expect(
    designer.getByText('欢迎模板（横向 A4）', { exact: false }).first(),
  ).toBeVisible()
  await page.getByRole('button', { exact: true, name: '恢复模板' }).click()
  await expect(
    designer.getByText('浏览器恢复验收', { exact: true }).first(),
  ).toBeVisible()
  expect(errors).toEqual([])
})

for (const scenario of [
  { id: 'empty', minimumPages: 1, text: '张女士' },
  { id: 'long', minimumPages: 1, text: '明细结束标记' },
  { id: 'pages', minimumPages: 2, text: '商品-45' },
]) {
  test(`输出实际结果：${scenario.id}`, async ({ page }) => {
    await openCasePreview(page, 'output')
    await page.getByLabel('数据场景').selectOption(scenario.id)
    await page.getByRole('button', { name: '运行 HTML' }).click()
    await expect(page.getByRole('status')).toContainText('运行完成；告警 0 条')
    const result = page.frameLocator('iframe[title="HTML 输出结果"]')
    await expect(result.locator('body')).toContainText(scenario.text)
    await expect(result.locator('body')).not.toContainText('undefined')
    const pages = result.locator('[data-print-page]')
    await expect(pages.first()).toHaveAttribute(
      'style',
      /width:100mm;height:120mm/,
    )
    await expect(result.locator('body')).not.toContainText('NaN')
    const image = result.locator('img').first()
    await expect
      .poll(() =>
        image.evaluate(
          (element: HTMLImageElement) =>
            element.complete && element.naturalWidth > 0,
        ),
      )
      .toBe(true)
    await result.locator('body').evaluate(async () => {
      await document.fonts.ready
    })
    await expect(result.locator('th').first()).toHaveCSS(
      'font-family',
      /Microsoft YaHei/,
    )
    expect(await pages.count()).toBeGreaterThanOrEqual(scenario.minimumPages)
    if (scenario.id === 'pages') {
      await expect(result.locator('body')).toContainText('商品-1')
      await expect(result.getByText('商品-45', { exact: true })).toHaveCount(1)
    }
    if (scenario.id === 'long') {
      await expect(result.locator('body')).toContainText(
        '需要换行的客户名称'.repeat(12),
      )
    }
  })
}

test('预览可关闭并重新打开，PDF 下载包含实际文件', async ({ page }) => {
  await openCasePreview(page, 'output')
  const container = page.getByTestId('preview-container')
  const openIframePreview = page.getByRole('button', {
    exact: true,
    name: '打开 iframe 预览',
  })
  await openIframePreview.click()
  await expect(container.locator('iframe')).toHaveCount(1)
  await page.getByRole('button', { exact: true, name: '关闭预览' }).click()
  await expect(container.locator('iframe')).toHaveCount(0)
  await openIframePreview.click()
  await expect(container.locator('iframe')).toHaveCount(1)
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { exact: true, name: '导出 PDF' }).click()
  const download = await downloading
  expect(download.suggestedFilename()).toBe('output-case.pdf')
  const pdf = await readDownload(download)
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
  expect(pdf.length).toBeGreaterThan(1000)
  expect(pdf.toString('latin1')).toContain('/Subtype /Image')
  await expect(page.getByRole('status')).toContainText('PDF 已生成；告警 0 条')
})

test('自定义属性、布局面板和分页输出', async ({ page }) => {
  await openCasePreview(page, 'extension')
  const designer = page.frameLocator('iframe[title="Print Studio"]')
  await expect(
    designer.getByText('当前选中 1 个元素', { exact: true }),
  ).toBeVisible({ timeout: 20000 })
  await designer
    .locator('[data-startup-loading]')
    .waitFor({ state: 'detached' })
  await page.getByRole('button', { name: '运行色带 HTML' }).click()
  const result = page.frameLocator('iframe[title="色带 HTML 输出"]')
  await expect(result.locator('[data-print-page]')).toHaveCount(2)
  const rowCount = result.locator('div[style*="border-bottom"]')
  await expect(rowCount).toHaveCount(12)
  const firstPageBands = result
    .locator('[data-print-page]')
    .first()
    .locator('div[style*="border-bottom"]')
  await expect(firstPageBands).toHaveCount(9)
  await expect(result.locator('[data-print-page]').first()).toHaveAttribute(
    'style',
    /width:100mm;height:120mm/,
  )
  const rowsInput = designer
    .locator('[data-component="designer-field"]')
    .filter({ has: designer.getByText('色带数量', { exact: true }) })
    .getByRole('textbox')
  await rowsInput.fill('25')
  await rowsInput.press('Tab')
  await page.getByRole('button', { name: '运行色带 HTML' }).click()
  await expect(result.locator('[data-print-page]')).toHaveCount(3)
  await expect(result.locator('div[style*="border-bottom"]')).toHaveCount(25)
  const yInput = designer
    .locator('[data-component="designer-field"]')
    .filter({ has: designer.getByText('Y', { exact: true }) })
    .getByRole('textbox')
  await yInput.fill('0')
  await yInput.press('Tab')
  await expect(yInput).toHaveValue('10')
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出色带 PDF' }).click()
  const download = await downloading
  const pdf = await readDownload(download)
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
  const { PDFDocument } = await loadPdfLib()
  expect((await PDFDocument.load(pdf)).getPageCount()).toBe(3)
})

test('无效打印数据可修正后重新运行', async ({ page }) => {
  await openCasePreview(page, 'output')
  const input = page.getByRole('textbox', { name: '打印数据（JSON）' })
  await input.fill('[]')
  await page.getByRole('button', { name: '运行 HTML' }).click()
  await expect(page.getByRole('status')).toContainText(
    '打印数据必须是 JSON 对象',
  )
  await expect(page.getByRole('button', { name: '运行 HTML' })).toBeEnabled()
  await page.getByLabel('数据场景').selectOption('pages')
  await page.getByRole('button', { name: '运行 HTML' }).click()
  await expect(page.getByRole('status')).toContainText('运行完成')
})

test('文档容器可重置，导航离开后移除运行容器', async ({ page }) => {
  await page.goto('/getting-started/quick-start')
  const demoFrame = page.locator('iframe[title="嵌入设计器与保存恢复演示"]')
  await demoFrame.scrollIntoViewIfNeeded()
  const demo = demoFrame.contentFrame()
  await expect(
    demo.getByRole('button', { exact: true, name: '保存模板' }),
  ).toBeVisible({ timeout: 60000 })
  const card = page.locator('.ps-code-demo').filter({ has: demoFrame })
  await expect(card.locator('pre.shiki .line').first()).toContainText('import')
  const code = await card.locator('.ps-code-demo__code').boundingBox()
  const frame = await demoFrame.boundingBox()
  if (!code || !frame) {
    throw new Error('未找到代码区或预览区')
  }
  expect(code.x + code.width).toBeLessThanOrEqual(frame.x + 1)
  await demo.getByRole('button', { exact: true, name: '保存模板' }).click()
  await expect(demo.getByText('模板已保存', { exact: true })).toBeVisible()
  await page
    .getByRole('button', { exact: true, name: '重置预览' })
    .first()
    .click()
  await expect(
    demo.getByText('可以编辑、保存或预览', { exact: false }),
  ).toBeVisible()
  await page
    .getByRole('link', { exact: true, name: '模板与设计' })
    .first()
    .click()
  await expect(
    page.locator('iframe[title="嵌入设计器与保存恢复演示"]'),
  ).toHaveCount(0)
})

for (const runner of [
  { button: '生成客户通知单', id: 'code-first', status: 'HTML 已生成' },
  { button: '页面与元素操作', id: 'studio', status: '页面与元素操作完成' },
  { button: '注入数据输出 HTML', id: 'elements', status: '输出完成；告警' },
  { button: '查看已配置数据源', id: 'document', status: '共 2 个数据源' },
  { button: '页面模板与奇偶页', id: 'layout', status: '并应用到 2 个页面' },
  { button: '搭建订单文档并输出', id: 'order', status: '订单文档输出完成' },
  {
    button: '统一错误提示与记录',
    id: 'errors',
    status: '领域异常已转换为用户提示并记录',
  },
  {
    button: '搭建商品标签模板',
    id: 'labels',
    status: '商品标签模板搭建完成',
  },
  {
    button: '批量生成快递面单 PDF',
    id: 'batch-export',
    status: '批量导出完成',
  },
]) {
  test(`案例可运行：${runner.id}`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await openCasePreview(page, runner.id)
    await page.getByRole('button', { exact: true, name: runner.button }).click()
    await expect(page.getByRole('status')).toContainText(runner.status, {
      timeout: 30000,
    })
    expect(errors).toEqual([])
  })
}

// 从编辑器切换器确认这些文档预览 ID 仍指向对应的源码示例。
for (const alias of [
  { id: 'quick-start', label: '快速开始：第一张模板' },
  { id: 'data-binding', label: '数据源与表达式绑定' },
  { id: 'order-full', label: '销售订单' },
  { id: 'mount-designer', label: '挂载可视化设计器' },
  { id: 'preview', label: '打印预览：两种模式' },
  { id: 'print', label: '浏览器打印' },
]) {
  test(`案例 id 正确解析：${alias.id}`, async ({ page }) => {
    await page.goto(`/playground/index.html?mode=editor&example=${alias.id}`)
    await expect(page.locator('.ps-pg-editor__select')).toHaveValue(alias.id)
    await expect(
      page.locator('.ps-pg-editor__select option:checked'),
    ).toHaveText(alias.label)
  })
}

test('designer 预览在直接调用和文档嵌套时不滚动宿主页面', async ({ page }) => {
  for (const embedded of [false, true]) {
    await page.goto(
      embedded
        ? '/output/preview-and-print'
        : '/playground/index.html?example=preview&mode=preview',
    )
    if (!embedded) {
      await page.evaluate(() => {
        const spacer = document.createElement('div')
        spacer.style.height = '2000px'
        document.body.append(spacer)
      })
    }
    const example = embedded
      ? page.frameLocator(
          'iframe[title="轻量 iframe 预览与独立完整打印预览演示"]',
        )
      : page
    const button = example.getByRole('button', {
      exact: true,
      name: 'designer 模式完整打印预览',
    })
    await expect(button).toBeVisible()
    await button.scrollIntoViewIfNeeded()
    const initialScroll = await page.evaluate(() => window.scrollY)
    await button.evaluate((element: HTMLButtonElement) => element.click())
    await expect(example.getByRole('status')).toContainText('designer 模式', {
      timeout: 30000,
    })
    const designer = example.frameLocator('iframe[title="Print Studio"]')
    await expect(
      designer.locator('[data-component="preview-dialog__page-input"]'),
    ).toBeEnabled()
    expect(await page.evaluate(() => window.scrollY)).toBe(initialScroll)
  }
})

test('预览案例支持遮罩、容器与 designer 模式并正确释放', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await openCasePreview(page, 'preview')
  const container = page.getByTestId('preview-container')

  await page
    .getByRole('button', { exact: true, name: 'designer 模式完整打印预览' })
    .click()
  await expect(
    page.getByRole('status').filter({ hasText: 'designer 模式' }),
  ).toBeVisible({ timeout: 30000 })
  await expect(container.locator('iframe')).toHaveCount(1)
  await page.getByRole('button', { exact: true, name: '关闭预览' }).click()
  await expect(container.locator('iframe')).toHaveCount(0)

  await page
    .getByRole('button', { exact: true, name: '预览（全屏遮罩）' })
    .click()
  // 全屏遮罩由库挂载到 body，关闭按钮 aria-label 为「关闭打印预览」
  const overlayClose = page.getByRole('button', { name: '关闭打印预览' })
  await expect(overlayClose).toBeVisible({ timeout: 30000 })
  await overlayClose.click()
  await expect(page.getByRole('button', { name: '关闭打印预览' })).toHaveCount(
    0,
  )
  expect(errors).toEqual([])
})

test('打印案例可提交打印任务', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await openCasePreview(page, 'print')
  await page
    .getByRole('button', { exact: true, name: '调起浏览器打印对话框' })
    .click()
  await expect(
    page.getByRole('status').filter({ hasText: '打印任务已提交' }),
  ).toBeVisible({ timeout: 30000 })
  expect(errors).toEqual([])
})

test('纯输出案例可反序列化并下载 PDF', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await openCasePreview(page, 'renderer')
  const downloading = page.waitForEvent('download')
  await page
    .getByRole('button', { exact: true, name: '反序列化模板并输出 HTML / PDF' })
    .click()
  const download = await downloading
  expect(download.suggestedFilename()).toBe('renderer-demo.pdf')
  await expect(page.getByRole('status')).toContainText('反序列化与输出完成', {
    timeout: 30000,
  })
  const result = page.frameLocator('iframe[title="HTML 输出结果"]')
  await expect(result.locator('[data-print-page]')).toHaveCount(14)
  await expect(result.locator('body')).toContainText('商品 1')
  await expect(result.locator('body')).toContainText('商品 45')
  expect(errors).toEqual([])
})

test('纯输出编辑案例显示模板内容', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/playground/index.html?mode=editor&example=renderer')
  const runner = page.frameLocator('iframe[title="Playground 运行预览"]')
  await expect(runner.locator('[data-print-page]')).toHaveCount(1, {
    timeout: 30000,
  })
  await expect(runner.locator('body')).toContainText('A 区 · 货架 03-2')
  await expect(runner.locator('body')).toContainText('A03202600118')
  expect(errors).toEqual([])
})

test('事件案例可输出事件日志', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await openCasePreview(page, 'events')
  await page.getByRole('button', { exact: true, name: '新增页面' }).click()
  const log = page.locator('pre')
  await expect(log).toContainText('page:added', { timeout: 15000 })
  await expect(log).toContainText('document:changed', { timeout: 15000 })
  expect(errors).toEqual([])
})

test('命令式挂载案例可挂载与卸载设计器', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await openCasePreview(page, 'mount')
  await page.getByRole('button', { exact: true, name: '挂载设计器' }).click()
  await expect(
    page.getByText('设计器已挂载；控制台输出状态快照', { exact: true }),
  ).toBeVisible({ timeout: 30000 })
  await expect(page.locator('iframe[title="Print Studio"]')).toHaveCount(1)
  await page.getByRole('button', { exact: true, name: '卸载' }).click()
  await expect(page.getByText('设计器已卸载', { exact: true })).toBeVisible()
  await expect(page.locator('iframe[title="Print Studio"]')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('插件与自定义元素案例可添加元素并输出', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await openCasePreview(page, 'customization')
  await page.getByRole('button', { exact: true, name: '添加品牌色块' }).click()
  await expect(page.getByRole('status')).toContainText('已添加品牌色块')
  await page.getByRole('button', { exact: true, name: '输出 HTML' }).click()
  await expect(page.getByRole('status')).toContainText('HTML 已生成')
  const result = page.frameLocator('iframe[title="自定义元素 HTML 输出"]')
  await expect(result.locator('div[style*="#164b85"]')).toHaveCount(2)
  expect(errors).toEqual([])
})

test('设计器状态案例实时更新状态面板', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await openCasePreview(page, 'state')
  await expect(page.getByTestId('state-dirty')).toHaveText('否', {
    timeout: 30000,
  })
  await expect(page.getByTestId('state-can-undo')).toHaveText('否')
  await page.getByRole('button', { exact: true, name: '添加文本' }).click()
  await expect(page.getByTestId('state-dirty')).toHaveText('是')
  await expect(page.getByTestId('state-can-undo')).toHaveText('是')
  await page.getByRole('button', { exact: true, name: '撤销' }).click()
  await expect(page.getByTestId('state-can-undo')).toHaveText('否')
  await expect(page.getByTestId('state-can-redo')).toHaveText('是')
  expect(errors).toEqual([])
})

test('Playground 默认同时展示代码、运行预览和控制台日志', async ({ page }) => {
  await page.goto('/playground/index.html')
  await expect(page.getByLabel('示例')).toHaveValue('quick-start')
  const code = page.locator('[data-test-part="pg-monaco"] .view-line')
  await expect(code.first()).toContainText('createDesigner', {
    timeout: 30000,
  })
  const runner = page.frameLocator('iframe[title="Playground 运行预览"]')
  await expect(runner.locator('[data-print-page]')).toBeVisible({
    timeout: 60000,
  })
  await expect(
    page.locator('[data-test-part="pg-editor__status"]'),
  ).toContainText('运行完成')
  await expect(
    page.locator('[data-test-part="pg-editor__log"]').first(),
  ).toContainText('模板 JSON')
})

test('窄屏 Playground 可切换文件且保留运行预览', async ({ page }) => {
  await page.setViewportSize({ height: 800, width: 390 })
  await page.goto('/playground/index.html?example=shelf-label')
  await page.getByRole('button', { exact: true, name: 'main.js' }).click()
  await expect(page.locator('.monaco-editor')).toHaveAttribute(
    'data-uri',
    'file:///project/main.js',
  )
  await expect(
    page
      .frameLocator('iframe[title="Playground 运行预览"]')
      .locator('[data-print-page]')
      .first(),
  ).toBeVisible({ timeout: 60000 })
})

test('源码预览在窄屏和宽屏均占满可用网格', async ({ page }) => {
  await page.goto(
    '/playground/index.html?mode=preview&source=1&example=quick-start',
  )
  const runner = page.locator('iframe[title="Playground 运行预览"]')
  await expect(runner.contentFrame().locator('[data-print-page]')).toBeVisible({
    timeout: 60000,
  })
  await expect(page.locator('.monaco-editor')).toHaveCount(0)
  for (const width of [390, 1100]) {
    await page.setViewportSize({ height: 720, width })
    await expect
      .poll(async () => {
        const box = await runner.boundingBox()
        return box !== null && box.width > width * 0.9 && box.height > 600
      })
      .toBe(true)
  }
})

// 案例与示例统一：以下案例在编辑模式都有可运行的同名示例。
// 无错误案例验证运行完成后控制台输出关键日志；设计器/事件类案例验证关键交互。
for (const example of [
  { id: 'code-first', log: 'HTML 已生成' },
  { id: 'studio', log: '全选元素数' },
  { id: 'document', log: '已保存并重新加载' },
  { id: 'layout', log: '双面报告渲染页数' },
  { id: 'output', log: '跨页明细页数' },
  { id: 'extension', log: '色带 HTML 输出完成' },
  { id: 'errors', log: '领域异常已转换为用户提示并记录' },
  { id: 'state', log: '添加文本 / 撤销后观察右侧状态面板' },
  { id: 'order', log: '订单文档输出完成' },
]) {
  test(`编辑模式示例可运行：${example.id}`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(`/playground/index.html?mode=editor&example=${example.id}`)
    await expect(
      page.locator('[data-test-part="pg-editor__status"]'),
    ).toContainText('运行完成', {
      timeout: 60000,
    })
    await expect(
      page
        .locator('[data-test-part="pg-editor__log"]')
        .filter({ hasText: example.log })
        .first(),
    ).toBeVisible({ timeout: 30000 })
    expect(errors).toEqual([])
  })
}

test('编辑模式事件示例可触发事件日志', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/playground/index.html?mode=editor&example=events')
  const runner = page.frameLocator('iframe[title="Playground 运行预览"]')
  await runner.getByRole('button', { exact: true, name: '新增页面' }).click()
  // 事件日志展示在沙箱内的日志面板，不走宿主控制台
  await expect(runner.locator('pre')).toContainText('page:added', {
    timeout: 30000,
  })
  expect(errors).toEqual([])
})

// 设计器类示例直接 studio.mount({ el: document.body })，沙箱 body 必须有明确
// 高度，否则挂载产物 height:100% 塌陷为 0，预览区设计器不可用。
for (const example of [
  { id: 'workspace', text: '欢迎来到' },
  { id: 'mount-designer', text: '试试在下方设计器里直接编辑' },
]) {
  test(`编辑模式设计器示例撑满预览区：${example.id}`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(`/playground/index.html?mode=editor&example=${example.id}`)
    const runner = page.frameLocator('iframe[title="Playground 运行预览"]')
    const designerFrame = runner.locator('iframe[title="Print Studio"]')
    await expect(designerFrame).toBeVisible({ timeout: 60000 })
    const fillsViewport = await designerFrame.evaluate((frame) => {
      const sandbox = frame.ownerDocument.documentElement
      return (
        frame.clientHeight > 200 && frame.clientHeight === sandbox.clientHeight
      )
    })
    expect(fillsViewport).toBe(true)
    const designer = runner.frameLocator('iframe[title="Print Studio"]')
    await expect(
      designer.getByText(example.text, { exact: false }).first(),
    ).toBeVisible({ timeout: 30000 })
    expect(errors).toEqual([])
  })
}

test('编辑器沙盒只读文件不可覆盖，示例修改可恢复', async ({ page }) => {
  await page.goto('/playground/index.html?mode=editor&example=code-first')
  await expect(
    page.locator('[data-test-part="pg-editor__status"]'),
  ).toContainText('运行完成', {
    timeout: 60000,
  })
  await page.getByRole('button', { exact: true, name: 'index.html' }).click()
  await expect(
    page.locator('[data-test-part="pg-editor__file-ro"]'),
  ).toHaveText('只读')
  await expect(page.locator('.monaco-editor')).toHaveAttribute(
    'data-uri',
    /index\.html$/,
  )
  page.once('dialog', (dialog) => dialog.accept('index.html'))
  await page.getByTitle('新建文件', { exact: true }).click()
  await expect(
    page.getByRole('button', { exact: true, name: 'index.html' }),
  ).toHaveCount(1)

  await page.getByRole('button', { exact: true, name: 'main.js' }).click()
  await expect(page.locator('.monaco-editor')).toHaveAttribute(
    'data-uri',
    /main\.js$/,
  )
  page.once('dialog', (dialog) => dialog.accept('review.js'))
  await page.getByTitle('新建文件', { exact: true }).click()
  await expect
    .poll(() =>
      page.evaluate(async () => {
        return new Promise((resolve, reject) => {
          const request = indexedDB.open('print-studio-playground', 1)
          request.onerror = () => reject(request.error)
          request.onsuccess = () => {
            const database = request.result
            const read = database
              .transaction('editor-projects')
              .objectStore('editor-projects')
              .get('pg-editor:code-first')
            read.onerror = () => reject(read.error)
            read.onsuccess = () => {
              resolve(
                Boolean(read.result?.files && 'review.js' in read.result.files),
              )
              database.close()
            }
          }
        })
      }),
    )
    .toBe(true)
  await page.reload()
  await expect(
    page.getByRole('button', { exact: true, name: 'review.js' }),
  ).toBeVisible()
})

for (const example of ['order', 'output', 'extension']) {
  test('编辑模式 PDF 按钮可用：' + example, async ({ page }) => {
    await page.goto('/playground/index.html?mode=editor&example=' + example)
    await expect(
      page.locator('[data-test-part="pg-editor__status"]'),
    ).toContainText('运行完成', {
      timeout: 60000,
    })
    const runner = page.frameLocator('iframe[title="Playground 运行预览"]')
    const downloading = page.waitForEvent('download')
    await runner.getByRole('button', { name: /导出.*PDF/ }).click()
    const download = await downloading
    const pdf = await readDownload(download)
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
  })
}

for (const example of [
  {
    id: 'product-label',
    pages: 1,
    text: '清洁卡',
  },
  {
    id: 'warehouse-order',
    pages: 1,
    text: 'CK-2026-0118',
  },
  {
    id: 'sales-order',
    text: 'SO-2026-001',
  },
  {
    id: 'shelf-label',
    pages: 1,
    text: '库位：A-03-2-03',
  },
  {
    id: 'shipping-label',
    pages: 1,
    text: '运单号：SF102600118',
  },
  {
    id: 'batch-codes',
    pages: 2,
    text: '资产 016',
  },
  {
    id: 'multi-page-report',
    pages: 4,
    text: '第 4 / 4 页',
  },
  {
    id: 'batch-pdf',
    pages: 1,
    text: '运单号：SF102600118',
  },
]) {
  test(`业务案例可运行并显示 HTML 输出：${example.id}`, async ({ page }) => {
    test.setTimeout(90000)
    await page.goto(`/examples/${example.id}.html`)
    const embed = page.locator('iframe[src*="mode=preview"]')
    await embed.scrollIntoViewIfNeeded()
    const playground = embed.contentFrame()
    await expect(playground.getByRole('status')).toContainText('运行完成', {
      timeout: 60000,
    })
    await expect(playground.locator('.monaco-editor')).toHaveCount(0)
    if (example.id === 'shelf-label') {
      const source = await readFile(
        'docs/examples/snippets/shelf-label.ts',
        'utf8',
      )
      const code = page.locator('.ps-code-demo pre.shiki')
      await expect(code).toBeVisible()
      await expect(
        page.getByRole('button', { exact: true, name: 'shelf-label.ts' }),
      ).toHaveAttribute('aria-pressed', 'true')
      await page.getByRole('button', { exact: true, name: 'main.js' }).click()
      await expect(code).toContainText('./shelf-label')
      await page
        .getByRole('button', { exact: true, name: 'shelf-label.ts' })
        .click()
      await expect
        .poll(async () => (await code.innerText()).trimEnd())
        .toBe(source.replaceAll('\r\n', '\n').trimEnd())
      const link = page.getByRole('link', { name: '在 Playground 中打开' })
      await expect(link).toHaveAttribute(
        'href',
        /mode=editor&example=shelf-label$/,
      )
      const opened = page.waitForEvent('popup')
      await link.click()
      const editor = await opened
      await expect(editor.locator('.monaco-editor')).toHaveAttribute(
        'data-uri',
        'file:///project/shelf-label.ts',
      )
      await editor.close()
    }
    const runner = playground.frameLocator(
      'iframe[title="Playground 运行预览"]',
    )
    const pages = runner.locator('[data-print-page]')
    if (example.pages !== undefined) {
      await expect(pages).toHaveCount(example.pages)
      if (example.id === 'multi-page-report') {
        await expect(runner.getByText('本页小计', { exact: true })).toHaveCount(
          example.pages,
        )
      }
    }
    await expect(runner.locator('body')).toContainText(example.text)
    await expect(
      playground.getByRole('button', { exact: true, name: '打印' }),
    ).toBeVisible()
    const exportPdf = playground.getByRole('button', {
      exact: true,
      name: '导出 PDF',
    })
    await expect(exportPdf).toBeVisible()
    if (example.id === 'shelf-label') {
      const downloading = page.waitForEvent('download')
      await exportPdf.click()
      const download = await downloading
      expect(download.suggestedFilename()).toBe('shelf-label.pdf')
      const pdf = await readDownload(download)
      expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
    }
    if (example.id === 'batch-pdf') {
      const downloads = new Map<string, Download>()
      page.on('download', (download) => {
        downloads.set(download.suggestedFilename(), download)
      })
      await runner.getByRole('button', { name: '生成并下载 PDF' }).click()
      await expect
        .poll(() => Array.from(downloads.keys()).sort())
        .toEqual(['label-SF102600118.pdf', 'label-SF102600119.pdf'])
      for (const download of downloads.values()) {
        const pdf = await readDownload(download)
        expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
      }
    }
  })
}
