import { expect, test } from '@playwright/test'
import { mkdtemp, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

const desktopDirectory = resolve(import.meta.dirname, '..')
const desktopRequire = createRequire(join(desktopDirectory, 'package.json'))

test('navigates task pages from the collapsed sidebar', async () => {
  const dataDirectory = await mkdtemp(join(tmpdir(), 'print-studio-sidebar-'))
  const app = await electron.launch({
    args: ['.', `--user-data-dir=${dataDirectory}`],
    cwd: desktopDirectory,
    executablePath: desktopRequire('electron') as string,
  })
  try {
    const window = await app.firstWindow()
    const sidebar = window.getByRole('navigation', { name: '主菜单' })
    await sidebar.getByRole('button', { name: '折叠侧栏' }).click()
    const trigger = sidebar.getByRole('button', {
      exact: true,
      name: '打印任务',
    })
    await trigger.click()
    const menu = window.getByRole('menu', { name: '打印任务' })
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
  } finally {
    await app.close()
    await rm(dataDirectory, { force: true, recursive: true })
  }
})
