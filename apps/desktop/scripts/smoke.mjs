import { createPrintClient } from '@printstack/print-client'
import { execFile } from 'node:child_process'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { _electron as electron } from 'playwright'
import { WebSocket } from 'ws'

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
    const refresh = footer?.querySelector('[role=button]')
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

/** 构造含一个非空内容页的 PDF，用于验证 Electron 查看器。 */
function smokePdf() {
  const stream = '0 0 1 rg 20 20 60 60 re f\n'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Resources << >> /Contents 4 0 R >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}endstream`,
  ]
  let pdf = '%PDF-1.4\n'
  const offsets = objects.map((object, index) => {
    const offset = pdf.length
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`
    return `${String(offset).padStart(10, '0')} 00000 n \n`
  })
  const xrefOffset = pdf.length
  pdf += `xref\n0 5\n0000000000 65535 f \n${offsets.join('')}trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  return Buffer.from(pdf).toString('base64')
}

/** 等待客户端创建指定页面的窗口。 */
async function waitForClientWindow(app, file) {
  for (let attempt = 0; attempt < 300; attempt++) {
    const page = app.windows().find((entry) => {
      return !entry.isClosed() && entry.url().includes(`/${file}`)
    })
    if (page) {
      return page
    }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error(`Client window was not created: ${file}`)
}

/** 执行弹层操作后等待它从工作区关闭。 */
async function finishDialog(dialog, action) {
  await action()
  await dialog.waitFor({ state: 'hidden' })
}

/** 从命令面板执行工作区命令。 */
async function runCommand(page, label) {
  await page.keyboard.press(
    process.platform === 'darwin' ? 'Meta+K' : 'Control+K',
  )
  const palette = page.getByRole('dialog', { name: '命令面板' })
  await palette.getByRole('combobox', { name: '搜索工作区' }).fill(label)
  await palette.getByRole('option', { name: new RegExp(label) }).click()
}

const data = await mkdtemp(join(tmpdir(), 'print-studio-client-'))
const listener = createServer()
await new Promise((resolve, reject) => {
  listener.once('error', reject)
  listener.listen(0, '127.0.0.1', resolve)
})
const address = listener.address()
if (!address || typeof address === 'string') {
  throw new Error('Could not select a test port')
}
const port = address.port
await new Promise((resolve, reject) =>
  listener.close((error) => {
    if (error) {
      reject(error)
    } else {
      resolve()
    }
  }),
)
await writeFile(
  join(data, 'connection.json'),
  JSON.stringify({
    allowedOrigins: [],
    certificatePath: '',
    host: '127.0.0.1',
    keyPath: '',
    port,
  }),
)
const packaged = process.argv.includes('--packaged')
const app = await electron.launch(
  packaged
    ? {
        args: [`--user-data-dir=${data}`],
        executablePath: join(
          import.meta.dirname,
          '..',
          'release',
          'win-unpacked',
          'Print Studio.exe',
        ),
      }
    : {
        args: ['.', `--user-data-dir=${data}`],
        cwd: join(import.meta.dirname, '..'),
      },
)
let webClient
let closed = false
try {
  const window = await app.firstWindow()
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
  const palette = window.getByRole('dialog', { name: '命令面板' })
  const commandSearch = palette.getByRole('combobox', {
    name: '搜索工作区',
  })
  await commandSearch.fill('打印任务')
  await commandSearch.press('Enter')
  await window.locator('[data-job-metric]').first().waitFor()
  // 进行中任务页的状态摘要卡可切换筛选，并保持选中态同步。
  const runningChip = window
    .locator('[data-job-metric]')
    .filter({ hasText: '执行中' })
  await runningChip.click()
  if (
    !(await runningChip.evaluate(
      (chip) => chip.getAttribute('aria-pressed') === 'true',
    ))
  ) {
    throw new Error('Queue state chip did not become active')
  }
  const allChip = window
    .locator('[data-job-metric]')
    .filter({ hasText: '全部' })
  await allChip.click()
  if (
    !(await allChip.evaluate(
      (chip) => chip.getAttribute('aria-pressed') === 'true',
    ))
  ) {
    throw new Error('Queue state chip did not restore the full list')
  }
  const metricsSeparated = await window
    .locator('[data-job-metric]')
    .evaluateAll(
      (cards) =>
        cards.length > 0 &&
        cards.every((card) => {
          const count = card.querySelector('strong')
          const label = count?.previousElementSibling
          return (
            label &&
            count.getBoundingClientRect().top >
              label.getBoundingClientRect().bottom
          )
        }),
    )
  if (!metricsSeparated) {
    throw new Error('Job summary labels and values are not separated')
  }
  const searchablePrinters = await window.evaluate(() =>
    window.desktop.listPrinters(),
  )
  if (searchablePrinters.length) {
    const printer = searchablePrinters[0]
    await window.keyboard.press(
      process.platform === 'darwin' ? 'Meta+K' : 'Control+K',
    )
    await commandSearch.fill(printer.name)
    await palette
      .getByRole('option')
      .filter({ hasText: printer.displayName || printer.name })
      .first()
      .click()
    await window.waitForFunction((name) => {
      const selected = document.querySelector(
        '[data-search-kind="printer"][aria-pressed="true"]',
      )
      return selected?.getAttribute('data-search-value') === name
    }, printer.name)
  }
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
  await noJobs.getByText('没有进行中的任务', { exact: true }).waitFor()
  const emptyLayout = await noJobs.evaluate((empty) => {
    const image = empty.querySelector('.t-empty__image')
    const title = empty.querySelector('.t-empty__title')
    const description = empty.querySelector('.t-empty__description')
    if (!image || !title || !description) {
      return false
    }
    const imageRect = image.getBoundingClientRect()
    const titleRect = title.getBoundingClientRect()
    const descriptionRect = description.getBoundingClientRect()
    return (
      parseFloat(getComputedStyle(image).fontSize) >= 48 &&
      titleRect.top >= imageRect.bottom &&
      descriptionRect.top >= titleRect.bottom
    )
  })
  if (!emptyLayout) {
    throw new Error('Job table empty state is cramped or its icon is too small')
  }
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
  await row.getByText('系统未找到', { exact: true }).waitFor()
  const jobsSearch = window.locator('[data-job-list] input[type="search"]')
  await jobsSearch.fill('__no_matching_job__')
  await noJobs.getByText('没有匹配的任务', { exact: true }).waitFor()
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
  const summaries = []
  for (const text of ['客户端提交', '系统未找到']) {
    const summary = await row
      .getByText(text, { exact: true })
      .evaluate((element) => {
        const cell = element.closest('td')
        const title = element.previousElementSibling?.getBoundingClientRect()
        const description = element.getBoundingClientRect()
        return {
          descriptionTop: description.top,
          readable:
            cell &&
            getComputedStyle(element).fontSize ===
              getComputedStyle(cell).fontSize,
          titleHeight: title?.height,
          titleTop: title?.top,
        }
      })
    if (!summary.readable)
      throw new Error(`Job table text does not use the cell font size: ${text}`)
    summaries.push(summary)
  }
  const [taskSummary, printerSummary] = summaries
  if (
    !taskSummary.titleHeight ||
    !printerSummary.titleHeight ||
    taskSummary.titleHeight !== printerSummary.titleHeight ||
    Math.abs(taskSummary.titleTop - printerSummary.titleTop) >= 1 ||
    Math.abs(taskSummary.descriptionTop - printerSummary.descriptionTop) >= 1
  ) {
    throw new Error('Job and printer summary lines are not aligned')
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
  await jobActions.getByRole('button', { name: '查看详情' }).click()
  const jobDetails = window.getByRole('dialog', { name: /未命名任务/ })
  await jobDetails.getByText('异常诊断', { exact: true }).waitFor()
  await jobDetails.getByText('执行与操作记录', { exact: true }).waitFor()
  await jobDetails
    .getByText('原打印机已不在系统列表中。重新提交时请选择其他打印机。')
    .waitFor()
  if (
    !(await jobDetails.getByRole('button', { name: '重试任务' }).isDisabled())
  ) {
    throw new Error(
      'Retry must be disabled until a current printer is selected',
    )
  }
  const detailContentLayout = await jobDetails.evaluate((drawer) => {
    const body = drawer.querySelector('.t-drawer__body')
    const form = drawer.querySelector('.job-drawer__resubmit')
    const timeline = drawer.querySelector('.t-timeline')
    const marker = timeline?.querySelector('.t-timeline-item__wrapper')
    if (
      !(body instanceof HTMLElement) ||
      !(form instanceof HTMLElement) ||
      !(timeline instanceof HTMLElement) ||
      !(marker instanceof HTMLElement)
    ) {
      return false
    }
    const bodyRect = body.getBoundingClientRect()
    const formRect = form.getBoundingClientRect()
    const fields = Array.from(
      form.querySelectorAll('.t-select__wrap, .t-input-number, .t-input'),
    )
    return (
      body.scrollWidth <= body.clientWidth + 1 &&
      fields.length > 0 &&
      fields.every((field) => {
        const rect = field.getBoundingClientRect()
        return (
          rect.left >= formRect.left - 1 &&
          rect.right <= formRect.right + 1 &&
          rect.left >= bodyRect.left &&
          rect.right <= bodyRect.right
        )
      }) &&
      marker.getBoundingClientRect().left -
        timeline.getBoundingClientRect().left <
        2
    )
  })
  if (!detailContentLayout) {
    throw new Error(
      'Job details form overflows or timeline is not left aligned',
    )
  }
  await jobDetails.getByRole('heading', { name: '执行尝试' }).waitFor()
  const detailSectionLayout = await jobDetails.evaluate((drawer) => {
    const descriptionTitle = drawer.querySelector('.t-descriptions__header')
    const sections = Array.from(drawer.querySelectorAll('.job-drawer__section'))
    const timelineItems = Array.from(
      drawer.querySelectorAll('.job-drawer__timeline .t-timeline-item'),
    )
    if (
      !(descriptionTitle instanceof HTMLElement) ||
      sections.length !== 3 ||
      !timelineItems.length
    ) {
      return false
    }
    const reference = getComputedStyle(descriptionTitle)
    const titlesMatch = sections.every((section) => {
      const title = section.querySelector('.job-drawer__section-title')
      if (!(title instanceof HTMLElement)) {
        return false
      }
      const style = getComputedStyle(title)
      return (
        style.fontSize === reference.fontSize &&
        style.fontWeight === reference.fontWeight &&
        getComputedStyle(section).borderTopStyle !== 'none'
      )
    })
    const dotsAlign = timelineItems.every((item) => {
      const dot = item.querySelector('.t-timeline-item__dot')
      const content = item.querySelector('.t-timeline-item__content')
      if (!(dot instanceof HTMLElement) || !(content instanceof HTMLElement))
        return false
      const dotRect = dot.getBoundingClientRect()
      const contentRect = content.getBoundingClientRect()
      const lineHeight = parseFloat(getComputedStyle(content).lineHeight)
      return (
        Math.abs(
          dotRect.top + dotRect.height / 2 - contentRect.top - lineHeight / 2,
        ) <= 1
      )
    })
    return titlesMatch && dotsAlign
  })
  if (!detailSectionLayout) {
    throw new Error(
      'Job detail section headings or timeline markers are misaligned',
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
  await jobActions.getByRole('button', { name: '选择打印机' }).waitFor()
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
  await jobActions.getByRole('button', { name: '查看详情' }).press('Escape')
  await jobActions.waitFor({ state: 'hidden' })
  await row.getByRole('button', { name: '选择打印机' }).click()
  await jobDetails.getByRole('button', { name: '重试任务' }).waitFor()
  await jobDetails.getByRole('button', { name: '关闭' }).press('Escape')
  await window.locator('.t-drawer').waitFor({ state: 'hidden' })
  // 返回进行中任务页，检查状态摘要卡的键盘焦点样式。
  await desktopMenu
    .getByRole('button', { exact: true, name: '进行中任务' })
    .click()
  const queueChip = window
    .locator('[data-job-metric]')
    .filter({ hasText: '等待中' })
  await queueChip.waitFor()
  await queueChip.press('Tab')
  await window.waitForFunction(
    (group) => {
      const focused = document.activeElement
      return (
        group.contains(focused) &&
        focused.matches('button:focus-visible') &&
        getComputedStyle(focused).outlineStyle === 'solid'
      )
    },
    await window.getByRole('group', { name: '任务筛选' }).elementHandle(),
  )
  await desktopMenu
    .getByRole('button', { exact: true, name: '打印机管理' })
    .click()
  await window
    .getByRole('heading', { exact: true, name: '系统打印机' })
    .waitFor()
  await window.getByRole('button', { exact: true, name: '刷新打印机' }).click()
  await desktopMenu.getByRole('button', { exact: true, name: '设置' }).click()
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
  await checkSettingsCard(window, '打印设置', 3)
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
  await policySelect.click()
  await window.getByText('记录警告并继续打印', { exact: true }).click()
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
  await logging.click()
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
  await readFile(join(customLogs, 'client.log'), 'utf8')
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
  await window.keyboard.press('Escape')
  await window.locator('.t-drawer').waitFor({ state: 'hidden' })
  await desktopMenu
    .getByRole('button', { exact: true, name: '运行日志' })
    .click()
  await window.getByRole('textbox', { name: '搜索日志内容' }).fill('服务启动')
  await window
    .locator('[data-search-kind="log"]')
    .filter({ hasText: '服务启动' })
    .waitFor()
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
  await readFile(join(customLogs, 'client.log'), 'utf8')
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
  if ((await window.evaluate(() => window.desktop.listLogs())).length) {
    throw new Error('Log cleanup did not clear the in-memory diagnostics')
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
  await checkRadioHighlight(themes, 'rgb(255, 255, 255)', 'rgb(31, 31, 31)')
  await themes.locator('label').filter({ hasText: '深色' }).click()
  await window.waitForFunction(
    () => document.documentElement.getAttribute('theme-mode') === 'dark',
  )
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
  const traySwitch = await window
    .getByRole('switch', { exact: true, name: '显示系统托盘图标' })
    .elementHandle()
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
  await messages
    .getByText('请输入有效的 IPv4 或 IPv6 地址；不支持通配地址。')
    .waitFor()
  await messages.getByText('端口必须是 1–65535 之间的整数').waitFor()
  if (
    (await address.inputValue()) !== '127.0.0.1' ||
    (await portInput.inputValue()) !== String(port)
  ) {
    throw new Error('Invalid listener endpoint was not restored on blur')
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
  await desktopMenu
    .getByRole('button', { exact: true, name: '网页配对' })
    .click()
  await runCommand(window, '版本信息')
  const version = window.getByRole('dialog', { name: '版本信息' })
  await version.waitFor()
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
  const card = version.locator('.client-dialog-card')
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
  const heading = await version.getByRole('heading').boundingBox()
  await window.mouse.move(heading.x + 10, heading.y + 10)
  await window.mouse.down()
  await window.mouse.move(heading.x + 35, heading.y + 30)
  await window.mouse.up()
  const after = await card.boundingBox()
  if (after?.x !== before.x || after?.y !== before.y) {
    throw new Error('Dragging the dialog header moved the dialog')
  }
  await window.setViewportSize(viewport)
  await finishDialog(version, () => version.press('Escape'))
  if ((await window.locator('main').getAttribute('inert')) !== null) {
    throw new Error('Closing the dialog did not restore workspace interaction')
  }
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
  await managedPrint.setViewportSize({ height: 580, width: 760 })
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
    await runCommand(window, '开发者工具')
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
  const info = await window.evaluate(() => window.desktop.serverInfo())
  const printers = await window.evaluate(() => window.desktop.listPrinters())
  if (info.url !== `ws://127.0.0.1:${port}/v2`) {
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
  const pairingRequest = webClient.connect()
  const approval = window.getByRole('dialog', {
    name: '允许此网页平台连接打印客户端？',
  })
  await approval.waitFor()
  await approval.getByText('https://print.example.com').waitFor()
  await approval.getByText('Smoke test').waitFor()
  await finishDialog(approval, () =>
    approval.getByRole('button', { name: '允许连接' }).click(),
  )
  await pairingRequest
  if (webClient.state !== 'ready') {
    throw new Error('Could not authorize smoke test connection')
  }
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
    const pdf = await webClient.printPDF(Buffer.from(smokePdf(), 'base64'), {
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
    const remotePreview = await webClient.print({
      copies: 2,
      document: previewTemplate,
      input: {},
      options: { mode: 'preview' },
      printerId: printers[0].name,
    })
    const remoteWindow = await waitForClientWindow(app, 'print-preview.html')
    await remoteWindow.locator('iframe[title="第 1 / 2 页"]').waitFor()
    await remoteWindow.getByRole('button', { name: '属性' }).waitFor()
    await remoteWindow.getByRole('button', { name: '末页' }).click()
    await remoteWindow.locator('iframe[title="第 2 / 2 页"]').waitFor()
    await remoteWindow.getByRole('button', { name: '首页' }).click()
    await remoteWindow.locator('iframe[title="第 1 / 2 页"]').waitFor()
    await remoteWindow.getByRole('button', { name: '取消' }).first().click()
    const canceled = await webClient.jobs.wait(remotePreview.id, {
      timeoutMs: 10000,
    })
    if (canceled.status !== 'canceled') {
      throw new Error('Remote print cancellation did not cancel the job')
    }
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
    const quickRow = window.getByRole('row').filter({
      has: window.locator(`[data-search-value="${quickJobId}"]`),
    })
    await quickRow.getByRole('button', { name: '预览产物' }).click()
    const artifactPreview = window.getByRole('dialog', {
      name: '任务预览 · Quick print draft',
    })
    await artifactPreview.locator('iframe[title="第 1 / 1 页"]').waitFor()
    await artifactPreview
      .frameLocator('iframe')
      .locator('[data-print-sheet="1"]')
      .waitFor()
    await finishDialog(artifactPreview, () =>
      artifactPreview.getByRole('button', { name: '关闭' }).click(),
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
        '..',
        'release',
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
  // 托盘关闭只隐藏窗口，保持监听服务运行。
  await desktopMenu.getByRole('button', { exact: true, name: '设置' }).click()
  await window
    .getByRole('switch', { exact: true, name: '显示系统托盘图标' })
    .click()
  await window.waitForFunction(
    async () => (await window.desktop.getGeneralPreferences()).trayEnabled,
  )
  await window.getByRole('button', { exact: true, name: '关闭窗口' }).click()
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
  const restarted = await electron.launch(
    packaged
      ? {
          args: [`--user-data-dir=${data}`],
          executablePath: join(
            import.meta.dirname,
            '..',
            'release',
            'win-unpacked',
            'Print Studio.exe',
          ),
        }
      : {
          args: ['.', `--user-data-dir=${data}`],
          cwd: join(import.meta.dirname, '..'),
        },
  )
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
  } finally {
    await restarted.close()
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
  if (!closed) {
    await app
      .evaluate(({ BrowserWindow }) => {
        for (const window of BrowserWindow.getAllWindows()) {
          window.destroy()
        }
      })
      .catch(() => {})
    await app.close().catch(() => {})
  }
  await rm(data, { force: true, recursive: true })
}
