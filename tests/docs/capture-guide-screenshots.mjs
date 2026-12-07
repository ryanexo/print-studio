import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'

// 采集设计器使用手册与核心特色功能页的真实截图。
// 用法：先启动文档预览（默认 http://127.0.0.1:4174），再执行
//   node tests/docs/capture-guide-screenshots.mjs [baseUrl]
const baseUrl = process.argv[2] ?? 'http://127.0.0.1:4174'
const frameSelector = 'iframe[title="Print Studio"]'
const BACKDROP_SVG = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1500">',
  '<rect width="1000" height="1500" fill="#ffffff"/>',
  '<rect x="40" y="40" width="920" height="120" fill="none" stroke="#9aa5b5" stroke-width="4"/>',
  '<text x="700" y="120" font-size="44" fill="#c2cad6" font-family="sans-serif">No. ________</text>',
  '<rect x="40" y="220" width="920" height="64" fill="none" stroke="#d5dce6" stroke-width="3"/>',
  '<rect x="40" y="284" width="920" height="64" fill="none" stroke="#d5dce6" stroke-width="3"/>',
  '<rect x="40" y="348" width="920" height="64" fill="none" stroke="#d5dce6" stroke-width="3"/>',
  '<rect x="40" y="412" width="920" height="64" fill="none" stroke="#d5dce6" stroke-width="3"/>',
  '<line x1="340" y1="220" x2="340" y2="476" stroke="#d5dce6" stroke-width="3"/>',
  '<line x1="640" y1="220" x2="640" y2="476" stroke="#d5dce6" stroke-width="3"/>',
  '<rect x="40" y="1180" width="420" height="240" fill="none" stroke="#9aa5b5" stroke-width="4"/>',
  '<text x="70" y="1290" font-size="44" fill="#c2cad6" font-family="sans-serif">发货人签字</text>',
  '<rect x="540" y="1180" width="420" height="240" fill="none" stroke="#9aa5b5" stroke-width="4"/>',
  '<text x="570" y="1290" font-size="44" fill="#c2cad6" font-family="sans-serif">客户签收</text>',
  '</svg>',
].join('')
const BACKDROP_SVG_URI = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(BACKDROP_SVG)}`

const outDir = 'docs/public/images/designer-guide'
mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch()
try {
  await captureFirstTemplate()
  await captureTemplateLibrary()
  await captureOverlay()
} finally {
  await browser.close()
}

async function newDesignerPage(path = '/designer/index.html') {
  const context = await browser.newContext({
    deviceScaleFactor: 2,
    viewport: { height: 1000, width: 1440 },
  })
  const page = await context.newPage()
  await page.goto(new URL(path, baseUrl).href)
  const designer = page.frameLocator(frameSelector)
  await designer
    .locator('[data-startup-loading]')
    .waitFor({ state: 'detached', timeout: 60_000 })
  await page.evaluate(() => document.fonts.ready)
  return { context, designer, page }
}

async function shot(page, name) {
  await page.screenshot({ path: `${outDir}/${name}` })
  console.log('saved', name)
}

async function openMenu(designer, name) {
  await designer.locator(`button[data-menu-label="${name}"]`).click()
}

/** 画布页面（纸张）的视口坐标与 px/mm 比例。 */
async function pageSurfaceBox(designer) {
  const surface = designer.locator('[data-test-part="page-surface"]').first()
  await surface.waitFor({ state: 'visible' })
  const box = await surface.boundingBox()
  if (!box) throw new Error('page surface not visible')
  return box
}

// ---------------------------------------------------------------------------
// 场景一：创建第一个模板（文件菜单 / 页面设置 / 文本 / 表格设置 / 属性面板 / 预览）
// ---------------------------------------------------------------------------
async function captureFirstTemplate() {
  const { context, designer, page } = await newDesignerPage()

  // 1. 文件菜单
  await openMenu(designer, '文件')
  await designer
    .getByRole('button', { exact: true, name: '新建文档' })
    .waitFor()
  await shot(page, 'first-template-file-menu.png')

  // 2. 新建文档（欢迎模板有内容时确认替换）
  await designer.getByRole('button', { exact: true, name: '新建文档' }).click()
  const confirm = designer.getByRole('button', {
    exact: true,
    name: '确认新建',
  })
  if (await confirm.count()) await confirm.click()
  await page.waitForTimeout(3_500) // 等待「已新建空白文档」提示消失

  // 3. 页面设置：模板切「不使用模板」后填 210 × 140，边距 10/12/10/12
  await openMenu(designer, '页面')
  await designer.getByRole('button', { exact: true, name: '页面设置…' }).click()
  const dialog = designer.getByRole('dialog')
  await dialog.getByText('页面设置', { exact: true }).first().waitFor()
  const inputs = dialog.locator('input')
  // 输入顺序（以 dump 校准）：名称、模板、预设、宽度、高度、上、右、下、左
  await inputs.nth(1).click()
  await designer.getByText('不使用模板', { exact: true }).last().click()
  await page.waitForTimeout(300)
  await inputs.nth(2).click()
  await designer.getByText('自定义', { exact: true }).last().click()
  await page.waitForTimeout(300)
  const fills = { 3: '210', 4: '140', 5: '10', 6: '12', 7: '10', 8: '12' }
  for (const [index, value] of Object.entries(fills)) {
    await inputs.nth(Number(index)).fill(value)
  }
  await page.waitForTimeout(300)
  await shot(page, 'first-template-page-settings.png')
  await dialog.getByRole('button', { exact: true, name: '应用' }).click()
  await page.waitForTimeout(600)

  // 4. 标题文本：文本工具拖出区域，在属性面板填写内容
  const box = await pageSurfaceBox(designer)
  await designer.getByRole('button', { exact: true, name: '文本（T）' }).click()
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.08)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.16, {
    steps: 8,
  })
  await page.mouse.up()
  await page.waitForTimeout(500)

  // 双击进入行内编辑：退格清除默认文本，输入标题后回车提交
  await page.mouse.dblclick(box.x + box.width * 0.42, box.y + box.height * 0.12)
  await page.waitForTimeout(600)
  for (let i = 0; i < 8; i += 1) await page.keyboard.press('Backspace')
  await page.keyboard.type('收款收据')
  await page.waitForTimeout(300)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(400)
  await shot(page, 'first-template-text.png')

  // 5. 表格：拖出明细表并打开元素设置的「表格结构」
  await designer.getByRole('button', { exact: true, name: '表格（G）' }).click()
  await page.mouse.move(box.x + box.width * 0.12, box.y + box.height * 0.3)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.88, box.y + box.height * 0.72, {
    steps: 8,
  })
  await page.mouse.up()
  await page.waitForTimeout(400)
  // 右键打开元素设置
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5, {
    button: 'right',
  })
  await page.waitForTimeout(400)
  const settings = designer
    .getByRole('button', { exact: true, name: '元素设置…' })
    .first()
  if (await settings.count()) {
    await settings.click()
    await page.waitForTimeout(600)
    const structure = designer
      .getByRole('dialog')
      .getByText('表格结构', { exact: true })
      .first()
    if (await structure.count()) await structure.click()
    await page.waitForTimeout(400)
    await shot(page, 'first-template-table.png')
    const confirmButton = designer
      .getByRole('dialog')
      .getByRole('button', { exact: true, name: '确认' })
    if (await confirmButton.count()) await confirmButton.click()
  } else {
    console.log('[warn] 元素设置 entry missing; skip table shot')
  }
  await page.waitForTimeout(300)

  // 6. 属性面板：画布点选标题文本后整体截图
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.12)
  await page.waitForTimeout(400)
  await shot(page, 'property-panel.png')

  // 7. 打印预览
  await openMenu(designer, '文件')
  await designer.getByRole('button', { exact: true, name: '打印预览…' }).click()
  await designer.getByText('预览已就绪').waitFor({ timeout: 30_000 })
  await page.waitForTimeout(400)
  await shot(page, 'first-template-preview.png')
  await context.close()
}

// ---------------------------------------------------------------------------
// 场景二：模板库
// ---------------------------------------------------------------------------
async function captureTemplateLibrary() {
  const { context, designer, page } = await newDesignerPage()
  await designer.getByRole('button', { name: '模板库' }).click()
  await designer
    .getByText('增值税电子普通发票', { exact: true })
    .first()
    .waitFor({ timeout: 30_000 })
  await page.waitForTimeout(600)
  await shot(page, 'template-library.png')
  await context.close()
}

// ---------------------------------------------------------------------------
// 场景三：套打（底单图 + 动态内容对位 + 隐藏底单后预览）
// ---------------------------------------------------------------------------

async function captureOverlay() {
  const { context, designer, page } = await newDesignerPage(
    '/designer/index.html?example=shipping-label',
  )
  const box = await pageSurfaceBox(designer)

  // 1. 图片工具铺满整页作为底单
  await designer.getByRole('button', { exact: true, name: '图片（I）' }).click()
  await page.mouse.move(box.x + 2, box.y + 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width - 2, box.y + box.height - 2, {
    steps: 8,
  })
  await page.mouse.up()
  await page.waitForTimeout(500)

  // 2. 选项栏填入底单来源（图片来源输入仅在元素选中时出现）
  const sourceInput = designer
    .getByLabel('图片来源')
    .getByRole('textbox')
    .first()
  if ((await sourceInput.count()) === 0) {
    console.log('[warn] options-bar source input missing; debug shot')
    await shot(page, 'debug-overlay.png')
  } else {
    await sourceInput.fill(BACKDROP_SVG_URI)
    await page.waitForTimeout(800)
  }

  // 3. 右键 → 元素设置，重命名为「底单」
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, {
    button: 'right',
  })
  await page.waitForTimeout(400)
  await designer
    .getByRole('button', { exact: true, name: '元素设置…' })
    .first()
    .click()
  await page.waitForTimeout(600)
  const settingsDialog = designer.getByRole('dialog')
  const nameInput = settingsDialog.locator('input').first()
  await nameInput.fill('底单')
  await settingsDialog
    .getByRole('button', { exact: true, name: '确认' })
    .click()
  await page.waitForTimeout(500)

  // 4. 置于底层（排版 → 图层子菜单）并开启数据预览
  await openMenu(designer, '排版')
  await designer
    .getByRole('button', { exact: true, name: '图层' })
    .first()
    .click()
  await page.waitForTimeout(300)
  await designer
    .getByRole('button', { exact: true, name: '置于底层' })
    .first()
    .click()
  await page.waitForTimeout(400)
  await designer
    .getByRole('checkbox', { name: '数据预览' })
    .click({ force: true })
  await page.waitForTimeout(500)
  await shot(page, 'overlay-canvas.png')

  // 4. 从图层面板的「更多操作」隐藏底单，打印预览仅剩动态内容
  await designer.getByRole('button', { name: '更多操作：底单' }).click()
  await page.waitForTimeout(400)
  await designer
    .getByRole('button', { exact: true, name: '隐藏' })
    .last()
    .click()
  await page.waitForTimeout(500)
  await openMenu(designer, '文件')
  await designer.getByRole('button', { exact: true, name: '打印预览…' }).click()
  await designer.getByText('预览已就绪').waitFor({ timeout: 30_000 })
  await page.waitForTimeout(400)
  await shot(page, 'overlay-preview.png')
  await context.close()
}
