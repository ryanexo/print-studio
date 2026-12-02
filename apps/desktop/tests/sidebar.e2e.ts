import type { Page } from 'playwright'

import { expect } from '@playwright/test'
import { createPrintClient, PRINT_CLIENT_PATH } from '@printstack/bridge'
import { WebSocket } from 'ws'

import { test } from './desktop-fixture'

/** 折叠侧栏并展开打印任务菜单。 */
async function openTaskMenu(window: Page) {
  const sidebar = window.getByRole('navigation', { name: '主菜单' })
  await sidebar.getByRole('button', { name: '折叠侧栏' }).click()
  const trigger = sidebar.getByRole('button', { exact: true, name: '打印任务' })
  await trigger.click()
  return {
    menu: window.getByRole('menu', { name: '打印任务' }),
    sidebar,
    trigger,
  }
}

/** 模拟由业务网页发起的连接，结束后还原 WebSocket 构造器。 */
async function withPairingClient(
  port: number,
  run: (client: ReturnType<typeof createPrintClient>) => Promise<void>,
): Promise<void> {
  const original = globalThis.WebSocket
  class BrowserSocket extends WebSocket {
    constructor(url: string | URL) {
      super(url, { origin: 'https://print.example.com' })
    }
  }
  Object.assign(globalThis, { WebSocket: BrowserSocket })
  try {
    const client = createPrintClient({
      account: 'Popup isolation',
      storage: null,
      url: `ws://127.0.0.1:${port}${PRINT_CLIENT_PATH}`,
    })
    try {
      await run(client)
    } finally {
      client.dispose()
    }
  } finally {
    Object.assign(globalThis, { WebSocket: original })
  }
}

test('navigates task pages from the collapsed sidebar', async ({
  desktop: { app },
}) => {
  const window = await app.firstWindow()
  const { menu, sidebar, trigger } = await openTaskMenu(window)
  const queue = menu.getByRole('menuitem', { name: '进行中任务' })
  const history = menu.getByRole('menuitem', { name: '任务历史' })
  await expect(queue).toBeFocused()
  const triggerBounds = await trigger.boundingBox()
  const menuBounds = await menu.boundingBox()
  if (!triggerBounds || !menuBounds) {
    throw new Error('Sidebar menu and trigger must be visible')
  }
  expect(menuBounds.x).toBeGreaterThanOrEqual(
    triggerBounds.x + triggerBounds.width,
  )
  await window.keyboard.press('ArrowDown')
  await expect(history).toBeFocused()
  await window.keyboard.press('Enter')
  await expect(menu).toBeHidden()
  await expect(trigger).toBeFocused()
  await trigger.press('Enter')
  await expect(history).toHaveAttribute('aria-current', 'page')
  await expect(queue).toBeFocused()
  await window.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  await expect(trigger).toBeFocused()
  await trigger.press('Enter')
  await expect(queue).toBeFocused()
  await window.keyboard.press('Tab')
  await expect(menu).toBeHidden()
  await expect(
    sidebar.getByRole('button', { exact: true, name: '打印机管理' }),
  ).toBeFocused()
  await trigger.click()
  await queue.click()
  await expect(menu).toBeHidden()
  await trigger.click()
  await expect(queue).toHaveAttribute('aria-current', 'page')
  await window.getByRole('heading', { name: '进行中任务' }).first().click()
  await expect(menu).toBeHidden()
})

test('blocks an open background popup during pairing approval', async ({
  desktop: { app, port },
}) => {
  const window = await app.firstWindow()
  const heading = window.getByRole('heading', { level: 1 })
  const activePage = await heading.innerText()
  const { menu } = await openTaskMenu(window)
  const queue = menu.getByRole('menuitem', { name: '进行中任务' })
  await expect(queue).toBeFocused()
  const bounds = await queue.boundingBox()
  if (!bounds) throw new Error('Sidebar menu must be visible')

  await withPairingClient(port, async (client) => {
    const paired = client.connect().then(
      () => ({ state: client.state }),
      (error: unknown) => ({ error }),
    )
    const approval = window.getByRole('dialog', {
      name: '允许此网页平台连接打印客户端？',
    })
    await expect(approval).toBeVisible()
    const backgroundMenu = window.getByRole('menu', {
      includeHidden: true,
      name: '打印任务',
    })
    await expect(backgroundMenu).toBeHidden()
    expect(
      await window.evaluate(
        (position) => {
          const target = document.elementFromPoint(position.x, position.y)
          return Boolean(target?.closest('[role="menu"]'))
        },
        { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 },
      ),
    ).toBe(false)
    await window.keyboard.press('Tab')
    await expect(approval.locator(':focus')).toBeVisible()
    await approval.getByRole('button', { name: '允许连接' }).click()
    expect(await paired).toEqual({ state: 'ready' })
    await expect(approval).toBeHidden()
    await expect(heading).toHaveText(activePage)
  })
})

test('keeps dialog dropdowns usable at the minimum window size', async ({
  desktop: { app },
}) => {
  const window = await app.firstWindow()
  const workspace = await app.browserWindow(window)
  const [width, height] = await workspace.evaluate((view) => {
    const [width, height] = view.getMinimumSize()
    view.setSize(width, height)
    return [width, height]
  })
  await window.waitForFunction(
    ({ height, width }) => innerWidth === width && innerHeight === height,
    { height, width },
  )
  await window.getByRole('button', { exact: true, name: '设置' }).click()
  const clearHistory = window.getByRole('button', {
    exact: true,
    name: '清理任务历史',
  })
  await clearHistory.click()
  const dialog = window.getByRole('dialog', { name: '清理任务历史' })
  const range = dialog.getByLabel('时间范围')
  await range.click()
  await window.getByText('过去 24 小时', { exact: true }).click()
  await expect(range).toHaveValue('过去 24 小时')
  await dialog.getByRole('button', { name: '取消' }).click()
  await expect(dialog).toBeHidden()
  await expect(window.getByRole('heading', { level: 1 })).toBeFocused()
})
