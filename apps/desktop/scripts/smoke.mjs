import { createPrintClient, PRINT_CLIENT_PATH } from '@printstack/bridge'
import { execFile } from 'node:child_process'
import {
  lstat,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { PDFDocument, rgb } from 'pdf-lib'
import { _electron as electron } from 'playwright'
import { WebSocket } from 'ws'

import desktopPackage from '../package.json' with { type: 'json' }
import {
  assertPreviewPagination,
  cancelPrintPreview,
  minimumPrintViewport,
} from './electron-test-preview.mjs'
import { waitForClientWindow } from './electron-test-window.mjs'
import { prepareSmokeProfile, selectSmokePort } from './smoke-profile.mjs'

/** 检查未启用时的升级说明，并验证关闭对话框后恢复键盘焦点。 */
async function checkUpdateEntry(page) {
  const settingsTabs = page.locator('[data-sticky-tabs]')
  await settingsTabs.getByText('关于', { exact: true }).click()
  const install = page.getByRole('button', { exact: true, name: '软件升级' })
  await install.press('Enter')
  const dialog = page.getByRole('dialog', { name: '软件升级' })
  await dialog
    .getByText('此客户端未启用离线升级，请从部署方获取安装包。')
    .waitFor()
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  await page.waitForFunction(
    (button) => document.activeElement === button,
    await install.elementHandle(),
  )
  await settingsTabs.getByText('常规', { exact: true }).click()
}

/** 校验工作区表面与导航选中态使用对应主题色。 */
async function checkWorkspaceAccent(page) {
  await page.mouse.move(0, 0)
  await page.waitForFunction(() => {
    const elements = [
      ['.window-titlebar', '--color-panel'],
      ['.client-sidebar', '--color-panel'],
      ['.client-sidebar [aria-current="page"]', '--color-selected'],
      ['.overview-card', '--color-panel'],
    ]
    const swatch = document.createElement('span')
    document.body.append(swatch)
    try {
      return elements.every(([selector, token]) => {
        const element = document.querySelector(selector)
        swatch.style.backgroundColor = `var(${token})`
        return Boolean(
          element &&
          getComputedStyle(element).backgroundColor ===
            getComputedStyle(swatch).backgroundColor,
        )
      })
    } finally {
      swatch.remove()
    }
  })
}

async function checkNavigationColors(page, button, background, color, shadow) {
  const element = await button.elementHandle()
  await page.waitForFunction(
    ([target, expectedBackground, expectedColor, expectedShadow]) => {
      const style = getComputedStyle(target)
      const icon = target.querySelector('svg')
      return (
        style.backgroundColor === expectedBackground &&
        style.color === expectedColor &&
        (!expectedShadow || style.boxShadow.includes(expectedShadow)) &&
        (!icon || getComputedStyle(icon).color === expectedColor)
      )
    },
    [element, background, color, shadow],
  )
}

/** 状态圆点必须在文字前方，且与文字及标题栏垂直居中。 */
async function checkTitlebarStatus(page) {
  await page.waitForFunction(() => {
    const header = document.querySelector('.window-titlebar')
    const dot = header?.querySelector(
      '.workspace-service-status [aria-hidden=true]',
    )
    const label = header?.querySelector('.workspace-service-status__label')
    if (!header || !dot || !label) return false
    const [barBounds, dotBounds, labelBounds] = [header, dot, label].map(
      (element) => element.getBoundingClientRect(),
    )
    const center = ({ height, top }) => top + height / 2
    return (
      barBounds.height === 48 &&
      dotBounds.width === 8 &&
      dotBounds.height === 8 &&
      dotBounds.right < labelBounds.left &&
      Math.abs(center(dotBounds) - center(labelBounds)) <= 1 &&
      Math.abs(center(dotBounds) - center(barBounds)) <= 1
    )
  })
}

/** 校验最近任务撑满工作台，且系统打印机脚注的整块区域可点击。 */
async function checkOverviewGrid(page, columns) {
  await page.waitForFunction((expected) => {
    const parent = document.querySelector('.client-overview')
    const summary = parent?.querySelector('.client-overview__summary')
    const recent = parent?.querySelector('[aria-labelledby="overview-recent"]')
    const footer = summary?.querySelector(
      '[aria-labelledby="overview-printers"] .t-card__footer',
    )
    const refresh = footer?.querySelector('button')
    if (!parent || !summary || !recent || !footer || !refresh) return false
    const rows = new Map()
    for (const card of summary.children) {
      const { height, top } = card.getBoundingClientRect()
      const first = rows.get(top)
      if (first !== undefined && Math.abs(first - height) > 1) return false
      rows.set(top, height)
    }
    const refreshBounds = refresh.getBoundingClientRect()
    const footerBounds = footer.getBoundingClientRect()
    return (
      parent.scrollWidth <= parent.clientWidth + 1 &&
      getComputedStyle(summary).gridTemplateColumns.split(' ').length ===
        expected &&
      Math.abs(recent.getBoundingClientRect().width - parent.clientWidth) <=
        1 &&
      Math.abs(refreshBounds.width - footerBounds.width) <= 1 &&
      Math.abs(refreshBounds.top - footerBounds.top) <= 1 &&
      Math.abs(refreshBounds.bottom - footerBounds.bottom) <= 1 &&
      getComputedStyle(refresh).justifyContent === 'center'
    )
  }, columns)
}

/** 检查每组设置是否为带分隔线的独立行，并验证控件排列。 */
async function checkSettingsCard(page, title, count, stacked = false) {
  const content = page
    .getByRole('heading', { exact: true, name: title })
    .locator('xpath=ancestor::section[@data-component="settings-section"]')
    .locator('[data-component="settings-card-content"]')
  await content.evaluate(
    (content, { count, stacked, title }) => {
      const card = content.parentElement
      const rows = [
        ...content.querySelectorAll(
          ':scope > [data-component="settings-item"]',
        ),
      ]
      const bounds = card.getBoundingClientRect()
      const aligned = rows.every((row) => {
        const [label, control] = [...row.children].map((element) =>
          element.getBoundingClientRect(),
        )
        const ordered = stacked
          ? label.bottom <= control.top
          : label.right <= control.left
        return ordered && control.right < bounds.right
      })
      const hasDivider =
        rows.length === 1 ||
        parseFloat(getComputedStyle(rows[0]).borderBottomWidth) > 0
      if (
        rows.length !== count ||
        !aligned ||
        !hasDivider ||
        parseFloat(getComputedStyle(card).borderTopWidth) === 0
      ) {
        throw new Error(`Invalid settings card layout: ${title}`)
      }
    },
    { count, stacked, title },
  )
}

/** 生成含非空内容的 PDF，供系统提交与分页预览场景使用。 */
async function createSmokePdf(pageCount) {
  const pdf = await PDFDocument.create()
  for (let index = 0; index < pageCount; index++) {
    const page = pdf.addPage([100, 100])
    page.drawRectangle({
      color: rgb(0, 0, 1),
      height: 60,
      width: 60,
      x: 20,
      y: 20,
    })
  }
  return pdf.save()
}

/** 取消网页打印预览并确认队列记录进入已取消状态。 */
async function cancelRemotePreview(preview, jobs, id) {
  await cancelPrintPreview(preview)
  const job = await jobs.wait(id, { timeoutMs: 10000 })
  if (job.status !== 'canceled') {
    throw new Error(`Preview job ${id} should be canceled, got ${job.status}`)
  }
}

/** 验证网页模板预览的首尾页、键盘输入页码及取消流程。 */
async function checkRemoteTemplatePreview(app, client, document, printerId) {
  const job = await client.print({
    copies: 2,
    document,
    input: {},
    options: { mode: 'preview' },
    printerId,
  })
  const preview = await waitForClientWindow(app, 'print-preview.html')
  const firstPage = preview.locator('iframe[title="第 1 / 2 页"]')
  const secondPage = preview.locator('iframe[title="第 2 / 2 页"]')
  await preview.getByRole('button', { name: '属性' }).waitFor()
  await assertPreviewPagination(preview, firstPage, {
    editable: true,
    layout: 'wide',
  })
  await preview.setViewportSize(minimumPrintViewport)
  const pagination = await assertPreviewPagination(preview, firstPage, {
    editable: true,
    layout: 'narrow',
  })
  await pagination.getByRole('button', { name: '末页' }).click()
  await secondPage.waitFor()
  await pagination.getByRole('button', { name: '首页' }).click()
  await firstPage.waitFor()
  const input = pagination.getByRole('textbox', { name: '页码' })
  await input.fill('2')
  await input.press('Tab')
  await secondPage.waitFor()
  await cancelRemotePreview(preview, client.jobs, job.id)
}

/** 验证 PDF 在最小视口仍能用键盘翻页并取消任务。 */
async function checkRemotePdfPreview(app, client, printerId) {
  const job = await client.printPDF(await createSmokePdf(2), {
    options: { mode: 'preview' },
    printerId,
  })
  const preview = await waitForClientWindow(app, 'print-preview.html')
  const firstPage = preview.getByRole('img', { name: '第 1 / 2 页' })
  await assertPreviewPagination(preview, firstPage, {
    editable: false,
    layout: 'wide',
  })
  await preview.setViewportSize(minimumPrintViewport)
  const pagination = await assertPreviewPagination(preview, firstPage, {
    editable: false,
    layout: 'narrow',
  })
  await pagination.getByRole('button', { name: '下一页' }).press('Enter')
  await preview.getByRole('img', { name: '第 2 / 2 页' }).waitFor()
  await cancelRemotePreview(preview, client.jobs, job.id)
}

/** 执行弹层操作后等待它从工作区关闭。 */
async function finishDialog(dialog, action) {
  await action()
  await dialog.waitFor({ state: 'hidden' })
}

/** 核验表格空状态的图标、单行文案和上下留白。 */
async function checkTableEmptyLayout(emptyState, titleText) {
  await emptyState.getByText(titleText, { exact: true }).waitFor()
  const layout = await emptyState.evaluate((empty) => {
    const icon = empty.querySelector('.t-empty__image svg')
    const title = empty.querySelector('.t-empty__title')
    const last = empty.querySelector('.t-empty__action') ?? title
    if (
      !icon ||
      !title ||
      !last ||
      empty.querySelector('.t-empty__description')
    ) {
      return false
    }
    const { bottom, top } = empty.getBoundingClientRect()
    const iconBounds = icon.getBoundingClientRect()
    const titleBounds = title.getBoundingClientRect()
    return {
      bottomGap: bottom - last.getBoundingClientRect().bottom,
      iconHeight: iconBounds.height,
      iconWidth: iconBounds.width,
      lineHeight: parseFloat(getComputedStyle(title).lineHeight),
      titleGap: titleBounds.top - iconBounds.bottom,
      titleHeight: titleBounds.height,
      topGap: iconBounds.top - top,
    }
  })
  if (
    !layout ||
    layout.iconWidth < 48 ||
    layout.iconHeight < 48 ||
    layout.topGap < 31 ||
    layout.bottomGap < 31 ||
    layout.titleGap < 0 ||
    layout.titleHeight > layout.lineHeight + 1
  ) {
    throw new Error(
      `Invalid job empty state layout: ${titleText} ${JSON.stringify(layout)}`,
    )
  }
}

/** 验证历史任务通过更多菜单进入随主题的 Studio 只读预览。 */
async function checkHistoryPreview(page, jobId, title) {
  const row = page.getByRole('row').filter({
    has: page.locator(`[data-search-value="${jobId}"]`),
  })
  const more = row.getByRole('button', { name: /的操作$/ })
  if (await row.getByRole('button', { exact: true, name: '预览' }).count()) {
    throw new Error('Job preview is visible outside the overflow menu')
  }
  await more.click()
  await page
    .locator('#job-actions')
    .getByRole('button', { exact: true, name: '预览' })
    .click()
  const previewFrame = page.frameLocator('iframe[title="Print Studio"]')
  const artifactPreview = previewFrame.getByRole('dialog', {
    name: '打印预览',
  })
  if (title) await artifactPreview.getByText(title, { exact: true }).waitFor()
  await artifactPreview.getByText('预览已就绪', { exact: true }).waitFor()
  const workspaceTheme = await page.locator('html').getAttribute('theme-mode')
  if (
    (await previewFrame.locator('html').getAttribute('theme-mode')) !==
    workspaceTheme
  ) {
    throw new Error('Print Studio preview did not use the workspace theme')
  }
  const header = artifactPreview.locator('.t-dialog__header')
  await header.hover({ position: { x: 24, y: 16 } })
  const bounds = await header.boundingBox()
  if (!bounds) {
    throw new Error('Studio preview header is missing')
  }
  await page.mouse.move(bounds.x + 24, bounds.y + bounds.height / 2)
  await page.mouse.down()
  await page.mouse.move(bounds.x + 72, bounds.y + bounds.height / 2 + 36, {
    steps: 6,
  })
  await page.mouse.up()
  const afterDrag = await header.boundingBox()
  if (
    !afterDrag ||
    Math.abs(bounds.x - afterDrag.x) > 1 ||
    Math.abs(bounds.y - afterDrag.y) > 1
  ) {
    throw new Error(
      `Studio preview moved when dragging the header: ${JSON.stringify({ afterDrag, bounds })}`,
    )
  }
  await artifactPreview.getByRole('button', { name: '关闭' }).click()
  await page
    .locator('iframe[title="Print Studio"]')
    .waitFor({ state: 'detached' })
  if (!(await more.evaluate((button) => button === document.activeElement))) {
    throw new Error('Closing Studio preview did not restore row menu focus')
  }
}

/** 在专用数据目录中启动开发版或已打包的客户端。 */
function launchClient(data) {
  const profile = `--user-data-dir=${data}`
  if (packaged) {
    return electron.launch({
      args: [profile],
      executablePath: join(
        import.meta.dirname,
        '../release',
        'win-unpacked',
        `${desktopPackage.build.win.executableName}.exe`,
      ),
    })
  }
  return electron.launch({
    args: ['.', profile],
    cwd: join(import.meta.dirname, '..'),
  })
}

const packaged = process.argv.includes('--packaged')
const data = await mkdtemp(join(tmpdir(), 'print-studio-client-'))
let app
let webClient
let closed = false
try {
  const port = await selectSmokePort()
  await prepareSmokeProfile(data, port)
  app = await launchClient(data)
  const window = await waitForClientWindow(app, 'windows/index.html')
  window.context().setDefaultTimeout(15_000)
  const mainWindowId = await app.evaluate(({ BrowserWindow }) => {
    const mainWindow = BrowserWindow.getAllWindows().find((entry) =>
      entry.isVisible(),
    )
    if (!mainWindow) {
      throw new Error('Desktop window not found')
    }
    return mainWindow.id
  })
  const errors = []
  const nativePrompts = []
  window.on('pageerror', (error) => errors.push(error.message))
  window.on('dialog', (dialog) => {
    nativePrompts.push({ message: dialog.message(), type: dialog.type() })
    void dialog.dismiss()
  })
  const applicationMenu = await app.evaluate(
    ({ Menu }) => Menu.getApplicationMenu() === null,
  )
  if (!applicationMenu) {
    throw new Error('Native application menu is still installed')
  }
  await window.getByRole('button', { exact: true, name: '最大化' }).click()
  await window.getByRole('button', { exact: true, name: '还原' }).waitFor()
  await window.getByRole('button', { exact: true, name: '还原' }).click()
  await window.getByRole('button', { exact: true, name: '最大化' }).waitFor()
  const titlebar = window.locator('.window-titlebar')
  if (await titlebar.getByRole('button', { name: '搜索命令' }).count()) {
    throw new Error('Workspace titlebar still shows the command search button')
  }
  await titlebar.dblclick({ position: { x: 300, y: 25 } })
  await window.getByRole('button', { exact: true, name: '还原' }).waitFor()
  await titlebar.dblclick({ position: { x: 300, y: 25 } })
  await window.getByRole('button', { exact: true, name: '最大化' }).waitFor()
  const resizable = await app.evaluate(({ BrowserWindow }, id) => {
    const mainWindow = BrowserWindow.fromId(id)
    if (!mainWindow) {
      throw new Error('Desktop window not found')
    }
    mainWindow.setSize(960, 600)
    return mainWindow.isResizable()
  }, mainWindowId)
  if (!resizable) {
    throw new Error('Desktop window is not resizable')
  }
  await window.waitForFunction(() => innerWidth === 960 && innerHeight === 600)
  const fits = await window.evaluate(
    () => document.documentElement.scrollWidth <= innerWidth,
  )
  if (!fits) {
    throw new Error('Desktop layout overflows at the minimum window size')
  }
  await app.evaluate(({ BrowserWindow }, id) => {
    BrowserWindow.fromId(id)?.setSize(1440, 900)
  }, mainWindowId)
  const desktopMenu = window.getByRole('navigation', { name: '主菜单' })
  if (await desktopMenu.getByRole('button', { name: '快捷操作' }).count()) {
    throw new Error('Standalone quick actions must not appear in the sidebar')
  }
  if (
    await window.getByRole('heading', { exact: true, name: '下一步' }).count()
  ) {
    throw new Error('The overview must not show a next-step card')
  }
  const recentTasks = window.getByRole('region', { name: '最近任务' })
  await checkTableEmptyLayout(
    recentTasks.locator('[data-job-empty]'),
    '暂无任务',
  )
  const quickPrintAction = recentTasks.getByRole('button', { name: '快速打印' })
  const quickWizard = window.getByRole('dialog', { name: '快速打印' })
  await quickPrintAction.press('Enter')
  await quickWizard.waitFor()
  const templatePicker = quickWizard.locator('input[type=file]')
  const inputData = quickWizard.getByRole('textbox', {
    name: '输入数据（JSON）',
  })
  const template = JSON.stringify({
    name: 'Quick print draft',
    pages: [
      {
        background: '#fff',
        elements: [],
        guides: [],
        height: 60,
        id: 'test',
        name: 'Test',
        width: 90,
      },
    ],
    version: '1.0',
  })
  await templatePicker.setInputFiles({
    buffer: Buffer.from('{broken'),
    mimeType: 'application/json',
    name: 'invalid.json',
  })
  await quickWizard.getByText('文件不是有效的打印模板 JSON').waitFor()
  await app.evaluate(({ BrowserWindow }, id) => {
    BrowserWindow.fromId(id)?.setSize(960, 600)
  }, mainWindowId)
  const longTemplateName = `${'标签模板'.repeat(35)}.json`
  await templatePicker.setInputFiles({
    buffer: Buffer.from(template),
    mimeType: 'application/json',
    name: longTemplateName,
  })
  await quickWizard.locator('#client-quick-template').waitFor()
  await inputData.fill('{"name":"Smoke"}')
  await quickWizard.getByRole('button', { name: '格式化 JSON' }).click()
  if ((await inputData.inputValue()) !== '{\n  "name": "Smoke"\n}') {
    throw new Error('Quick print did not format the JSON object')
  }
  if ((await window.evaluate(() => window.desktop.listJobs())).length) {
    throw new Error('Preparing a template must not submit a print job')
  }
  await window.keyboard.press('Escape')
  await quickWizard.waitFor({ state: 'hidden' })
  await quickPrintAction.evaluate((action) => {
    if (
      document.activeElement !== action ||
      document.documentElement.scrollWidth > innerWidth
    ) {
      throw new Error('Quick print must restore focus without overflow')
    }
  })
  await recentTasks.evaluate((target, source) => {
    const transfer = new DataTransfer()
    transfer.items.add(
      new File([source], 'dropped.json', { type: 'application/json' }),
    )
    target.dispatchEvent(
      new DragEvent('drop', {
        bubbles: true,
        cancelable: true,
        dataTransfer: transfer,
      }),
    )
  }, template)
  await quickWizard.waitFor()
  if ((await inputData.inputValue()) !== '{}') {
    throw new Error('A new quick print must start with empty data')
  }
  await quickWizard.getByRole('button', { name: '取消' }).click()
  await quickWizard.waitFor({ state: 'hidden' })
  await app.evaluate(({ BrowserWindow }, id) => {
    BrowserWindow.fromId(id)?.setSize(1440, 900)
    BrowserWindow.fromId(id)?.minimize()
  }, mainWindowId)
  await promisify(execFile)(
    await app.evaluate(() => process.execPath),
    [...(packaged ? [] : ['.']), `--user-data-dir=${data}`],
    { cwd: join(import.meta.dirname, '..'), timeout: 15_000 },
  )
  for (let attempt = 0; ; attempt++) {
    const restored = await app.evaluate(({ BrowserWindow }, id) => {
      const desktop = BrowserWindow.fromId(id)
      return desktop && desktop.isVisible() && !desktop.isMinimized()
    }, mainWindowId)
    if (restored) {
      break
    }
    if (attempt === 100) {
      throw new Error('Second instance did not restore the original window')
    }
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  await checkWorkspaceAccent(window)
  await checkOverviewGrid(window, 3)
  await checkTitlebarStatus(window)
  await app.evaluate(({ BrowserWindow }, id) => {
    BrowserWindow.fromId(id)?.setSize(960, 600)
  }, mainWindowId)
  await checkOverviewGrid(window, 2)
  await checkTitlebarStatus(window)
  await app.evaluate(({ BrowserWindow }, id) => {
    BrowserWindow.fromId(id)?.setSize(1440, 900)
  }, mainWindowId)
  const workspaceStyles = await window.evaluate(() => {
    const active = document.querySelector('nav [aria-current="page"]')
    const heading = document.querySelector('.window-titlebar h1')
    const status = document.querySelector('.workspace-service-status')
    if (!active || !heading || !status) {
      throw new Error('Workspace elements are missing')
    }
    return {
      activeBackground: getComputedStyle(active).backgroundColor,
      activeWeight: getComputedStyle(active).fontWeight,
      expectedSelectionBackground: (() => {
        const sample = document.createElement('span')
        sample.style.backgroundColor = 'var(--color-selected)'
        active.append(sample)
        const color = getComputedStyle(sample).backgroundColor
        sample.remove()
        return color
      })(),
      headingSize: getComputedStyle(heading).fontSize,
      statusSize: getComputedStyle(status).fontSize,
      textSelection: getComputedStyle(heading).userSelect,
    }
  })
  if (
    workspaceStyles.activeBackground !==
      workspaceStyles.expectedSelectionBackground ||
    workspaceStyles.activeWeight !== '600' ||
    workspaceStyles.textSelection !== 'none' ||
    workspaceStyles.headingSize !== '14px' ||
    parseFloat(workspaceStyles.statusSize) < 12
  ) {
    throw new Error(
      `Unexpected workspace styles: ${JSON.stringify(workspaceStyles)}`,
    )
  }
  await window.keyboard.press(
    process.platform === 'darwin' ? 'Meta+B' : 'Control+B',
  )
  if (
    !(await desktopMenu.getByRole('button', { name: '展开侧栏' }).isVisible())
  ) {
    throw new Error('Sidebar did not collapse')
  }
  const overviewLink = desktopMenu.getByRole('button', {
    exact: true,
    name: '工作台',
  })
  const overviewTooltip = window
    .locator('.t-tooltip')
    .filter({ hasText: '工作台' })
  await window.mouse.move(500, 100)
  await overviewLink.hover()
  await overviewTooltip.waitFor()
  const expandSidebar = desktopMenu.getByRole('button', { name: '展开侧栏' })
  await expandSidebar.hover()
  const sidebarTooltip = window
    .locator('.t-tooltip')
    .filter({ hasText: '展开侧栏' })
  await sidebarTooltip.waitFor()
  await window.keyboard.press('Tab')
  await window.mouse.move(500, 100)
  await sidebarTooltip.waitFor({ state: 'hidden' })
  await expandSidebar.click()
  await desktopMenu
    .getByRole('button', { exact: true, name: '折叠侧栏' })
    .waitFor()
  await sidebarTooltip.waitFor({ state: 'hidden' })
  for (const name of ['工作台', '设置', '折叠侧栏']) {
    await desktopMenu.getByRole('button', { exact: true, name }).hover()
    if (
      await window.locator('.t-tooltip').filter({ hasText: name }).isVisible()
    ) {
      throw new Error(`Expanded sidebar showed a tooltip for ${name}`)
    }
  }
  await window.keyboard.press(
    process.platform === 'darwin' ? 'Meta+K' : 'Control+K',
  )
  if (await window.getByRole('dialog', { name: '命令面板' }).count()) {
    throw new Error('The removed shortcut still opens the command palette')
  }
  await desktopMenu
    .getByRole('button', { exact: true, name: '打印任务' })
    .click()
  const queueStates = window.getByRole('radiogroup', { name: '任务筛选' })
  const queueSearch = window.getByRole('searchbox', {
    name: '搜索任务、打印机或来源',
  })
  await queueStates.waitFor()
  await queueSearch.fill('office')
  const runningState = queueStates.locator('[data-job-state-filter="running"]')
  await runningState.click()
  await runningState.locator('input:checked').waitFor({ state: 'attached' })
  if ((await queueSearch.inputValue()) !== 'office') {
    throw new Error('Changing queue state cleared the search')
  }
  const allState = queueStates.locator('[data-job-state-filter="all"]')
  await allState.click()
  await allState.locator('input:checked').waitFor({ state: 'attached' })
  await queueSearch.fill('')
  const checkQueueToolbar = () =>
    window.waitForFunction(() => {
      const states = document.querySelector(
        '[role="radiogroup"][aria-label="任务筛选"]',
      )
      const search = document.querySelector(
        '[data-job-list] input[type="search"]',
      )
      const stateBounds = states?.getBoundingClientRect()
      const searchBounds = search?.getBoundingClientRect()
      return (
        stateBounds &&
        searchBounds &&
        searchBounds.left >= stateBounds.right &&
        Math.abs(
          stateBounds.top +
            stateBounds.height / 2 -
            searchBounds.top -
            searchBounds.height / 2,
        ) <= 2
      )
    })
  await checkQueueToolbar()
  await app.evaluate(({ BrowserWindow }, id) => {
    BrowserWindow.fromId(id)?.setSize(960, 600)
  }, mainWindowId)
  await window.waitForFunction(() => innerWidth === 960 && innerHeight === 600)
  await checkQueueToolbar()
  await app.evaluate(({ BrowserWindow }, id) => {
    BrowserWindow.fromId(id)?.setSize(1440, 900)
  }, mainWindowId)
  await desktopMenu.getByRole('button', { exact: true, name: '工作台' }).click()
  if (await desktopMenu.getByRole('button', { name: '模板文件' }).count()) {
    throw new Error('Template design navigation is still available')
  }
  const designerApiAvailable = await window.evaluate(() =>
    [
      'getDesignerSnapshot',
      'hasUnsavedDesignerChanges',
      'loadDesignerDocument',
      'openDocument',
      'openRecentDocument',
      'saveDocument',
    ].some((name) => name in window.desktop),
  )
  if (designerApiAvailable) {
    throw new Error('Template design API is still available')
  }
  await desktopMenu
    .getByRole('button', { exact: true, name: '打印任务' })
    .click()
  const noJobs = window.locator('[data-job-empty]')
  await checkTableEmptyLayout(noJobs, '尚未提交任何任务')
  const jobId = await window.evaluate(async () => {
    const job = await window.desktop.submit({
      content: { data: 'PGJvZHk+VGVzdDwvYm9keT4=', type: 'html' },
      copies: 1,
      idempotencyKey: 'smoke-job-console',
      input: {},
      options: { mode: 'silent' },
      printerName: '__missing_smoke_printer__',
    })
    return job.id
  })
  // 提交失败的任务进入终态，显示在任务历史页。
  await desktopMenu
    .getByRole('button', { exact: true, name: '任务历史' })
    .click()
  const row = window.getByRole('row').filter({
    has: window.locator(`[data-search-value="${jobId}"]`),
  })
  await row.getByText('当前设备无此打印机', { exact: true }).waitFor()
  const jobsSearch = window.locator('[data-job-list] input[type="search"]')
  await jobsSearch.fill('__no_matching_job__')
  await checkTableEmptyLayout(noJobs, '没有匹配的任务')
  if (await window.locator('[data-job-list] footer').count()) {
    throw new Error('History empty state must not show a footer')
  }
  const reset = noJobs.getByRole('button', { name: '清除筛选' })
  if (
    !(await reset.evaluate((button) =>
      button.classList.contains('t-button--variant-outline'),
    ))
  ) {
    throw new Error('Empty-state reset action has no visible button treatment')
  }
  await reset.click()
  await row.waitFor()
  const stateFilter = window.locator('[data-job-state-filter] .t-select')
  const filterDensity = await stateFilter
    .locator('.t-input')
    .evaluate((input) => {
      const style = getComputedStyle(input)
      return { fontSize: style.fontSize, height: style.height }
    })
  if (filterDensity.height !== '34px' || filterDensity.fontSize !== '13px') {
    throw new Error(
      `Unexpected desktop control density: ${JSON.stringify(filterDensity)}`,
    )
  }
  await stateFilter.click()
  const statusOptions = window.locator('.t-select-option:visible').filter({
    hasNotText: '全部状态',
  })
  await statusOptions.last().waitFor()
  const optionTexts = await statusOptions.allTextContents()
  const stateLabels = optionTexts.map((text) => text.trim())
  if (stateLabels.join('|') !== '已提交|失败|已取消|状态未知|异常') {
    throw new Error(`Unexpected job status options: ${stateLabels.join('|')}`)
  }
  await statusOptions.filter({ hasText: '失败' }).click()
  await row.waitFor()
  if (
    (await window.locator('[data-job-state-filter] input').inputValue()) !==
    '失败'
  ) {
    throw new Error('Job status filter did not apply')
  }
  await window.locator('[data-job-state-filter] .t-select').click()
  await window
    .locator('.t-select-option:visible')
    .filter({ hasText: '全部状态' })
    .click()
  await row.waitFor()
  await app.evaluate(({ BrowserWindow }, id) => {
    BrowserWindow.fromId(id)?.setSize(960, 600)
  }, mainWindowId)
  await window.waitForFunction(() => innerWidth === 960 && innerHeight === 600)
  const rowCheckbox = row.getByRole('checkbox', { name: /^选择 / })
  await rowCheckbox.waitFor()
  const selectionCenters = await row.evaluate((element) => {
    const header = element
      .closest('table')
      ?.querySelector('thead .t-table__th-row-select .t-checkbox__input')
    const checkbox = element.querySelector('.t-checkbox__input')
    if (!header || !checkbox) return false
    const center = (node) => {
      const { left, width } = node.getBoundingClientRect()
      return left + width / 2
    }
    return [center(header), center(checkbox)]
  })
  if (
    !selectionCenters ||
    Math.abs(selectionCenters[0] - selectionCenters[1]) >= 1
  ) {
    throw new Error(
      `Job selection header and row checkbox are not aligned: ${JSON.stringify(selectionCenters)}`,
    )
  }
  await row.locator('.t-checkbox').click()
  const batchToolbar = window.getByRole('region', { name: '批量操作' })
  const dangerGroup = batchToolbar.locator('[data-job-batch-danger]')
  await dangerGroup.getByText('删除后无法恢复').waitFor()
  await dangerGroup.getByRole('button', { name: '删除记录' }).waitFor()
  const batchFitsOneLine = await batchToolbar.evaluate((toolbar) => {
    const buttons = [...toolbar.querySelectorAll('button')]
    const tallestButton = Math.max(
      ...buttons.map((button) => button.offsetHeight),
    )
    return (
      toolbar.scrollWidth <= toolbar.clientWidth &&
      toolbar.getBoundingClientRect().height <= tallestButton + 17
    )
  })
  if (!batchFitsOneLine) {
    throw new Error('Job batch toolbar does not fit one row at minimum width')
  }
  for (const text of ['客户端提交', '当前设备无此打印机']) {
    const spacing = await row
      .getByText(text, { exact: true })
      .evaluate((element) => {
        const cell = element.closest('td')?.getBoundingClientRect()
        const title = element.previousElementSibling?.getBoundingClientRect()
        const description = element.getBoundingClientRect()
        return (
          cell &&
          title && {
            centered:
              Math.abs(
                title.top - cell.top - (cell.bottom - description.bottom),
              ) <= 2,
            gap: description.top - title.bottom,
          }
        )
      })
    if (!spacing?.centered || spacing.gap > 4) {
      throw new Error(`Job summary is not compact and centered: ${text}`)
    }
  }
  await batchToolbar.getByRole('button', { name: '清除选择' }).click()
  await batchToolbar.waitFor({ state: 'hidden' })
  await window.waitForFunction(() =>
    document.activeElement?.matches('[data-job-list] input[type="search"]'),
  )
  await window.waitForFunction(
    () => {
      const table = document.querySelector('[data-job-list] .t-table__content')
      const action = table?.querySelector('[aria-controls="job-actions"]')
      return (
        table &&
        action &&
        table.scrollWidth > table.clientWidth &&
        action.getBoundingClientRect().right <=
          table.getBoundingClientRect().right &&
        ['份数', '页数'].every((text) =>
          Array.from(table.querySelectorAll('th')).some(
            (heading) =>
              heading.textContent?.trim() === text &&
              getComputedStyle(heading).whiteSpace === 'nowrap',
          ),
        ) &&
        document.documentElement.scrollWidth <= innerWidth
      )
    },
    undefined,
    { timeout: 5000 },
  )
  await app.evaluate(({ BrowserWindow }, id) => {
    BrowserWindow.fromId(id)?.setSize(1440, 900)
  }, mainWindowId)
  await window.waitForFunction(() => {
    const viewport = document.querySelector('[data-job-list] .t-table__content')
    const table = viewport?.querySelector('table')
    const footer = document.querySelector('[data-job-list] footer')
    return (
      viewport &&
      table &&
      footer &&
      Math.abs(table.getBoundingClientRect().width - viewport.clientWidth) <=
        1 &&
      getComputedStyle(footer).borderTopWidth === '0px'
    )
  })
  await row.getByRole('button', { name: /的操作$/ }).click()
  const jobActions = window.locator('#job-actions')
  const menuAlignment = await jobActions
    .locator('button')
    .evaluateAll((buttons) =>
      buttons.map((button) => getComputedStyle(button).justifyContent),
    )
  if (
    !menuAlignment.length ||
    menuAlignment.some((value) => value !== 'flex-start')
  ) {
    throw new Error('Job action menu items are not left aligned')
  }
  await jobActions.getByRole('button', { exact: true, name: '详情' }).click()
  const jobDetails = window.getByRole('dialog', { name: '任务详情' })
  await jobDetails.getByText('目标打印机', { exact: true }).waitFor()
  await jobDetails.getByText('系统未找到', { exact: true }).waitFor()
  for (const name of ['任务信息', '文件信息', '打印参数']) {
    await jobDetails.getByRole('tab', { name }).click()
    const panel = jobDetails.getByRole('tabpanel', { name })
    const hasContrast = await panel
      .locator('dl > div')
      .first()
      .evaluate((row) => {
        const label = row.querySelector('dt')
        const value = row.querySelector('dd')
        return (
          label &&
          value &&
          getComputedStyle(label).color !== getComputedStyle(value).color
        )
      })
    if (!hasContrast) {
      throw new Error(`Missing field label contrast in ${name}`)
    }
  }
  const reprintButton = jobDetails.getByRole('button', { name: '重新打印' })
  const reprintDialog = window.getByRole('dialog', { name: '重新打印' })
  await reprintButton.click()
  await reprintDialog
    .getByText('原打印机已不在系统列表中，请选择其他打印机。')
    .waitFor()
  if (
    !(await reprintDialog
      .getByRole('button', { name: '确认打印' })
      .isDisabled())
  ) {
    throw new Error(
      'Reprint must be disabled until a current printer is selected',
    )
  }
  await reprintDialog.getByRole('button', { exact: true, name: '取消' }).click()
  await reprintDialog.waitFor({ state: 'hidden' })
  await window.waitForFunction(
    () => document.activeElement?.textContent?.trim() === '重新打印',
  )
  const infoTab = jobDetails.getByRole('tab', { name: '任务信息' })
  const historyTab = jobDetails.getByRole('tab', { name: '执行记录' })
  await infoTab.press('End')
  await historyTab.and(window.locator('[aria-selected="true"]')).waitFor()
  const executionPanel = jobDetails.getByRole('tabpanel', { name: '执行记录' })
  await executionPanel.getByText('当前状态', { exact: true }).waitFor()
  await executionPanel.getByText('执行详情', { exact: true }).click()
  await executionPanel.getByText('开始时间', { exact: true }).waitFor()
  const detailContentLayout = await jobDetails.evaluate((drawer) => {
    const body = drawer.querySelector('.t-drawer__body')
    const timeline = drawer.querySelector('.t-timeline')
    const marker = timeline?.querySelector('.t-timeline-item__wrapper')
    const scroller = timeline?.closest('.overflow-auto')
    const footer = drawer.querySelector('.t-drawer__footer')
    if (!body || !timeline || !marker || !scroller || !footer) return false
    const bottom = footer.getBoundingClientRect().bottom
    scroller.scrollTop = scroller.scrollHeight
    return (
      body.scrollWidth <= body.clientWidth + 1 &&
      marker.getBoundingClientRect().left -
        timeline.getBoundingClientRect().left <
        2 &&
      footer.getBoundingClientRect().bottom === bottom
    )
  })
  if (!detailContentLayout) {
    throw new Error(
      'Job details overflow or footer moves with timeline scrolling',
    )
  }
  const drawerLayout = await jobDetails.evaluate((drawer) => {
    const title = drawer.querySelector('#job-details-title')
    const close = drawer.querySelector('.t-drawer__header button')
    const footer = drawer.querySelector('.t-drawer__footer')
    if (
      !(title instanceof HTMLElement) ||
      !(close instanceof HTMLElement) ||
      !footer
    ) {
      return false
    }
    const original = title.textContent
    title.textContent = '超长打印任务名称'.repeat(30)
    const titleRect = title.getBoundingClientRect()
    const closeRect = close.getBoundingClientRect()
    const footerRect = footer.getBoundingClientRect()
    const buttons = Array.from(footer.querySelectorAll('button'))
    const fits =
      titleRect.right <= closeRect.left &&
      buttons.length > 0 &&
      buttons.every((button) => {
        const rect = button.getBoundingClientRect()
        return rect.left >= footerRect.left && rect.right <= footerRect.right
      })
    title.textContent = original
    return fits
  })
  if (!drawerLayout) {
    throw new Error('Job details header or footer controls overlap or overflow')
  }
  const closeDetails = jobDetails.getByRole('button', { name: '关闭' })
  await closeDetails.press('Shift+Tab')
  if (
    !(await jobDetails.evaluate((drawer) =>
      drawer.contains(document.activeElement),
    ))
  ) {
    throw new Error('Reverse Tab escaped the job details drawer')
  }
  await window.keyboard.press('Tab')
  if (
    !(await closeDetails.evaluate(
      (button) => button === document.activeElement,
    ))
  ) {
    throw new Error('Tab did not return to the first drawer control')
  }
  await jobDetails.getByRole('button', { name: '关闭' }).press('Escape')
  await window.locator('.t-drawer').waitFor({ state: 'hidden' })
  if (
    !(await row
      .getByRole('button', { name: /的操作$/ })
      .evaluate((button) => button === document.activeElement))
  ) {
    throw new Error('Closing job details did not restore the row menu focus')
  }
  const rowBox = await row.boundingBox()
  if (!rowBox) {
    throw new Error('Could not measure the job row for context-menu placement')
  }
  const contextPoint = { x: 8, y: 8 }
  const contextX = rowBox.x + contextPoint.x
  const contextY = rowBox.y + contextPoint.y
  await row.click({ button: 'right', position: contextPoint })
  await jobActions.getByRole('button', { exact: true, name: '重试' }).waitFor()
  const contextBox = await jobActions.boundingBox()
  if (!contextBox || contextBox.x < contextX || contextBox.y < contextY) {
    throw new Error(
      'Context menu did not open to the right and below the cursor',
    )
  }
  const edgePosition = await row.evaluate((element) => {
    const x = window.innerWidth - 8
    const y = window.innerHeight - 8
    element.dispatchEvent(
      new MouseEvent('contextmenu', {
        bubbles: true,
        button: 2,
        cancelable: true,
        clientX: x,
        clientY: y,
      }),
    )
    return { x, y }
  })
  await window.waitForFunction(({ x, y }) => {
    const menu = document.querySelector('#job-actions')
    if (!menu) {
      return false
    }
    const rect = menu.getBoundingClientRect()
    return (
      rect.right <= x && rect.bottom <= y && rect.left >= 0 && rect.top >= 0
    )
  }, edgePosition)
  await jobActions
    .getByRole('button', { exact: true, name: '详情' })
    .press('Escape')
  await jobActions.waitFor({ state: 'hidden' })
  await row.getByRole('button', { exact: true, name: '重试' }).click()
  await reprintDialog.getByRole('button', { name: '确认打印' }).waitFor()
  await reprintDialog.getByRole('button', { exact: true, name: '取消' }).click()
  await reprintDialog.waitFor({ state: 'hidden' })
  await jobDetails.getByRole('button', { name: '关闭' }).press('Escape')
  await window.locator('.t-drawer').waitFor({ state: 'hidden' })
  // 返回进行中任务页，检查状态标签的键盘切换和可见焦点。
  await desktopMenu
    .getByRole('button', { exact: true, name: '进行中任务' })
    .click()
  await allState.press('ArrowRight')
  const waitingState = queueStates.locator('[data-job-state-filter="waiting"]')
  await waitingState.locator('input:checked').waitFor({ state: 'attached' })
  await window.waitForFunction(
    (state) => {
      return (
        document.activeElement === state &&
        state.matches(':focus-visible') &&
        getComputedStyle(state).outlineStyle === 'solid'
      )
    },
    await waitingState.elementHandle(),
  )
  await desktopMenu
    .getByRole('button', { exact: true, name: '打印机管理' })
    .click()
  await window
    .getByRole('heading', { exact: true, name: '系统打印机' })
    .waitFor()
  await window.getByRole('button', { exact: true, name: '刷新打印机' }).click()
  const printerChoices = await window.evaluate(() =>
    window.desktop.listPrinters(),
  )
  const initialPrinter = await window.evaluate(
    async () => (await window.desktop.getPrinterSettings()).defaultPrinter,
  )
  const systemDefault = printerChoices.find((printer) => printer.isDefault)
  if (systemDefault && initialPrinter !== systemDefault.name) {
    throw new Error(
      'The client did not adopt the initial system default printer',
    )
  }
  const alternative = printerChoices.find(
    (printer) => printer.name !== initialPrinter,
  )
  if (alternative && initialPrinter) {
    const device = window.getByRole('button').filter({
      has: window
        .getByText(alternative.displayName || alternative.name, { exact: true })
        .first(),
    })
    await device.click()
    await window.getByRole('button', { exact: true, name: '设为默认' }).click()
    await device.getByText('默认', { exact: true }).waitFor()
    if (
      (await window
        .locator('.client__device')
        .getByText('默认', { exact: true })
        .count()) !== 1
    ) {
      throw new Error('The printer list must show one default badge')
    }
    await window.evaluate(
      (value) =>
        window.desktop.setPrinterSettings({ kind: 'defaultPrinter', value }),
      initialPrinter,
    )
  }
  await desktopMenu.getByRole('button', { exact: true, name: '设置' }).click()
  await app.evaluate(({ BrowserWindow }, id) => {
    BrowserWindow.fromId(id)?.setSize(960, 600)
  }, mainWindowId)
  await checkUpdateEntry(window)
  await app.evaluate(({ BrowserWindow }, id) => {
    BrowserWindow.fromId(id)?.setSize(1440, 900)
  }, mainWindowId)
  const renderTimeout = window.getByRole('textbox', {
    exact: true,
    name: '渲染超时',
  })
  await renderTimeout.waitFor()
  if (
    (await renderTimeout.evaluate(
      (input) => getComputedStyle(input).textAlign,
    )) !== 'right'
  ) {
    throw new Error('The print timeout must be right aligned')
  }
  await window.getByText('毫秒', { exact: true }).first().waitFor()
  await checkSettingsCard(window, '打印设置', 4)
  const silentPrinterSelect = window.getByRole('textbox', {
    exact: true,
    name: '静默打印设备',
  })
  await silentPrinterSelect.click()
  await window.getByText('上一次打印机', { exact: true }).click()
  await window.waitForFunction(
    async () =>
      (await window.desktop.getPrinterSettings()).silentPrinter.mode === 'last',
  )
  await silentPrinterSelect.click()
  await window.getByText('指定打印机', { exact: true }).click()
  const fixedPrinter = window.getByRole('textbox', {
    exact: true,
    name: '指定设备',
  })
  await fixedPrinter.waitFor()
  if (printerChoices[0]) {
    await fixedPrinter.click()
    await window
      .getByText(printerChoices[0].displayName || printerChoices[0].name, {
        exact: true,
      })
      .click()
    await window.waitForFunction(async (name) => {
      const policy = (await window.desktop.getPrinterSettings()).silentPrinter
      return policy.mode === 'specified' && policy.printerName === name
    }, printerChoices[0].name)
  }
  await silentPrinterSelect.click()
  await window.getByText('默认打印机', { exact: true }).click()
  await window.waitForFunction(
    async () =>
      (await window.desktop.getPrinterSettings()).silentPrinter.mode ===
      'default',
  )
  await renderTimeout.fill('65000')
  await renderTimeout.press('Enter')
  await window.waitForFunction(
    async () =>
      (await window.desktop.getPrintPreferences()).renderTimeoutMs === 65000,
  )
  const policySelect = window.locator('.t-select').filter({
    has: window.getByRole('textbox', { exact: true, name: '渲染警告策略' }),
  })
  if (
    await policySelect.evaluate(
      (element) => element.getBoundingClientRect().width > 241,
    )
  ) {
    throw new Error('Warning policy select exceeds its compact width')
  }
  await window.waitForFunction(
    async () =>
      (await window.desktop.getPrintPreferences()).warningPolicy === 'allow',
  )
  await policySelect.click()
  await window.getByText('阻止打印', { exact: true }).click()
  await window.waitForFunction(
    async () =>
      (await window.desktop.getPrintPreferences()).warningPolicy === 'block',
  )
  const logging = window.getByRole('switch', { exact: true, name: '记录日志' })
  const openLogs = window.getByRole('button', { exact: true, name: '打开目录' })
  const chooseLogs = window.getByRole('button', {
    exact: true,
    name: '选择目录',
  })
  await logging.press('Space')
  await window.waitForFunction(
    async () => !(await window.desktop.getGeneralPreferences()).logging.enabled,
  )
  await Promise.all(
    [openLogs, chooseLogs].map(async (action) => {
      if (!(await action.isDisabled()))
        throw new Error('Log directory action remains enabled')
    }),
  )
  const logDirectory = window.getByRole('textbox', {
    exact: true,
    name: '日志目录',
  })
  if (!(await logDirectory.isDisabled()))
    throw new Error('Log directory input remains enabled')
  const rejectsDirectoryActions = await window.evaluate(async () => {
    const calls = await Promise.allSettled([
      window.desktop.openLogDirectory(),
      window.desktop.selectLogDirectory(),
      window.desktop.setGeneralPreferences({ kind: 'logDirectory', value: '' }),
    ])
    return calls.every((result) => result.status === 'rejected')
  })
  if (!rejectsDirectoryActions)
    throw new Error('Host allowed directory operation with logs disabled')
  const retention = window.getByRole('radiogroup', { name: '日志保留时间' })
  const customDays = window
    .getByRole('textbox', { name: '自定义保留天数' })
    .first()
  for (const option of await retention.getByRole('radio').all()) {
    if (!(await option.isDisabled()))
      throw new Error('Log retention can be changed while logging is disabled')
  }
  await logging.click()
  await retention.getByText('30 天', { exact: true }).click()
  await window.waitForFunction(
    async () =>
      (await window.desktop.getGeneralPreferences()).logging.retentionDays ===
      30,
  )
  for (const [days, preset] of [
    [7, '7 天'],
    [30, '30 天'],
    [12, null],
  ]) {
    await retention.getByText('自定义', { exact: true }).click()
    await customDays.fill(String(days))
    await customDays.blur()
    await window.waitForFunction(async (expected) => {
      const { logging } = await window.desktop.getGeneralPreferences()
      return logging.enabled && logging.retentionDays === expected
    }, days)
    if (preset !== null) {
      await customDays.waitFor({ state: 'hidden' })
      if (!(await retention.getByRole('radio', { name: preset }).isChecked())) {
        throw new Error('Custom log retention did not match its preset')
      }
    }
  }
  await customDays.fill('a1-2x')
  if ((await customDays.inputValue()) !== '12') {
    throw new Error('Log retention accepted nonnumeric input')
  }
  for (const invalid of ['', '0', '3651']) {
    await customDays.fill(invalid)
    await customDays.blur()
    if ((await customDays.inputValue()) !== '12') {
      throw new Error('Invalid log retention did not restore the saved value')
    }
  }
  const saved = await window.evaluate(() =>
    window.desktop.getGeneralPreferences(),
  )
  if (saved.logging.retentionDays !== 12) {
    throw new Error('Invalid log retention changed the saved value')
  }
  await retention.getByText('7 天', { exact: true }).click()
  await customDays.waitFor({ state: 'hidden' })
  await window.waitForFunction(
    async () => (await window.desktop.getGeneralPreferences()).logging.enabled,
  )
  if (!(await logDirectory.evaluate((input) => input.readOnly))) {
    throw new Error('Log directory input is not read-only')
  }
  const customLogs = join(data, 'custom-logs')
  await app.evaluate(({ dialog }, path) => {
    const showOpenDialog = dialog.showOpenDialog
    dialog.showOpenDialog = async () => {
      dialog.showOpenDialog = showOpenDialog
      return { canceled: false, filePaths: [path] }
    }
  }, customLogs)
  await chooseLogs.click()
  await window.waitForFunction(
    async (path) =>
      (await window.desktop.getGeneralPreferences()).logging.directory === path,
    customLogs,
  )
  if ((await logDirectory.inputValue()) !== customLogs) {
    throw new Error('Log directory input did not display the selected path')
  }
  const logDay = new Date().toLocaleDateString('en-CA')
  const dailyLog = join(customLogs, `client-${logDay}.log`)
  await writeFile(dailyLog, `${new Date().toISOString()} 服务启动：smoke\n`)

  await desktopMenu.getByRole('button', { exact: true, name: '工作台' }).click()
  await window.getByRole('heading', { exact: true, name: '本地服务' }).waitFor()
  const recentTask = window
    .getByRole('region', { name: '最近任务' })
    .locator('tbody tr')
    .first()
  await recentTask.waitFor()
  await recentTask.evaluate((row) => {
    const tag = row.querySelector('.t-tag')
    const textWidth = document.createRange()
    textWidth.selectNodeContents(tag)
    const padding =
      parseFloat(getComputedStyle(tag).paddingInlineStart) +
      parseFloat(getComputedStyle(tag).paddingInlineEnd)
    if (
      Math.abs(
        tag.getBoundingClientRect().width -
          textWidth.getBoundingClientRect().width -
          padding,
      ) > 2
    ) {
      throw new Error('Recent job status tag does not fit its text')
    }
  })
  await app.evaluate(({ BrowserWindow }, id) => {
    BrowserWindow.fromId(id)?.setSize(960, 600)
  }, mainWindowId)
  await window.waitForFunction(() => {
    const content = document.querySelector(
      '[aria-labelledby="overview-recent"] .t-table__content',
    )
    if (
      !content ||
      content.scrollWidth <= content.clientWidth ||
      getComputedStyle(content).scrollbarWidth === 'none'
    )
      return false
    content.scrollLeft = content.scrollWidth
    return (
      content.scrollLeft > 0 &&
      Array.from(content.querySelectorAll('th')).every(
        (cell) => getComputedStyle(cell).whiteSpace === 'nowrap',
      )
    )
  })
  await app.evaluate(({ BrowserWindow }, id) => {
    BrowserWindow.fromId(id)?.setSize(1440, 900)
  }, mainWindowId)
  await recentTask.getByRole('cell').nth(1).click()
  await window.locator('#job-details-title').waitFor()
  await window.waitForFunction(() =>
    document.activeElement?.closest('.job-details-drawer'),
  )
  await window.keyboard.press('Escape')
  await window.locator('.t-drawer').waitFor({ state: 'hidden' })
  await desktopMenu
    .getByRole('button', { exact: true, name: '运行日志' })
    .click()
  const logSearch = window.getByRole('textbox', { name: '搜索日志内容' })
  const logTable = window.locator('.logs-table')
  await logSearch.fill('smoke-no-matching-log-entry')
  await checkTableEmptyLayout(logTable.locator('.t-empty'), '没有匹配的日志')
  await logSearch.fill('服务启动')
  await window
    .locator('[data-search-kind="log"]')
    .filter({ hasText: '服务启动' })
    .waitFor()
  await logTable.locator('tbody tr:last-child td').first().waitFor()
  const logBorders = await logTable.evaluate((table) => ({
    count: getComputedStyle(table.nextElementSibling).borderTopWidth,
    row: getComputedStyle(table.querySelector('tbody tr:last-child td'))
      .borderBottomWidth,
  }))
  if (logBorders.row !== '0px' || logBorders.count !== '1px') {
    throw new Error(
      `Expected a single separator above the log count: ${JSON.stringify(logBorders)}`,
    )
  }
  const logExportPath = join(data, 'smoke-logs.txt')
  await app.evaluate(
    ({ BrowserWindow }, { id, path }) => {
      BrowserWindow.fromId(id)?.webContents.session.once(
        'will-download',
        (_event, item) => {
          item.setSavePath(path)
          item.once('done', (_doneEvent, state) => {
            globalThis.logExportState = state
          })
        },
      )
    },
    { id: mainWindowId, path: logExportPath },
  )
  await window
    .getByRole('button', { exact: true, name: '导出当前结果' })
    .click()
  for (let attempt = 0; attempt < 40; attempt++) {
    if (await app.evaluate(() => globalThis.logExportState)) {
      break
    }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  const logExportState = await app.evaluate(() => globalThis.logExportState)
  if (logExportState !== 'completed') {
    throw new Error(`Diagnostic log export state: ${logExportState}`)
  }
  const exportedLogs = (await readFile(logExportPath, 'utf8'))
    .trim()
    .split(/\r?\n/)
  if (
    !exportedLogs.length ||
    exportedLogs.some((entry) => !entry.includes('服务启动：'))
  ) {
    throw new Error('Diagnostic log export did not respect the search filter')
  }
  await desktopMenu.getByRole('button', { exact: true, name: '设置' }).click()
  await writeFile(join(customLogs, 'client.previous.log'), 'rotated log')
  await writeFile(join(customLogs, 'keep.txt'), 'unrelated file')
  const clearLogs = window.getByRole('button', {
    exact: true,
    name: '清理日志',
  })
  const clearLogsDialog = window.getByRole('dialog', {
    name: '清理全部诊断日志？',
  })
  await clearLogs.click()
  await clearLogsDialog
    .getByRole('button', { exact: true, name: '取消' })
    .click()
  await readFile(dailyLog, 'utf8')
  await readFile(join(customLogs, 'client.previous.log'), 'utf8')
  await clearLogs.click()
  await clearLogsDialog
    .getByRole('button', { exact: true, name: '确认清理' })
    .click()
  await window.getByText('已清理诊断日志', { exact: true }).waitFor()
  const remainingFiles = await readdir(customLogs)
  if (remainingFiles.length !== 1 || remainingFiles[0] !== 'keep.txt') {
    throw new Error('Log cleanup did not preserve exactly the unrelated file')
  }
  if ((await window.evaluate(() => window.desktop.listLogs())).entries.length) {
    throw new Error('Log cleanup did not clear the daily diagnostics')
  }
  const themes = window.getByRole('radiogroup', { name: '主题模式' })
  async function checkRadioHighlight(groupLocator, background, color) {
    const group = await groupLocator.elementHandle()
    await window.waitForFunction(
      ([element, expectedBackground, expectedColor]) => {
        const highlight = element.querySelector('.t-radio-group__bg-block')
        const selected = element.querySelector('.t-radio-button.t-is-checked')
        return (
          highlight &&
          selected &&
          getComputedStyle(highlight).backgroundColor === expectedBackground &&
          getComputedStyle(selected).color === expectedColor
        )
      },
      [group, background, color],
    )
  }
  await window.waitForFunction(
    () => document.documentElement.getAttribute('theme-mode') === 'light',
  )
  await checkRadioHighlight(themes, 'rgb(255, 255, 255)', 'rgb(17, 24, 39)')
  await themes.locator('label').filter({ hasText: '深色' }).click()
  await window.waitForFunction(
    () => document.documentElement.getAttribute('theme-mode') === 'dark',
  )
  await checkUpdateEntry(window)
  if (
    !(await themes
      .getByRole('radio', { exact: true, name: '深色' })
      .isChecked())
  ) {
    throw new Error('Theme radio did not update after saving')
  }
  await checkRadioHighlight(themes, 'rgb(16, 17, 20)', 'rgb(240, 241, 244)')
  const selectedTheme = themes.locator('.t-radio-button.t-is-checked')
  await selectedTheme.evaluate((element) =>
    element.classList.add('t-is-disabled'),
  )
  await checkRadioHighlight(themes, 'rgb(34, 37, 43)', 'rgb(80, 85, 95)')
  await selectedTheme.evaluate((element) =>
    element.classList.remove('t-is-disabled'),
  )
  await checkRadioHighlight(themes, 'rgb(16, 17, 20)', 'rgb(240, 241, 244)')
  await desktopMenu
    .getByRole('button', { exact: true, name: '打印任务' })
    .click()
  await checkQueueToolbar()
  await checkRadioHighlight(
    queueStates,
    'rgb(16, 17, 20)',
    'rgb(240, 241, 244)',
  )
  await desktopMenu.getByRole('button', { exact: true, name: '设置' }).click()
  const selectedNavigation = desktopMenu.getByRole('button', {
    exact: true,
    name: '设置',
  })
  const inactiveNavigation = desktopMenu.getByRole('button', {
    exact: true,
    name: '工作台',
  })
  const configurationTab = window.locator(
    '[data-sticky-tabs] .t-tabs__nav-item.t-is-active',
  )
  const configurationIndicator = window.locator(
    '[data-sticky-tabs] .t-tabs__bar',
  )
  await window.mouse.move(0, 0)
  await checkNavigationColors(
    window,
    configurationTab,
    'rgb(40, 100, 232)',
    'rgb(255, 255, 255)',
  )
  await configurationIndicator.waitFor({ state: 'hidden' })
  await checkNavigationColors(
    window,
    selectedNavigation,
    'rgb(16, 17, 20)',
    'rgb(240, 241, 244)',
    'none',
  )
  await selectedNavigation.hover()
  await checkNavigationColors(
    window,
    selectedNavigation,
    'rgb(26, 32, 41)',
    'rgb(240, 241, 244)',
  )
  await window.mouse.down()
  await checkNavigationColors(
    window,
    selectedNavigation,
    'rgb(11, 12, 15)',
    'rgb(240, 241, 244)',
  )
  await window.mouse.up()
  await window.mouse.move(0, 0)
  await checkNavigationColors(
    window,
    inactiveNavigation,
    'rgba(0, 0, 0, 0)',
    'rgb(192, 197, 208)',
  )
  await inactiveNavigation.hover()
  await checkNavigationColors(
    window,
    inactiveNavigation,
    'rgb(41, 45, 54)',
    'rgb(255, 255, 255)',
  )
  const customPalette = await window.addStyleTag({
    content: `:root {
      --dark-bg-base: #17293b;
      --dark-bg-elevated: #283b4d;
      --dark-bg-surface: #2f465c;
      --dark-bg-floating: #405468;
      --dark-bg-control: #36485a;
      --dark-bg-control-strong: #627388;
      --dark-border-focus: #9baddf;
      --dark-bg-surface-hover: #425668;
      --dark-text-secondary: #dce3ed;
      --dark-navigation-hover-text: #fdf5ea;
      --dark-selected-background: #3a2b46;
      --dark-selected-hover: #54405a;
      --dark-selected-active: #2c2034;
      --dark-selected-text: #f4eaff;
      --dark-primary-solid: #566990;
      --dark-text-on-primary: #f2f5fc;
    }`,
  })
  const trayControl = window.getByRole('switch', {
    exact: true,
    name: '显示系统托盘图标',
  })
  if (await trayControl.isChecked()) {
    await trayControl.click()
  }
  const traySwitch = await trayControl.elementHandle()
  const themeGroup = await themes.elementHandle()
  await window.mouse.move(0, 0)
  await window.waitForFunction(
    ([group, toggle]) => {
      const titlebar = document.querySelector('.window-titlebar')
      return (
        getComputedStyle(document.body).backgroundColor === 'rgb(23, 41, 59)' &&
        getComputedStyle(titlebar).backgroundColor === 'rgb(40, 59, 77)' &&
        getComputedStyle(group).backgroundColor === 'rgb(54, 72, 90)' &&
        getComputedStyle(group).boxShadow === 'none' &&
        getComputedStyle(toggle).backgroundColor === 'rgb(98, 115, 136)'
      )
    },
    [themeGroup, traySwitch],
  )
  await checkRadioHighlight(themes, 'rgb(58, 43, 70)', 'rgb(244, 234, 255)')
  await checkNavigationColors(
    window,
    configurationTab,
    'rgb(86, 105, 144)',
    'rgb(242, 245, 252)',
  )
  await checkNavigationColors(
    window,
    selectedNavigation,
    'rgb(58, 43, 70)',
    'rgb(244, 234, 255)',
    'none',
  )
  await selectedNavigation.hover()
  await checkNavigationColors(
    window,
    selectedNavigation,
    'rgb(84, 64, 90)',
    'rgb(244, 234, 255)',
  )
  await window.mouse.down()
  await checkNavigationColors(
    window,
    selectedNavigation,
    'rgb(44, 32, 52)',
    'rgb(244, 234, 255)',
  )
  await window.mouse.up()
  await window.mouse.move(0, 0)
  await checkNavigationColors(
    window,
    inactiveNavigation,
    'rgba(0, 0, 0, 0)',
    'rgb(220, 227, 237)',
  )
  await inactiveNavigation.hover()
  await checkNavigationColors(
    window,
    inactiveNavigation,
    'rgb(66, 86, 104)',
    'rgb(253, 245, 234)',
  )
  const darkThemeLabel = themes.locator('label').filter({ hasText: '深色' })
  await darkThemeLabel.click()
  await darkThemeLabel.evaluate((element) => {
    if (getComputedStyle(element).outlineStyle !== 'none') {
      throw new Error('Mouse focus should not add a radio outline')
    }
  })
  await window.keyboard.press('Tab')
  await window.keyboard.press('Shift+Tab')
  await darkThemeLabel.evaluate((element) => {
    const style = getComputedStyle(element)
    if (
      document.activeElement !== element ||
      style.outlineStyle !== 'solid' ||
      style.outlineColor !== 'rgb(155, 173, 223)'
    ) {
      throw new Error('Keyboard focus did not use the shared theme color')
    }
  })
  await clearLogs.click()
  await clearLogsDialog.waitFor()
  await clearLogsDialog.locator('.client-dialog-card').evaluate((element) => {
    if (getComputedStyle(element).backgroundColor !== 'rgb(64, 84, 104)') {
      throw new Error('Dialog did not use the shared floating surface')
    }
  })
  await finishDialog(clearLogsDialog, () =>
    clearLogsDialog.getByRole('button', { exact: true, name: '取消' }).click(),
  )
  const jobsNavigation = desktopMenu.getByRole('button', {
    exact: true,
    name: '打印任务',
  })
  await jobsNavigation.click()
  const queueNavigation = desktopMenu.getByRole('button', {
    exact: true,
    name: '进行中任务',
  })
  await queueNavigation.waitFor()
  await window.mouse.move(0, 0)
  await checkNavigationColors(
    window,
    jobsNavigation,
    'rgb(47, 70, 92)',
    'rgb(240, 241, 244)',
    'none',
  )
  await checkNavigationColors(
    window,
    queueNavigation,
    'rgb(58, 43, 70)',
    'rgb(244, 234, 255)',
    'none',
  )
  await queueNavigation.hover()
  await checkNavigationColors(
    window,
    queueNavigation,
    'rgb(84, 64, 90)',
    'rgb(244, 234, 255)',
  )
  await window.mouse.down()
  await checkNavigationColors(
    window,
    queueNavigation,
    'rgb(44, 32, 52)',
    'rgb(244, 234, 255)',
  )
  await window.mouse.up()
  await desktopMenu.getByRole('button', { name: '折叠侧栏' }).click()
  await window.mouse.move(0, 0)
  await checkNavigationColors(
    window,
    jobsNavigation,
    'rgb(58, 43, 70)',
    'rgb(244, 234, 255)',
    'none',
  )
  await desktopMenu.getByRole('button', { name: '展开侧栏' }).click()
  await customPalette.evaluate((element) => element.remove())
  await desktopMenu.getByRole('button', { exact: true, name: '工作台' }).click()
  await checkWorkspaceAccent(window)
  await checkTitlebarStatus(window)
  await desktopMenu
    .getByRole('button', { exact: true, name: '网页配对' })
    .click()
  await desktopMenu.getByRole('button', { exact: true, name: '设置' }).click()
  await window
    .locator('.t-tabs__nav-item')
    .getByText('连接设置', { exact: true })
    .click()
  await window.mouse.move(0, 0)
  await window.waitForFunction(() => {
    const active = document.querySelector('.t-tabs__nav-item.t-is-active')
    const bar = document.querySelector('.t-tabs__bar')
    if (!active || !bar) return false
    return (
      getComputedStyle(active).backgroundColor === 'rgb(40, 100, 232)' &&
      getComputedStyle(active).color === 'rgb(255, 255, 255)' &&
      getComputedStyle(bar).display === 'none'
    )
  })
  await checkRadioHighlight(
    window.getByRole('radiogroup', { name: '授权方式' }),
    'rgb(16, 17, 20)',
    'rgb(240, 241, 244)',
  )
  await window.getByRole('button', { exact: true, name: '测试监听' }).click()
  const messages = window.locator('.t-message')
  await messages
    .getByText('当前监听端口可从本机连接', { exact: true })
    .waitFor()
  const endpoint = window.getByRole('textbox', { name: '监听地址与端口' })
  const listenerDialog = window.getByRole('dialog', { name: '编辑网络监听' })
  const address = listenerDialog.getByRole('textbox', {
    name: '监听地址（IPv4 或 IPv6）',
  })
  const portInput = listenerDialog.getByRole('textbox', {
    exact: true,
    name: '端口',
  })
  const confirmListener = listenerDialog.getByRole('button', {
    exact: true,
    name: '确认',
  })
  await checkSettingsCard(window, '当前监听', 4)
  await checkSettingsCard(window, '网络监听', 1)
  await checkSettingsCard(window, 'TLS 加密', 3)
  await checkSettingsCard(window, '允许的网页来源', 1)
  const isDeveloper = await window.evaluate(async () => {
    const state = await window.interaction.window.getShellState()
    return state.developer
  })
  await window
    .getByRole('button', { exact: true, name: '开发者工具' })
    .waitFor({
      state: isDeveloper ? 'visible' : 'hidden',
    })
  const originInput = window.getByRole('textbox', {
    exact: true,
    name: '网页来源',
  })
  await originInput.fill('https://print.example.com')
  await originInput.press('Enter')
  const removeOrigin = window.getByRole('button', {
    exact: true,
    name: '删除来源 https://print.example.com',
  })
  const removeOriginDialog = window.getByRole('dialog', {
    name: '删除网页来源？',
  })
  const confirmRemoveOrigin = removeOriginDialog.getByRole('button', {
    exact: true,
    name: '删除',
  })
  await removeOrigin.click()
  await removeOriginDialog
    .getByRole('button', { exact: true, name: '取消' })
    .click()
  await removeOrigin.click()
  await confirmRemoveOrigin.click()
  await removeOrigin.waitFor({ state: 'hidden' })
  await app.evaluate(({ BrowserWindow }, id) => {
    BrowserWindow.fromId(id)?.setSize(960, 600)
  }, mainWindowId)
  await window.waitForFunction(() => innerWidth === 960 && innerHeight === 600)
  await app.evaluate(({ BrowserWindow }, id) => {
    BrowserWindow.fromId(id)?.webContents.setZoomFactor(1.5)
  }, mainWindowId)
  await window.waitForFunction(() => innerWidth === 640)
  await checkSettingsCard(window, '网络监听', 1, true)
  await checkSettingsCard(window, 'TLS 加密', 3, true)
  await app.evaluate(({ BrowserWindow }, id) => {
    BrowserWindow.fromId(id)?.webContents.setZoomFactor(1)
  }, mainWindowId)
  await window.waitForFunction(() => innerWidth === 960)
  await window.evaluate(() => {
    const tabs = document.querySelector('[data-sticky-tabs]')
    const scroller = tabs?.parentElement?.parentElement
    if (!tabs || !scroller)
      throw new Error('Settings scrolling container missing')
    scroller.scrollTop = 250
    if (
      scroller.scrollTop === 0 ||
      getComputedStyle(scroller).scrollbarWidth !== 'none' ||
      Math.abs(
        tabs.getBoundingClientRect().top - scroller.getBoundingClientRect().top,
      ) > 1
    ) {
      throw new Error(
        'Settings tabs are not sticky in a scrollbar-free scroll container',
      )
    }
  })
  const origins = window
    .locator('[data-component="settings-card-content"]')
    .getByRole('region', { name: '允许的网页来源' })
  for (let index = 0; index < 12; index += 1) {
    await originInput.fill(`https://print-${index}.example.com`)
    await originInput.press('Enter')
    await window.waitForFunction(
      () =>
        document.querySelector('input[placeholder="https://print.example.com"]')
          ?.value === '',
    )
  }
  const longOrigin = `https://${'a'.repeat(60)}.${'b'.repeat(60)}.example.com`
  await originInput.fill(longOrigin)
  await originInput.press('Enter')
  await origins.getByText(longOrigin, { exact: true }).waitFor()
  if (
    !(await origins.evaluate(
      (list) =>
        list.scrollHeight > list.clientHeight &&
        list.scrollWidth <= list.clientWidth &&
        list.scrollTop > 0,
    ))
  ) {
    throw new Error('Origin list does not scroll within its vertical bounds')
  }
  await origins.press('Home')
  await window.waitForFunction(() => document.activeElement?.scrollTop === 0)
  const firstOrigin = origins.getByRole('button', {
    exact: true,
    name: '删除来源 https://print-0.example.com',
  })
  await firstOrigin.press('Enter')
  await confirmRemoveOrigin.click()
  await firstOrigin.waitFor({ state: 'hidden' })
  const nextOrigin = origins.getByRole('button', {
    exact: true,
    name: '删除来源 https://print-1.example.com',
  })
  if (
    !(await nextOrigin.evaluate((button) => button === document.activeElement))
  ) {
    throw new Error('Removing an origin did not move focus to its neighbor')
  }
  for (const origin of [
    ...Array.from(
      { length: 11 },
      (_, index) => `https://print-${index + 1}.example.com`,
    ),
    longOrigin,
  ]) {
    const remove = origins.getByRole('button', {
      exact: true,
      name: `删除来源 ${origin}`,
    })
    await remove.click()
    await confirmRemoveOrigin.click()
    await remove.waitFor({ state: 'hidden' })
  }
  await origins.waitFor({ state: 'hidden' })
  await app.evaluate(({ BrowserWindow }, id) => {
    BrowserWindow.fromId(id)?.setSize(1440, 900)
  }, mainWindowId)
  if ((await endpoint.getAttribute('readonly')) === null) {
    throw new Error('Listener endpoint must be read-only outside the editor')
  }
  const certificate = window.getByRole('textbox', {
    exact: true,
    name: 'TLS 证书路径',
  })
  if ((await certificate.getAttribute('readonly')) === null) {
    throw new Error('TLS certificate path must be read-only')
  }
  const privateKey = window.getByRole('textbox', {
    exact: true,
    name: 'TLS 私钥路径',
  })
  if ((await privateKey.getAttribute('readonly')) === null) {
    throw new Error('TLS private key path must be read-only')
  }
  const tlsSwitch = window.getByRole('switch', {
    checked: false,
    name: '启用 TLS',
  })
  await tlsSwitch.waitFor()
  if (!(await tlsSwitch.isDisabled())) {
    throw new Error(
      'TLS switch must be disabled before both files are selected',
    )
  }
  await window.getByText('需同时选择证书和私钥', { exact: true }).waitFor()
  await window
    .getByRole('button', { name: '清除证书路径' })
    .waitFor({ state: 'hidden' })
  await window
    .getByRole('button', { name: '清除私钥路径' })
    .waitFor({ state: 'hidden' })
  const testOrigin = 'https://print.example.com'
  await originInput.fill(testOrigin)
  if (
    (await originInput.evaluate(
      (input) => getComputedStyle(input).userSelect,
    )) !== 'text'
  ) {
    throw new Error('Editable inputs must retain text selection')
  }
  await originInput.selectText()
  await originInput.click({ button: 'right' })
  const contextMenu = window.getByRole('menu')
  await contextMenu.waitFor()
  await window.keyboard.press('Escape')
  await contextMenu.waitFor({ state: 'hidden' })
  await originInput.click({ button: 'right' })
  await window.getByRole('menuitem', { name: '复制' }).click()
  const copied = await app.evaluate(({ clipboard }) => clipboard.readText())
  if (copied !== testOrigin) {
    throw new Error(`Unexpected copied text: ${copied}`)
  }
  await originInput.fill('')
  await endpoint.press('Enter')
  await address.fill('127.0.0.999')
  await portInput.fill('65536')
  await portInput.press('Tab')
  await listenerDialog
    .getByText('请输入有效的 IPv4 或 IPv6 地址；不支持通配地址。')
    .waitFor()
  await listenerDialog.getByText('端口必须是 1–65535 之间的整数').waitFor()
  await confirmListener.click()
  if (
    (await address.inputValue()) !== '127.0.0.999' ||
    (await portInput.inputValue()) !== '65536' ||
    !(await address.evaluate((element) => document.activeElement === element))
  ) {
    throw new Error('Invalid listener endpoint was not retained and focused')
  }
  const candidate = createServer()
  await new Promise((resolve, reject) => {
    candidate.once('error', reject)
    candidate.listen(0, '127.0.0.1', resolve)
  })
  const candidatePort = candidate.address().port
  await new Promise((resolve, reject) =>
    candidate.close((error) => (error ? reject(error) : resolve())),
  )
  await address.fill('127.0.0.1')
  await portInput.fill(String(candidatePort))
  await listenerDialog
    .getByRole('button', { exact: true, name: '测试' })
    .click()
  await messages.getByText('监听测试通过').waitFor()
  if (
    (await portInput.evaluate((input) => getComputedStyle(input).textAlign)) ===
    'right'
  ) {
    throw new Error('The listener port must not be right aligned')
  }
  const activePort = await window.evaluate(
    async () => (await window.desktop.serverInfo()).config.port,
  )
  if (
    activePort !== port ||
    (await endpoint.inputValue()) !== `127.0.0.1:${port}`
  ) {
    throw new Error('Testing changed the running listener or draft')
  }
  await listenerDialog
    .getByRole('button', { exact: true, name: '取消' })
    .click()
  await listenerDialog.waitFor({ state: 'hidden' })
  await window.waitForFunction(
    () => document.activeElement?.getAttribute('aria-haspopup') === 'dialog',
  )
  if ((await endpoint.inputValue()) !== `127.0.0.1:${port}`) {
    throw new Error('Cancelling the editor changed the draft')
  }
  await endpoint.click()
  await portInput.fill(String(candidatePort))
  await confirmListener.click()
  await listenerDialog.waitFor({ state: 'hidden' })
  await window.waitForFunction(
    (value) =>
      document.querySelector('input[aria-haspopup="dialog"]')?.value === value,
    `127.0.0.1:${candidatePort}`,
  )
  await desktopMenu
    .getByRole('button', { exact: true, name: '网页配对' })
    .click()
  await desktopMenu.getByRole('button', { exact: true, name: '设置' }).click()
  await window
    .locator('.t-tabs__nav-item')
    .getByText('连接设置', { exact: true })
    .click()
  await window.waitForFunction(
    (value) =>
      document.querySelector('input[aria-haspopup="dialog"]')?.value === value,
    `127.0.0.1:${candidatePort}`,
  )
  if (
    (await window.evaluate(() => window.desktop.serverInfo())).config.port !==
    candidatePort
  ) {
    throw new Error('Confirming an endpoint did not apply the new listener')
  }
  await endpoint.click()
  await portInput.fill(String(port))
  await confirmListener.click()
  await window.waitForFunction(
    (value) =>
      document.querySelector('input[aria-haspopup="dialog"]')?.value === value,
    `127.0.0.1:${port}`,
  )
  await endpoint.click()
  await listenerDialog.waitFor()
  const modalCount = await app.evaluate(
    ({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().filter((entry) => entry.isModal()).length,
  )
  if (
    modalCount ||
    (await window.locator('main').getAttribute('inert')) === null
  ) {
    throw new Error(
      'The dialog must block the workspace without a native modal',
    )
  }
  const card = listenerDialog.locator('.client-dialog-card')
  const viewport = await window.evaluate(() => ({
    height: innerHeight,
    width: innerWidth,
  }))
  await window.setViewportSize({ height: 260, width: 360 })
  const before = await card.boundingBox()
  if (
    !before ||
    before.x < 0 ||
    before.y < 0 ||
    before.x + before.width > 360 ||
    before.y + before.height > 260
  ) {
    throw new Error(
      `Dialog exceeds the available viewport: ${JSON.stringify(before)}`,
    )
  }
  const heading = await listenerDialog.getByRole('heading').boundingBox()
  await window.mouse.move(heading.x + 10, heading.y + 10)
  await window.mouse.down()
  await window.mouse.move(heading.x + 35, heading.y + 30)
  await window.mouse.up()
  const after = await card.boundingBox()
  if (after?.x !== before.x || after?.y !== before.y) {
    throw new Error('Dragging the dialog header moved the dialog')
  }
  await window.setViewportSize(viewport)
  await finishDialog(listenerDialog, () => listenerDialog.press('Escape'))
  if ((await window.locator('main').getAttribute('inert')) !== null) {
    throw new Error('Closing the dialog did not restore workspace interaction')
  }
  await desktopMenu
    .getByRole('button', { exact: true, name: '网页配对' })
    .click()
  const pageState = await window.evaluate(() =>
    window.interaction.window.open({
      data: { value: 1 },
      id: 'interaction-test',
      page: 'render',
      parentId: 'main',
      singleton: true,
      title: 'Interaction test',
      type: 'page',
    }),
  )
  const interactionPage = await waitForClientWindow(app, 'render.html')
  await interactionPage.waitForFunction(
    () => document.documentElement.getAttribute('theme-mode') === 'dark',
  )
  await interactionPage.locator('.window-titlebar').waitFor()
  await interactionPage.waitForFunction(() => {
    const titlebar = document.querySelector('.window-titlebar')
    const button = titlebar?.querySelector('.window-titlebar__control')
    const actions = titlebar?.querySelector('.window-titlebar__actions')
    return (
      titlebar &&
      button &&
      actions &&
      getComputedStyle(titlebar).display === 'flex' &&
      getComputedStyle(titlebar).height === '48px' &&
      getComputedStyle(titlebar).getPropertyValue('-webkit-app-region') ===
        'drag' &&
      getComputedStyle(actions).getPropertyValue('-webkit-app-region') ===
        'no-drag' &&
      getComputedStyle(button).width === '46px' &&
      getComputedStyle(document.documentElement)
        .getPropertyValue('--color-panel')
        .trim() !== ''
    )
  })
  const managedPalette = await interactionPage.addStyleTag({
    content: ':root { --dark-bg-base: #17293b; --dark-bg-elevated: #283b4d; }',
  })
  await interactionPage.waitForFunction(() => {
    const titlebar = document.querySelector('.window-titlebar')
    return (
      getComputedStyle(document.body).backgroundColor === 'rgb(23, 41, 59)' &&
      titlebar &&
      getComputedStyle(titlebar).backgroundColor === 'rgb(40, 59, 77)'
    )
  })
  await managedPalette.evaluate((element) => element.remove())
  await window.evaluate(() => window.desktop.setTheme('light'))
  await interactionPage.waitForFunction(
    () => document.documentElement.getAttribute('theme-mode') === 'light',
  )
  await window.evaluate(() => window.desktop.setTheme('dark'))
  await interactionPage.waitForFunction(
    () => document.documentElement.getAttribute('theme-mode') === 'dark',
  )
  const initialData = await interactionPage.evaluate(() =>
    window.interactionPage.getData(),
  )
  if (pageState.id !== 'interaction-test' || initialData?.value !== 1) {
    throw new Error('Window data was not delivered')
  }
  await interactionPage.evaluate(() => {
    window.receivedData = undefined
    window.receivedMessage = undefined
    window.interactionPage.onData((data) => {
      window.receivedData = data
    })
    window.interactionPage.onMessage((message) => {
      window.receivedMessage = message
    })
  })
  await window.evaluate(() => {
    window.receivedMessage = undefined
    window.interaction.window.onMessage((message) => {
      window.receivedMessage = message
    })
  })
  await window.evaluate(() =>
    window.interaction.window.send('interaction-test', { value: 2 }),
  )
  await interactionPage.waitForFunction(
    () =>
      window.receivedMessage?.data?.value === 2 &&
      window.receivedMessage.sourceId === 'main',
  )
  await interactionPage.evaluate(() =>
    window.interactionPage.send('main', { value: 3 }),
  )
  await window.waitForFunction(
    () =>
      window.receivedMessage?.data?.value === 3 &&
      window.receivedMessage.sourceId === 'interaction-test',
  )
  await window.evaluate(() =>
    window.interaction.window.open({
      data: { value: 4 },
      id: 'interaction-test',
      page: 'render',
      singleton: true,
      type: 'page',
    }),
  )
  await interactionPage.waitForFunction(() => window.receivedData?.value === 4)
  const invalidWindow = await window.evaluate(async () => {
    try {
      await window.interaction.window.open({
        id: 'invalid',
        page: '../main.cjs',
        type: 'page',
      })
      return false
    } catch {
      return true
    }
  })
  if (!invalidWindow) {
    throw new Error('Window URL validation did not reject an external file')
  }
  await interactionPage.evaluate((document) => {
    window.managedPrintResult = 'pending'
    void window.interactionPage.print(document, { name: 'Managed' }).then(
      (job) => {
        window.managedPrintResult = job ? 'queued' : 'canceled'
      },
      (error) => {
        window.managedPrintResult = String(error)
      },
    )
  }, JSON.parse(template))
  const managedPrint = await waitForClientWindow(app, 'print-preview.html')
  await managedPrint.locator('iframe[title="第 1 / 1 页"]').waitFor()
  await managedPrint.waitForFunction(() => document.hasFocus())
  const printTitlebar = managedPrint.locator('.window-titlebar')
  await printTitlebar
    .getByRole('heading', { exact: true, name: '打印' })
    .waitFor()
  if (
    (await printTitlebar.count()) !== 1 ||
    (await managedPrint
      .getByRole('heading', { exact: true, name: '打印' })
      .count()) !== 1
  ) {
    throw new Error('Print window must have one title in its titlebar')
  }
  for (const mode of ['light', 'dark']) {
    await window.evaluate((value) => window.desktop.setTheme(value), mode)
    await managedPrint.waitForFunction(
      (value) => document.documentElement.getAttribute('theme-mode') === value,
      mode,
    )
    await window.waitForFunction(
      (value) => document.documentElement.getAttribute('theme-mode') === value,
      mode,
    )
    const workspaceColor = await window
      .locator('.window-titlebar')
      .evaluate((element) => getComputedStyle(element).backgroundColor)
    const printColor = await printTitlebar.evaluate(
      (element) => getComputedStyle(element).backgroundColor,
    )
    if (printColor !== workspaceColor) {
      throw new Error(`Print titlebar does not match the ${mode} theme`)
    }
  }
  await printTitlebar.getByRole('button', { name: '最大化' }).click()
  await printTitlebar.getByRole('button', { name: '还原' }).waitFor()
  await printTitlebar.getByRole('button', { name: '还原' }).click()
  await printTitlebar.getByRole('button', { name: '最大化' }).waitFor()
  const printViewport = await managedPrint.evaluate(() => ({
    height: window.innerHeight,
    width: window.innerWidth,
  }))
  await managedPrint.setViewportSize(minimumPrintViewport)
  await assertPreviewPagination(
    managedPrint,
    managedPrint.locator('iframe[title="第 1 / 1 页"]'),
    { editable: true },
  )
  const printLayout = await managedPrint.evaluate(() => {
    const titlebar = document.querySelector('.window-titlebar')
    const content = document.querySelector('main > section')
    const aside = content?.querySelector('aside')
    const preview = content?.querySelector(':scope > section')
    const footer = document.querySelector('main > footer')
    if (!titlebar || !aside || !preview || !footer) return null
    const [barBounds, asideBounds, previewBounds, footerBounds] = [
      titlebar,
      aside,
      preview,
      footer,
    ].map((element) => element.getBoundingClientRect())
    return {
      asideRight: asideBounds.right,
      barHeight: barBounds.height,
      drag: getComputedStyle(titlebar).getPropertyValue('-webkit-app-region'),
      footerBottom: footerBounds.bottom,
      height: window.innerHeight,
      previewLeft: previewBounds.left,
    }
  })
  if (
    !printLayout ||
    printLayout.barHeight !== 48 ||
    printLayout.asideRight > printLayout.previewLeft ||
    printLayout.footerBottom > printLayout.height ||
    printLayout.drag !== 'drag'
  ) {
    throw new Error(
      `Invalid minimum print window layout: ${JSON.stringify(printLayout)}`,
    )
  }
  if (process.platform !== 'linux') {
    const movable = await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .find((candidate) =>
          candidate.webContents.getURL().endsWith('/print-preview.html'),
        )
        ?.isMovable(),
    )
    if (movable !== true) {
      throw new Error('Native print window must be movable')
    }
  }
  await managedPrint.setViewportSize(printViewport)
  const printPalette = await managedPrint.addStyleTag({
    content: `:root {
      --dark-bg-base: #17293b;
      --dark-bg-control: #36485a;
      --dark-border-control: #91a2b3;
      --dark-selected-background: #3a2b46;
      --dark-selected-text: #f4eaff;
    }`,
  })
  await managedPrint.mouse.move(0, 0)
  await managedPrint.waitForFunction(() => {
    const content = document.querySelector('main')
    const group = document.querySelector('.t-radio-group--filled')
    const highlight = group?.querySelector('.t-radio-group__bg-block')
    const selected = group?.querySelector('.t-radio-button.t-is-checked')
    const checkbox = document.querySelector(
      '.t-checkbox:not(.t-is-disabled, .t-is-checked) .t-checkbox__input',
    )
    return (
      content &&
      group &&
      highlight &&
      selected &&
      getComputedStyle(content).backgroundColor === 'rgb(23, 41, 59)' &&
      getComputedStyle(group).backgroundColor === 'rgb(54, 72, 90)' &&
      getComputedStyle(group).boxShadow === 'none' &&
      getComputedStyle(highlight).backgroundColor === 'rgb(58, 43, 70)' &&
      getComputedStyle(selected).color === 'rgb(244, 234, 255)' &&
      (!checkbox ||
        getComputedStyle(checkbox).borderTopColor === 'rgb(145, 162, 179)')
    )
  })
  await printPalette.evaluate((element) => element.remove())
  const managedModal = await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().some((child) => {
      const parent = child.getParentWindow()
      return (
        child.isModal() &&
        parent?.isVisible() &&
        parent.webContents.getURL().includes('/render.html')
      )
    }),
  )
  if (!managedModal) {
    throw new Error('Print window is not modal to the managed page')
  }
  await printTitlebar.getByRole('button', { name: '关闭窗口' }).click()
  await interactionPage.waitForFunction(
    () => window.managedPrintResult === 'canceled',
  )
  await interactionPage.waitForFunction(() => document.hasFocus())
  await Promise.all([
    interactionPage.waitForEvent('close'),
    window.evaluate(() => window.interaction.window.close('interaction-test')),
  ])
  if (
    await window.evaluate(() =>
      window.interaction.window.get('interaction-test'),
    )
  ) {
    throw new Error('Closed window remained registered')
  }
  const developer = await window.evaluate(async () => {
    const state = await window.interaction.window.getShellState()
    return state.developer
  })
  if (developer) {
    await desktopMenu.getByRole('button', { exact: true, name: '设置' }).click()
    await titlebar
      .getByRole('button', { exact: true, name: '开发者工具' })
      .click()
    let inspectorId
    for (let attempt = 0; attempt < 50 && !inspectorId; attempt++) {
      inspectorId = await app.evaluate(({ BrowserWindow }, id) => {
        const main = BrowserWindow.fromId(id)
        const contents = main?.webContents.devToolsWebContents
        return contents && BrowserWindow.fromWebContents(contents)?.id
      }, mainWindowId)
      if (!inspectorId) {
        await new Promise((resolve) => setTimeout(resolve, 100))
      }
    }
    if (!inspectorId) {
      throw new Error('Developer tools window was not created')
    }
    let inspectorPage
    for (let attempt = 0; attempt < 50 && !inspectorPage; attempt++) {
      inspectorPage = app
        .windows()
        .find((entry) => entry.url().startsWith('devtools:'))
      if (!inspectorPage) {
        await new Promise((resolve) => setTimeout(resolve, 100))
      }
    }
    let switchedLanguage = false
    if (inspectorPage) {
      const switchLanguage = inspectorPage.locator(
        'devtools-button[jslog*="set-to-specific-language"]',
      )
      try {
        await switchLanguage.waitFor({ state: 'visible', timeout: 1500 })
        switchedLanguage = true
      } catch {
        switchedLanguage = false
      }
      if (switchedLanguage) {
        await Promise.all([
          inspectorPage.waitForEvent('framenavigated', { timeout: 10000 }),
          switchLanguage.click(),
        ])
      }
    }
    await app.evaluate(async ({ BrowserWindow }, id) => {
      const inspector = BrowserWindow.fromId(id)
      if (!inspector) {
        throw new Error('Developer tools window was lost')
      }
      if (inspector.webContents.isLoading()) {
        await new Promise((resolve) =>
          inspector.webContents.once('did-finish-load', resolve),
        )
      }
    }, inspectorId)
    if (!switchedLanguage) {
      await app.evaluate(async ({ BrowserWindow }, id) => {
        const inspector = BrowserWindow.fromId(id)
        if (!inspector) {
          throw new Error('Developer tools window was lost')
        }
        await new Promise((resolve) => {
          inspector.webContents.once('did-finish-load', resolve)
          inspector.webContents.reload()
        })
      }, inspectorId)
    }
    await app.evaluate(({ BrowserWindow }, id) => {
      const inspector = BrowserWindow.fromId(id)
      if (!inspector) {
        throw new Error('Developer tools window was lost')
      }
      inspector.close()
      if (!inspector.isDestroyed()) {
        throw new Error('Developer tools window did not close after reloading')
      }
    }, inspectorId)
    await window.evaluate(() => window.interaction.window.action('devtools'))
    let reopened = false
    for (let attempt = 0; attempt < 50 && !reopened; attempt++) {
      reopened = await app.evaluate(({ BrowserWindow }, id) => {
        const main = BrowserWindow.fromId(id)
        return Boolean(main?.webContents.devToolsWebContents)
      }, mainWindowId)
      if (!reopened) {
        await new Promise((resolve) => setTimeout(resolve, 100))
      }
    }
    if (!reopened) {
      throw new Error('Developer tools did not reopen')
    }
    await app.evaluate(({ BrowserWindow }, id) => {
      const contents = BrowserWindow.fromId(id)?.webContents.devToolsWebContents
      if (contents) {
        BrowserWindow.fromWebContents(contents)?.close()
      }
    }, mainWindowId)
  }
  await desktopMenu
    .getByRole('button', { exact: true, name: '网页配对' })
    .click()
  const pairingGuide = window.getByRole('region', { name: '连接新网页' })
  const pairedWebsites = window.getByRole('region', { name: '已配对网页' })
  const stepTitles = pairingGuide.getByText(
    /^(打开业务网页|填写配对码|确认授权)$/,
  )
  const expectedSteps = ['打开业务网页', '填写配对码', '确认授权'].join('|')
  await pairingGuide.getByText('等待网页发起连接', { exact: true }).waitFor()
  if ((await stepTitles.allInnerTexts()).join('|') !== expectedSteps) {
    throw new Error(
      'The pairing guide should show all three steps before generating a code',
    )
  }
  await pairedWebsites.getByText('暂无已配对网页', { exact: true }).waitFor()
  const addressCard = window.getByRole('region', { name: '通信地址' })
  const connectionsCard = window.getByRole('region', {
    name: '已授权在线连接',
  })
  const serviceUrl = `ws://127.0.0.1:${port}${PRINT_CLIENT_PATH}`
  await addressCard.getByText(serviceUrl, { exact: true }).waitFor()
  await connectionsCard.getByText('0', { exact: true }).waitFor()
  const alignedCards = await addressCard.evaluate((card) => {
    const metric = card.nextElementSibling
    const guide = card.parentElement.parentElement.nextElementSibling
    const addressBox = card.getBoundingClientRect()
    const metricBox = metric.getBoundingClientRect()
    const guideBox = guide.getBoundingClientRect()
    const metricContent = metric.firstElementChild.getBoundingClientRect()
    const metricHint = metric.lastElementChild.getBoundingClientRect()
    const copyButton = card.querySelector('button[aria-label="复制通信地址"]')
    const buttonBox = copyButton.getBoundingClientRect()
    const fieldBox = copyButton.parentElement.getBoundingClientRect()
    const footer = card.lastElementChild
    const footerBox = footer.getBoundingClientRect()
    const centerY = (box) => box.top + box.height / 2
    const actionsAligned = [...footer.querySelectorAll('a, button')].every(
      (action) =>
        Math.abs(
          centerY(action.getBoundingClientRect()) - centerY(footerBox),
        ) <= 1,
    )
    return (
      addressBox.top === metricBox.top &&
      addressBox.bottom <= guideBox.top &&
      Math.abs(
        metricContent.top -
          metricBox.top -
          (metricBox.bottom - metricHint.bottom),
      ) <= 1 &&
      Math.abs(centerY(buttonBox) - centerY(fieldBox)) <= 1 &&
      actionsAligned
    )
  })
  if (!alignedCards) {
    throw new Error(
      'Pairing cards should appear above the guide with centered card content',
    )
  }
  const pairingViewport = await window.evaluate(() => ({
    height: innerHeight,
    width: innerWidth,
  }))
  await window.setViewportSize({ height: 600, width: 585 })
  const addressBox = await addressCard.boundingBox()
  const connectionsBox = await connectionsCard.boundingBox()
  if (
    !addressBox ||
    !connectionsBox ||
    connectionsBox.y < addressBox.y + addressBox.height
  ) {
    throw new Error(
      'Pairing cards should stack when the content area is narrow',
    )
  }
  await window.setViewportSize(pairingViewport)
  const copyAddress = addressCard.getByRole('button', { name: '复制通信地址' })
  await copyAddress.press('Enter')
  await addressCard
    .locator('[aria-live="polite"]')
    .filter({ hasText: '已复制' })
    .waitFor({ state: 'attached' })
  if (
    (await app.evaluate(({ clipboard }) => clipboard.readText())) !== serviceUrl
  ) {
    throw new Error('Could not copy the pairing page service address')
  }
  await addressCard.getByRole('link', { name: '连接设置' }).click()
  await window.getByRole('textbox', { name: '监听地址与端口' }).waitFor()
  await desktopMenu
    .getByRole('button', { exact: true, name: '网页配对' })
    .click()
  await addressCard.getByRole('button', { name: '重新连接' }).click()
  await addressCard.getByText(serviceUrl, { exact: true }).waitFor()
  await pairingGuide
    .getByRole('button', { exact: true, name: '生成配对码' })
    .click()
  await pairingGuide.getByText('等待网页输入', { exact: true }).waitFor()
  if ((await stepTitles.allInnerTexts()).join('|') !== expectedSteps) {
    throw new Error(
      'Generating a code should preserve the pairing steps and their order',
    )
  }
  const pairingTimer = pairingGuide.getByRole('timer')
  const countdownPattern = /剩余 (\d+) 秒/
  const startSeconds = Number(
    (await pairingTimer.innerText()).match(countdownPattern)?.[1],
  )
  if (!(startSeconds > 0 && startSeconds <= 120)) {
    throw new Error(
      'Pairing countdown should start within the 120-second validity period',
    )
  }
  await window.waitForFunction(
    ({ start, timer }) =>
      Number(timer.textContent.match(/剩余 (\d+) 秒/)?.[1]) < start,
    { start: startSeconds, timer: await pairingTimer.elementHandle() },
    { timeout: 5000 },
  )
  const info = await window.evaluate(() => window.desktop.serverInfo())
  const printers = await window.evaluate(() => window.desktop.listPrinters())
  if (info.url !== serviceUrl) {
    throw new Error(`Unexpected service address: ${info.url}`)
  }
  globalThis.WebSocket = class BrowserSocket extends WebSocket {
    constructor(url) {
      super(url, { origin: 'https://print.example.com' })
    }
  }
  webClient = createPrintClient({
    account: 'Smoke test',
    storage: null,
    url: info.url,
  })
  await app.evaluate(({ BrowserWindow }, id) => {
    const desktop = BrowserWindow.fromId(id)
    if (!desktop) throw new Error('Workspace window not found')
    desktop.minimize()
  }, mainWindowId)
  const pairingRequest = webClient.pair()
  const approval = window.getByRole('dialog', {
    name: '允许此网页平台连接打印客户端？',
  })
  await approval.waitFor()
  const restoredForApproval = await app.evaluate(({ BrowserWindow }, id) => {
    const desktop = BrowserWindow.fromId(id)
    return (
      desktop?.isVisible() && !desktop.isMinimized() && !desktop.isAlwaysOnTop()
    )
  }, mainWindowId)
  if (!restoredForApproval) {
    throw new Error(
      'Pairing approval did not restore the workspace without pinning it',
    )
  }
  await approval.getByText('https://print.example.com').waitFor()
  await approval.getByText('Smoke test').waitFor()
  await finishDialog(approval, () =>
    approval.getByRole('button', { name: '允许连接' }).click(),
  )
  await pairingRequest
  if (webClient.state !== 'ready') {
    throw new Error('Could not authorize smoke test connection')
  }
  await pairedWebsites
    .getByText('https://print.example.com', { exact: true })
    .waitFor()
  await connectionsCard.getByText('1', { exact: true }).waitFor()
  if (printers.length) {
    await app.evaluate(({ app }) => {
      app.on('web-contents-created', (_event, contents) => {
        const print = contents.print.bind(contents)
        contents.print = (options, callback) => {
          if (contents.getURL().startsWith('data:text/html;')) {
            const html = decodeURIComponent(
              contents.getURL().split(',').slice(1).join(','),
            )
            callback(
              html.includes('data-print-sheet=') && options.copies === 2,
              'HTML layout or copies missing',
            )
            return
          }
          if (!contents.getURL().startsWith('data:application/pdf;')) {
            print(options, callback)
            return
          }
          const viewer = contents.mainFrame.framesInSubtree.find((frame) =>
            frame.url.startsWith('chrome-extension:'),
          )
          void viewer
            ?.executeJavaScript(
              `document.querySelector('pdf-viewer')?.documentDimensions?.pageDimensions?.length`,
            )
            .then(
              (pages) =>
                callback(
                  pages === 1 &&
                    (options.copies === 2 ||
                      (Math.abs(options.pageSize.width - 148000) < 200 &&
                        options.color === false)),
                  'PDF page or paper size missing',
                ),
              (error) => callback(false, String(error)),
            )
          if (!viewer) {
            callback(false, 'Missing PDF viewer')
          }
        }
      })
    })
    const pdf = await webClient.printPDF(await createSmokePdf(1), {
      options: { grayscale: true, mode: 'silent', paperName: 'A5' },
      printerId: printers[0].name,
    })
    const pdfResult = await webClient.jobs.wait(pdf.id, { timeoutMs: 10000 })
    if (pdfResult.status !== 'submitted') {
      throw new Error('PDF print failed: ' + pdfResult.error)
    }
    const remoteTemplate = await webClient.print({
      copies: 2,
      document: JSON.parse(template),
      input: { name: 'Smoke' },
      options: { mode: 'silent' },
      printerId: printers[0].name,
    })
    const templateResult = await webClient.jobs.wait(remoteTemplate.id, {
      timeoutMs: 10000,
    })
    if (templateResult.status !== 'submitted') {
      throw new Error('Template print failed: ' + templateResult.error)
    }
    const previewTemplate = JSON.parse(template)
    previewTemplate.pages.push({ ...previewTemplate.pages[0], id: 'test-2' })
    await checkRemoteTemplatePreview(
      app,
      webClient,
      previewTemplate,
      printers[0].name,
    )
    await checkRemotePdfPreview(app, webClient, printers[0].name)
    await desktopMenu
      .getByRole('button', { exact: true, name: '打印任务' })
      .click()
    await desktopMenu
      .getByRole('button', { exact: true, name: '任务历史' })
      .click()
    await checkHistoryPreview(window, pdf.id)
  }
  if (printers.length) {
    const before = new Set(
      await window.evaluate(async () =>
        (await window.desktop.listJobs()).map(({ id }) => id),
      ),
    )
    await desktopMenu
      .getByRole('button', { exact: true, name: '工作台' })
      .click()
    await quickPrintAction.click()
    const wizard = window.getByRole('dialog', { name: '快速打印' })
    await wizard.waitFor()
    await templatePicker.setInputFiles({
      buffer: Buffer.from(template),
      mimeType: 'application/json',
      name: 'quick-print.json',
    })
    const data = wizard.getByRole('textbox', { name: '输入数据（JSON）' })
    const confirm = wizard.getByRole('button', { name: '下一步' })
    await data.fill('[]')
    await data.blur()
    await wizard
      .getByText('请输入有效的 JSON 对象，不能是数组或其他值。')
      .waitFor()
    if (await confirm.isEnabled()) {
      throw new Error('Invalid quick print data should not be accepted')
    }
    await data.fill('{"name":"Smoke"}')
    await confirm.click()
    const printWindow = await waitForClientWindow(app, 'print-preview.html')
    await printWindow.locator('iframe[title="第 1 / 1 页"]').waitFor()
    const modal = await app.evaluate(({ BrowserWindow }, id) => {
      const parent = BrowserWindow.fromId(id)
      return BrowserWindow.getAllWindows().some(
        (child) => child.isModal() && child.getParentWindow() === parent,
      )
    }, mainWindowId)
    if (!modal) {
      throw new Error('Print window is not modal to the workspace')
    }
    const printer = printWindow.locator('input[id$="-printer"]')
    await printer.click()
    await printWindow
      .locator('.t-select-option:visible')
      .filter({ hasText: printers[0].displayName || printers[0].name })
      .first()
      .click()
    const copies = printWindow.locator('input[id$="-copies"]')
    await copies.fill('2')
    await copies.press('Tab')
    const pending = await window.evaluate(() => window.desktop.listJobs())
    if (pending.some(({ id }) => !before.has(id))) {
      throw new Error('Opening the print window must not enqueue a job')
    }
    await printWindow.getByRole('button', { name: '确认打印' }).click()
    await wizard.waitFor({ state: 'hidden' })
    await window.waitForFunction(
      async (ids) => {
        const jobs = await window.desktop.listJobs()
        const job = jobs.find(
          ({ copies, format, id, name, source }) =>
            !ids.includes(id) &&
            source === 'desktop' &&
            name === 'Quick print draft' &&
            format === 'template' &&
            copies === 2,
        )
        if (job?.status === 'failed' || job?.status === 'unknown')
          throw new Error('Quick print failed: ' + job.error)
        return job?.status === 'submitted'
      },
      [...before],
    )
    const quickJobId = await window.evaluate(
      async (ids) => {
        const jobs = await window.desktop.listJobs()
        return jobs.find(
          ({ copies, format, id, name, source }) =>
            !ids.includes(id) &&
            source === 'desktop' &&
            name === 'Quick print draft' &&
            format === 'template' &&
            copies === 2,
        )?.id
      },
      [...before],
    )
    if (!quickJobId) {
      throw new Error('Quick print history record is missing')
    }
    await desktopMenu
      .getByRole('button', { exact: true, name: '打印任务' })
      .click()
    await desktopMenu
      .getByRole('button', { exact: true, name: '任务历史' })
      .click()
    await checkHistoryPreview(
      window,
      quickJobId,
      '任务预览 · Quick print draft',
    )
  }
  webClient.disconnect()
  const reconnected = await window.evaluate(() => window.desktop.reconnect())
  if (reconnected.url !== info.url) {
    throw new Error('Service did not restart correctly')
  }
  const renderPath = packaged
    ? join(
        import.meta.dirname,
        '../release',
        'win-unpacked',
        'resources',
        'app.asar',
        'dist',
        'ui',
        'windows',
        'render.html',
      )
    : join(import.meta.dirname, '..', 'dist', 'ui', 'windows', 'render.html')
  const rendered = await app.evaluate(async ({ BrowserWindow }, file) => {
    const renderer = new BrowserWindow({
      show: false,
      webPreferences: {
        contextIsolation: true,
        partition: 'print-renderer',
        sandbox: true,
      },
    })
    try {
      await renderer.loadFile(file)
      return await renderer.webContents.executeJavaScript(
        `window.renderPrintDocument({name:'test',version:'1.0',pages:[{id:'p',name:'p',width:210,height:297,background:'#fff',elements:[],guides:[]}]},{})`,
      )
    } finally {
      renderer.destroy()
    }
  }, renderPath)
  if (errors.length > 0 || !rendered.content.includes('data-print-page')) {
    throw new Error(`Desktop smoke test failed: ${JSON.stringify(errors)}`)
  }
  await desktopMenu.getByRole('button', { exact: true, name: '设置' }).click()
  if (!(await trayControl.isChecked())) {
    await trayControl.click()
  }
  await window.waitForFunction(
    async () => (await window.desktop.getGeneralPreferences()).trayEnabled,
  )
  await window.getByRole('button', { exact: true, name: '关闭窗口' }).click()
  await window.getByRole('button', { exact: true, name: '隐藏到托盘' }).click()
  await window.waitForFunction(
    async () =>
      !(await window.interaction.window.getAll()).some(
        ({ id, visible }) => id === 'main' && visible,
      ),
  )
  if (
    await app.evaluate(
      ({ BrowserWindow }, id) => BrowserWindow.fromId(id)?.isVisible(),
      mainWindowId,
    )
  ) {
    throw new Error('Closing the workspace did not hide it in the tray')
  }
  if (!(await window.evaluate(() => window.desktop.testListener()))) {
    throw new Error('Closing to tray stopped the listener')
  }
  await promisify(execFile)(
    await app.evaluate(() => process.execPath),
    [...(packaged ? [] : ['.']), `--user-data-dir=${data}`],
    { cwd: join(import.meta.dirname, '..'), timeout: 15_000 },
  )
  const title = await window.title()
  await window.bringToFront()
  await Promise.all([
    app.waitForEvent('close'),
    app.evaluate(({ app: electronApp }) => electronApp.quit()),
  ])
  closed = true
  if (nativePrompts.length) {
    throw new Error(
      `Unexpected native dialogs: ${JSON.stringify(nativePrompts)}`,
    )
  }
  const restarted = await launchClient(data)
  let restartedClosed = false
  restarted.on('close', () => {
    restartedClosed = true
  })
  try {
    const restoredWindow = await restarted.firstWindow()
    await restoredWindow.waitForFunction(
      () => document.documentElement.getAttribute('theme-mode') === 'dark',
    )
    if (
      !(await restoredWindow.evaluate(
        async () => (await window.desktop.getGeneralPreferences()).trayEnabled,
      ))
    ) {
      throw new Error('Tray preference did not persist across restart')
    }
    await restoredWindow
      .getByRole('navigation', { name: '主菜单' })
      .getByRole('button', { exact: true, name: '设置' })
      .click()
    await restoredWindow
      .getByRole('button', { exact: true, name: '清理任务历史' })
      .click()
    const historyDialog = restoredWindow.getByRole('dialog', {
      name: '清理任务历史',
    })
    await historyDialog.getByLabel('时间范围').click()
    await restoredWindow.getByText('全部时间', { exact: true }).click()
    await historyDialog
      .getByRole('button', { exact: true, name: '清理' })
      .click()
    await restoredWindow.waitForFunction(
      async () => (await window.desktop.listJobs()).length === 0,
    )
    await restoredWindow
      .getByRole('button', { exact: true, name: '重置所有数据' })
      .click()
    const reset = restoredWindow.getByRole('dialog', { name: '重置所有数据' })
    const confirm = reset.getByRole('button', {
      exact: true,
      name: '重置所有数据',
    })
    if (
      !(await confirm.isDisabled()) ||
      (await reset
        .getByRole('checkbox', { name: '重置后重新启动' })
        .isChecked())
    ) {
      throw new Error(
        'Reset must require typed confirmation and default to exiting',
      )
    }
    await reset.getByRole('textbox').fill('重置所有数据')
    await Promise.all([restarted.waitForEvent('close'), confirm.click()])
    for (const name of [
      'settings.sqlite',
      'trust.sqlite',
      'print-jobs.sqlite',
      'artifacts',
      'connection.json',
      'logs',
    ]) {
      const remaining = await lstat(join(data, name)).catch((error) => {
        if (error.code !== 'ENOENT') throw error
      })
      if (remaining) throw new Error(`Reset left behind ${name}`)
    }
  } finally {
    if (!restartedClosed) {
      await restarted.close()
    }
  }
  console.log(
    JSON.stringify({
      defaultPrinter:
        printers.find((printer) => printer.isDefault)?.name ?? null,
      errors,
      printers: printers.length,
      rendered: true,
      singleInstance: true,
      title,
      url: info.url,
    }),
  )
} finally {
  webClient?.dispose()
  if (app && !closed) {
    await app
      .evaluate(({ BrowserWindow }) => {
        for (const window of BrowserWindow.getAllWindows()) {
          window.destroy()
        }
      })
      .catch((error) => console.error('关闭冒烟测试窗口失败', error))
    await app
      .close()
      .catch((error) => console.error('关闭冒烟测试客户端失败', error))
  }
  await rm(data, { force: true, recursive: true })
}
