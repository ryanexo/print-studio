import { expect } from '@playwright/test'

import { test } from './desktop-fixture'

test('cancels without saving and remembers hiding to the tray across restarts', async ({
  desktop,
}) => {
  const page = await desktop.app.firstWindow()
  const close = page.getByRole('button', { exact: true, name: '关闭窗口' })
  const dialog = page.getByRole('dialog', { exact: true, name: '关闭窗口' })
  const remember = dialog.getByRole('checkbox', { name: '不再询问' })
  const rememberLabel = dialog.getByText('不再询问', { exact: true })

  await close.click()
  await expect(dialog.getByRole('button')).toHaveText([
    '取消',
    '最小化到托盘',
    '关闭窗口',
  ])
  await expect(
    dialog.getByRole('button', { exact: true, name: '关闭窗口' }),
  ).toHaveClass(/t-button--theme-danger/)
  await rememberLabel.click()
  await expect(remember).toBeChecked()
  await dialog.getByRole('button', { name: '取消' }).click()
  await expect(dialog).toBeHidden()
  expect(
    await page.evaluate(() => window.desktop.getGeneralPreferences()),
  ).toMatchObject({
    closeBehavior: 'ask',
    trayEnabled: true,
  })

  await close.click()
  await expect(remember).not.toBeChecked()
  await rememberLabel.click()
  await expect(remember).toBeChecked()
  await dialog.getByRole('button', { name: '最小化到托盘' }).click()
  await expect
    .poll(() =>
      page.evaluate(async () =>
        (await window.interaction.window.getAll()).some(
          ({ id, visible }) => id === 'main' && visible,
        ),
      ),
    )
    .toBe(false)
  expect(
    await page.evaluate(() => window.desktop.getGeneralPreferences()),
  ).toMatchObject({
    closeBehavior: 'direct',
    trayEnabled: true,
  })

  const restarted = await desktop.restart()
  const restored = await restarted.firstWindow()
  await restored.getByRole('button', { exact: true, name: '关闭窗口' }).click()
  await expect
    .poll(() =>
      restarted.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().some((window) => window.isVisible()),
      ),
    )
    .toBe(false)
  await expect(restored.getByRole('dialog', { name: '关闭窗口' })).toBeHidden()
})
