import { PROTOCOL_VERSION } from '@printstack/print-protocol'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron } from 'playwright'
import { WebSocket } from 'ws'

/** 发送一个 WebSocket 请求并读取对应响应。 */
function request(socket, id, method, params = {}) {
  return new Promise((resolve, reject) => {
    const receive = (text) => {
      const message = JSON.parse(text.toString())
      if (message.id === id) {
        socket.off('error', reject)
        socket.off('message', receive)
        resolve(message)
      }
    }
    socket.once('error', reject)
    socket.on('message', receive)
    socket.send(JSON.stringify({ id, method, params }))
  })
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

/** 等待客户端创建原生模态窗口。 */
async function waitForDialogWindow(app, errors) {
  const page = await waitForClientWindow(app, 'dialog.html')
  page.on('pageerror', (error) => errors.push(error.message))
  return page
}

/** 等待对话框操作及其窗口关闭。 */
async function finishDialog(page, action) {
  await Promise.all([
    page.waitForEvent('close'),
    action().catch((error) => {
      if (!page.isClosed()) {
        throw error
      }
    }),
  ])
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
          'release',
          'win-unpacked',
          'Print Studio.exe',
        ),
      }
    : { args: ['.', `--user-data-dir=${data}`], cwd: import.meta.dirname },
)
let socket
let closed = false
try {
  const window = await app.firstWindow()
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
  await window.getByRole('heading', { name: '本地打印，一目了然' }).waitFor()
  const workspaceStyles = await window.evaluate(() => {
    const active = document.querySelector('nav [aria-current="page"]')
    const heading = document.querySelector('.window-titlebar h1')
    const status = document.querySelector('.window-titlebar__actions button')
    if (!active || !heading || !status) {
      throw new Error('Workspace elements are missing')
    }
    return {
      activeBackground: getComputedStyle(active).backgroundColor,
      activeWeight: getComputedStyle(active).fontWeight,
      headingSize: getComputedStyle(heading).fontSize,
      statusSize: getComputedStyle(status).fontSize,
    }
  })
  if (
    workspaceStyles.activeBackground === 'rgba(0, 0, 0, 0)' ||
    workspaceStyles.activeWeight !== '600' ||
    workspaceStyles.headingSize !== '14px' ||
    workspaceStyles.statusSize !== '11px'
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
  await desktopMenu.getByRole('button', { name: '展开侧栏' }).click()
  await window.keyboard.press(
    process.platform === 'darwin' ? 'Meta+K' : 'Control+K',
  )
  const palette = window.getByRole('dialog', { name: '命令面板' })
  const commandSearch = palette.getByRole('combobox', {
    name: '搜索工作区',
  })
  await commandSearch.fill('打印任务')
  await commandSearch.press('Enter')
  await window.getByRole('group', { name: '任务筛选' }).waitFor()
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
  const filters = window.getByRole('group', { name: '任务筛选' })
  for (const label of ['进行中', '历史记录', '全部任务']) {
    const filter = filters.getByRole('button', { exact: true, name: label })
    await filter.click()
    if ((await filter.getAttribute('aria-pressed')) !== 'true') {
      throw new Error(`Job filter did not become active: ${label}`)
    }
    const style = await filter.evaluate((element) => {
      const computed = getComputedStyle(element)
      return { border: computed.borderBottomColor, weight: computed.fontWeight }
    })
    if (style.border === 'rgba(0, 0, 0, 0)' || style.weight !== '600') {
      throw new Error(
        `Job filter has no active style: ${JSON.stringify(style)}`,
      )
    }
  }
  await desktopMenu.getByRole('button', { exact: true, name: '打印机' }).click()
  await window
    .getByRole('heading', { exact: true, name: '系统打印机' })
    .waitFor()
  await window.getByRole('button', { exact: true, name: '刷新打印机' }).click()
  await window
    .getByRole('button', { exact: true, name: '保存打印设置' })
    .waitFor()
  await desktopMenu.getByRole('button', { exact: true, name: '工作台' }).click()
  await window.getByRole('heading', { name: '本地打印，一目了然' }).waitFor()
  await window.evaluate(() => window.desktop.setTheme('dark'))
  await desktopMenu
    .getByRole('button', { exact: true, name: '连接与配对' })
    .click()
  await desktopMenu
    .getByRole('button', { exact: true, name: '连接设置' })
    .click()
  const address = window.getByRole('textbox', {
    name: '监听地址（IPv4 或 IPv6）',
  })
  await address.selectText()
  await address.click({ button: 'right' })
  const contextMenu = window.getByRole('menu')
  await contextMenu.waitFor()
  await window.keyboard.press('Escape')
  await contextMenu.waitFor({ state: 'hidden' })
  await address.click({ button: 'right' })
  await window.getByRole('menuitem', { name: '复制' }).click()
  const copied = await app.evaluate(({ clipboard }) => clipboard.readText())
  if (copied !== '127.0.0.1') {
    throw new Error(`Unexpected copied text: ${copied}`)
  }
  await address.fill('127.0.0.2')
  await desktopMenu
    .getByRole('button', { exact: true, name: '连接与配对' })
    .click()
  await desktopMenu
    .getByRole('button', { exact: true, name: '连接设置' })
    .click()
  if ((await address.inputValue()) !== '127.0.0.2') {
    throw new Error('Configuration edits did not persist when switching panels')
  }
  await address.fill('127.0.0.1')
  await desktopMenu
    .getByRole('button', { exact: true, name: '连接与配对' })
    .click()
  await runCommand(window, '版本信息')
  const versionWindow = await waitForDialogWindow(app, errors)
  const versionRequest = await versionWindow.evaluate(() =>
    window.desktopDialog.getRequest(),
  )
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      versionRequest.id,
    )
  ) {
    throw new Error('Dialog request did not use a UUID v7')
  }
  await versionWindow.waitForFunction(
    () => document.documentElement.getAttribute('theme-mode') === 'dark',
  )
  const version = versionWindow.getByRole('dialog', { name: '版本信息' })
  await version.waitFor()
  const closePosition = await versionWindow.evaluate(() => {
    const button = document.querySelector('.window-titlebar__control--close')
    if (!button) {
      throw new Error('Dialog close button is missing')
    }
    const bounds = button.getBoundingClientRect()
    const header = button.closest('.window-titlebar')
    return {
      height: header && getComputedStyle(header).height,
      right: bounds.right,
      width: window.innerWidth,
    }
  })
  if (
    closePosition.height !== '42px' ||
    closePosition.width - closePosition.right > 32
  ) {
    throw new Error(
      `Dialog close button is misplaced: ${JSON.stringify(closePosition)}`,
    )
  }
  await app.evaluate(({ BrowserWindow }, id) => {
    const child = BrowserWindow.getAllWindows().find(
      (entry) => entry.getParentWindow()?.id === id && entry.isModal(),
    )
    if (
      !child ||
      !['#1a2330', '#ff1a2330'].includes(
        child.getBackgroundColor().toLowerCase(),
      )
    ) {
      throw new Error(
        `Dialog native background does not match the dark theme: ${child?.getBackgroundColor()}`,
      )
    }
    const [width, height] = child.getContentSize()
    child.setContentSize(width, height + 80)
    child.setContentSize(width, height)
  }, mainWindowId)
  const modal = await app.evaluate(
    ({ BrowserWindow }, { id, platform }) => {
      const parent = BrowserWindow.fromId(id)
      const child = BrowserWindow.getAllWindows().find((entry) => {
        return entry.getParentWindow()?.id === id && entry.isModal()
      })
      if (!parent || !child) {
        throw new Error('Native modal child was not found')
      }
      let childMoved = true
      let parentMoved = false
      if (platform === 'win32') {
        const parentPosition = parent.getPosition()
        const position = child.getPosition()
        child.setPosition(position[0] + 60, position[1] + 40)
        const nextPosition = child.getPosition()
        const nextParentPosition = parent.getPosition()
        childMoved =
          nextPosition[0] === position[0] + 60 &&
          nextPosition[1] === position[1] + 40
        parentMoved =
          nextParentPosition[0] !== parentPosition[0] ||
          nextParentPosition[1] !== parentPosition[1]
      }
      return {
        childMoved,
        modal: child.isModal(),
        parentEnabled: parent.isEnabled(),
        parentMoved,
      }
    },
    { id: mainWindowId, platform: process.platform },
  )
  if (
    !modal.modal ||
    (process.platform === 'win32' &&
      (modal.parentEnabled || !modal.childMoved || modal.parentMoved))
  ) {
    throw new Error(
      `Native modal did not block its parent: ${JSON.stringify(modal)}`,
    )
  }
  const restricted = await versionWindow.evaluate(() => {
    return (
      typeof window.desktop === 'undefined' && Boolean(window.desktopDialog)
    )
  })
  if (!restricted) {
    throw new Error('Dialog received unrestricted desktop access')
  }
  await window.evaluate(() => {
    window.cancelledDialog = window.interaction.dialog.open({
      id: 'cancelled-dialog',
      kind: 'notice',
      message: 'cancelled',
      title: 'cancelled',
    })
  })
  await window.evaluate(() =>
    window.interaction.dialog.dismiss('cancelled-dialog'),
  )
  if ((await window.evaluate(() => window.cancelledDialog)) !== null) {
    throw new Error('Queued dialog was not cancelled')
  }
  await window.evaluate(() => {
    window.queuedDialog = window.interaction.dialog.open({
      id: 'queued-dialog',
      kind: 'notice',
      message: 'queued',
      title: 'queued',
    })
  })
  await window.evaluate(() => window.interaction.window.getShellState())
  await finishDialog(versionWindow, () => version.press('Escape'))
  const queuedWindow = await waitForDialogWindow(app, errors)
  const queuedDialog = queuedWindow.getByRole('dialog', { name: 'queued' })
  await queuedDialog.waitFor()
  const parentBlocked = await app.evaluate(({ BrowserWindow }, id) => {
    return !BrowserWindow.fromId(id)?.isEnabled()
  }, mainWindowId)
  if (process.platform === 'win32' && !parentBlocked) {
    throw new Error('Queued dialog did not block the parent')
  }
  await finishDialog(queuedWindow, () =>
    queuedDialog.getByRole('button', { name: '确定' }).click(),
  )
  if ((await window.evaluate(() => window.queuedDialog)) !== true) {
    throw new Error('Queued dialog did not return confirmation')
  }
  const parentRestored = await app.evaluate(({ BrowserWindow }, id) => {
    return BrowserWindow.fromId(id)?.isEnabled()
  }, mainWindowId)
  if (process.platform === 'win32' && !parentRestored) {
    throw new Error('Closing the native dialogs did not restore the parent')
  }
  await window.evaluate(() => {
    window.promptResult = window.interaction.dialog.prompt({
      defaultValue: 'initial',
      height: 300,
      title: 'Interaction prompt',
      width: 520,
    })
  })
  const promptWindow = await waitForDialogWindow(app, errors)
  const prompt = promptWindow.getByRole('dialog', {
    name: 'Interaction prompt',
  })
  await prompt.waitFor()
  const promptSize = await app.evaluate(({ BrowserWindow }, id) => {
    const child = BrowserWindow.getAllWindows().find(
      (entry) => entry.getParentWindow()?.id === id && entry.isModal(),
    )
    return child?.getContentSize()
  }, mainWindowId)
  if (promptSize?.[0] !== 520 || promptSize?.[1] !== 300) {
    throw new Error(`Unexpected prompt size: ${JSON.stringify(promptSize)}`)
  }
  await prompt.locator('input').fill('updated')
  await finishDialog(promptWindow, () =>
    prompt.getByRole('button', { name: '确定' }).click(),
  )
  if ((await window.evaluate(() => window.promptResult)) !== 'updated') {
    throw new Error('Prompt did not return the entered value')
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
  await window.evaluate(() => {
    window.closedDialog = window.interaction.dialog.open({
      id: 'closed-dialog',
      kind: 'notice',
      message: 'close',
      title: 'close',
    })
  })
  const closedWindow = await waitForDialogWindow(app, errors)
  await closedWindow.getByRole('dialog', { name: 'close' }).waitFor()
  const closedEvent = closedWindow.waitForEvent('close')
  await app.evaluate(({ BrowserWindow }, id) => {
    const modal = BrowserWindow.getAllWindows().find((entry) => {
      return entry.getParentWindow()?.id === id && entry.isModal()
    })
    modal?.close()
  }, mainWindowId)
  await closedEvent
  if ((await window.evaluate(() => window.closedDialog)) !== null) {
    throw new Error('Closing the native window did not cancel the dialog')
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
    .getByRole('button', { exact: true, name: '连接与配对' })
    .click()
  const info = await window.evaluate(() => window.desktop.serverInfo())
  const printers = await window.evaluate(() => window.desktop.listPrinters())
  if (info.url !== `ws://127.0.0.1:${port}/v1`) {
    throw new Error(`Unexpected service address: ${info.url}`)
  }
  await window.getByRole('button', { name: '生成配对码' }).click()
  await window.getByText('在网页输入一次性配对码').waitFor()
  const pairing = await window.evaluate(() => window.desktop.serverInfo())
  if (!pairing.pairing || !/^\d{6}$/.test(pairing.pairing.code)) {
    throw new Error('Pairing code was not displayed')
  }
  socket = new WebSocket(info.url, { origin: 'https://print.example.com' })
  await new Promise((resolve, reject) => {
    socket.once('open', resolve)
    socket.once('error', reject)
  })
  const hello = await request(socket, '1', 'hello', {
    protocol: PROTOCOL_VERSION,
  })
  const pairingRequest = request(socket, '2', 'pair', {
    account: 'Smoke test',
    code: pairing.pairing.code,
  })
  const approvalWindow = await waitForDialogWindow(app, errors)
  const approval = approvalWindow.getByRole('dialog', {
    name: '允许此网页平台连接打印客户端？',
  })
  await approval.waitFor()
  await approval.getByText('https://print.example.com').waitFor()
  await approval.getByText('Smoke test').waitFor()
  await finishDialog(approvalWindow, () =>
    approval.getByRole('button', { name: '允许连接' }).click(),
  )
  const paired = await pairingRequest
  if (!hello.ok || !paired.ok) {
    throw new Error('Could not pair smoke test connection')
  }
  if (printers.length) {
    await app.evaluate(({ app }) => {
      app.on('web-contents-created', (_event, contents) => {
        const print = contents.print.bind(contents)
        contents.print = (options, callback) => {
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
                  pages === 1 && options.pageSize === 'A5',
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
    const watching = await request(socket, 'watch-jobs', 'jobs.watch')
    const reservation = await request(socket, 'reserve-pdf', 'jobs.reserve')
    if (!watching.ok || !reservation.ok) {
      throw new Error('Could not subscribe or reserve PDF job')
    }
    let changeReceived = false
    const receiveChange = (text) => {
      changeReceived ||= JSON.parse(text.toString()).event === 'jobs.changed'
    }
    socket.on('message', receiveChange)
    try {
      const submission = await request(socket, 'submit-pdf', 'jobs.submit', {
        request: {
          content: { data: smokePdf(), type: 'pdf' },
          copies: 1,
          input: {},
          options: { paperName: 'A5' },
          printerName: printers[0].name,
        },
        token: reservation.result.token,
      })
      if (!submission.ok) {
        throw new Error(`Could not submit PDF: ${JSON.stringify(submission)}`)
      }
      await window.waitForFunction(
        async (id) => {
          const jobs = await window.desktop.listJobs()
          const task = jobs.find((entry) => entry.id === id)
          if (task?.status === 'failed' || task?.status === 'unknown') {
            throw new Error(`PDF print failed: ${task.error}`)
          }
          return task?.status === 'submitted'
        },
        submission.result.id,
        { timeout: 10000 },
      )
      if (!changeReceived) {
        await new Promise((resolve) => setTimeout(resolve, 250))
      }
      if (!changeReceived) {
        throw new Error('Missing jobs.changed after PDF submission')
      }
      const unwatched = await request(socket, 'unwatch-jobs', 'jobs.unwatch')
      if (!unwatched.ok) {
        throw new Error('Could not unsubscribe from job changes')
      }
    } finally {
      socket.off('message', receiveChange)
    }
  }
  if (printers.length) {
    const selecting = request(socket, '3', 'printers.select')
    const pickerWindow = await waitForDialogWindow(app, errors)
    const picker = pickerWindow.getByRole('dialog', { name: '选择打印机' })
    await picker.waitFor()
    await picker.getByLabel('打印机').click()
    await pickerWindow
      .getByText(printers[0].displayName || printers[0].name, { exact: true })
      .click()
    await finishDialog(pickerWindow, () =>
      picker.getByRole('button', { exact: true, name: '打印' }).click(),
    )
    const selected = await selecting
    if (!selected.ok || selected.result.name !== printers[0].name) {
      throw new Error('Printer selection did not return the chosen printer')
    }
  }
  const cancelling = request(socket, '4', 'printers.select')
  const pickerWindow = await waitForDialogWindow(app, errors)
  const picker = pickerWindow.getByRole('dialog', { name: '选择打印机' })
  await picker.waitFor()
  await finishDialog(pickerWindow, () => picker.press('Escape'))
  const cancelled = await cancelling
  if (cancelled.ok || cancelled.error.code !== 'PRINTER_SELECTION_CANCELLED') {
    throw new Error('Printer selection cancellation was not reported')
  }
  await app.evaluate(({ BrowserWindow }) => {
    const original = BrowserWindow.prototype.loadFile
    globalThis.smokeLoadFile = original
    BrowserWindow.prototype.loadFile = function (file, ...args) {
      if (file.endsWith('dialog.html')) {
        return Promise.reject(new Error('Injected dialog load failure'))
      }
      return original.call(this, file, ...args)
    }
  })
  let failureTimeout
  try {
    const dialogFailure = await window.evaluate(async () => {
      try {
        await window.interaction.dialog.alert({
          message: 'failure',
          title: 'failure',
        })
        return null
      } catch (error) {
        return error.message
      }
    })
    if (dialogFailure !== '无法打开对话框，请查看诊断日志。') {
      throw new Error(`Unexpected dialog failure: ${dialogFailure}`)
    }
    const failedSelection = await Promise.race([
      request(socket, '5', 'printers.select'),
      new Promise((resolve, reject) => {
        failureTimeout = setTimeout(() => {
          reject(new Error('Failed dialog left the printer request pending'))
        }, 10000)
      }),
    ])
    if (
      failedSelection.ok ||
      failedSelection.error.code !== 'PRINTER_SELECTION_CANCELLED'
    ) {
      throw new Error('Dialog failure did not cancel the printer request')
    }
    await window
      .getByRole('alert')
      .getByText('无法打开对话框，请查看诊断日志。')
      .waitFor()
    const logs = await window.evaluate(() => window.desktop.listLogs())
    if (!logs.some((entry) => entry.includes('Injected dialog load failure'))) {
      throw new Error('Dialog failure was not recorded in diagnostics')
    }
  } finally {
    clearTimeout(failureTimeout)
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.prototype.loadFile = globalThis.smokeLoadFile
    })
  }
  socket.send(
    JSON.stringify({ id: '6', method: 'printers.select', params: {} }),
  )
  const disconnectedWindow = await waitForDialogWindow(app, errors)
  await disconnectedWindow.getByRole('dialog', { name: '选择打印机' }).waitFor()
  const disconnectedClosed = disconnectedWindow.waitForEvent('close')
  socket.close()
  await disconnectedClosed
  await window.waitForFunction(async () => {
    return (await window.desktop.getPrinterSelection()) === null
  })
  const reconnected = await window.evaluate(() => window.desktop.reconnect())
  if (reconnected.url !== info.url || reconnected.pairing !== null) {
    throw new Error('Service did not restart correctly')
  }
  const renderPath = packaged
    ? join(
        import.meta.dirname,
        'release',
        'win-unpacked',
        'resources',
        'app.asar',
        'dist',
        'ui',
        'render.html',
      )
    : join(import.meta.dirname, 'dist', 'ui', 'render.html')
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
  const title = await window.title()
  await Promise.all([
    app.waitForEvent('close'),
    window.getByRole('button', { exact: true, name: '关闭窗口' }).click(),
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
            'release',
            'win-unpacked',
            'Print Studio.exe',
          ),
        }
      : { args: ['.', `--user-data-dir=${data}`], cwd: import.meta.dirname },
  )
  try {
    const restoredWindow = await restarted.firstWindow()
    await restoredWindow.waitForFunction(
      () => document.documentElement.getAttribute('theme-mode') === 'dark',
    )
  } finally {
    await restarted.close()
  }
  console.log(
    JSON.stringify({
      defaultPrinter:
        printers.find((printer) => printer.isDefault)?.name ?? null,
      errors,
      printers: printers.length,
      printerSelection: true,
      rendered: true,
      title,
      url: info.url,
    }),
  )
} finally {
  socket?.close()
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
