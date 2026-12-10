import { expect } from '@playwright/test'
import { stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import { test } from './desktop-fixture'

test('shows TLS help in both themes and manages generated certificates through the desktop bridge', async ({
  desktop: { app },
}) => {
  const page = await app.firstWindow()
  const workspace = await app.browserWindow(page)
  const [width, height] = await workspace.evaluate((window) => {
    const [width, height] = window.getMinimumSize()
    window.setSize(width, height)
    return [width, height]
  })
  await page.waitForFunction(
    ({ height, width }) => innerWidth === width && innerHeight === height,
    { height, width },
  )
  await page.getByRole('button', { exact: true, name: '网页配对' }).click()
  await page.getByRole('link', { name: '连接设置' }).click()
  const toggle = page.getByRole('switch', { name: '启用 TLS' })
  const guideButton = page.getByRole('button', { name: '证书信任指南' })
  await expect(toggle).toBeDisabled()
  await toggle.hover()
  const reason = page.getByText('请先选择证书和私钥，或生成证书。', {
    exact: true,
  })
  await expect(reason.nth(1)).toBeVisible()
  await guideButton.hover()
  await expect(reason.nth(1)).toHaveCount(0)
  await toggle.focus()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Tab')
  await expect(toggle).toBeFocused()
  await expect(reason.nth(1)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(reason.nth(1)).toHaveCount(0)

  const icon = guideButton.locator('svg')
  for (const theme of ['light', 'dark'] as const) {
    await page.evaluate((value) => window.desktop.setTheme(value), theme)
    await expect(page.locator('html')).toHaveAttribute('theme-mode', theme)
    await expect(icon).toBeVisible()
    expect((await icon.boundingBox())?.width).toBeGreaterThanOrEqual(20)
    await expect(icon).toHaveAttribute('stroke-width', '2.15')
    const stroke = await icon.evaluate((svg) => getComputedStyle(svg).stroke)
    const ink = await page
      .locator('body')
      .evaluate((body) => getComputedStyle(body).color)
    expect(stroke).toBe(ink)
  }

  // 验证 IPC 选择的系统打开目标，不弹出外部安装窗口或修改信任库。
  const opened = await app.evaluateHandle(({ shell }) => {
    const paths: string[] = []
    shell.openPath = async (path) => {
      paths.push(path)
      return ''
    }
    return paths
  })
  const generate = page.getByRole('button', { exact: true, name: '生成证书' })
  await generate.click()
  const guide = page.getByRole('dialog', { name: '证书信任指南' })
  await expect(guide.getByText('1. 获取公开根证书')).toBeVisible()
  await guide.getByRole('button', { exact: true, name: '打开根证书' }).click()
  await guide.getByRole('button', { name: '打开证书所在文件夹' }).click()
  await expect(guide).toBeVisible()
  const config = await page.evaluate(
    async () => (await window.desktop.serverInfo()).config,
  )
  const directory = dirname(config.certificatePath)
  expect(await opened.jsonValue()).toEqual([
    join(directory, 'print-studio-root.crt'),
    directory,
  ])
  await expect(stat(directory)).resolves.toBeDefined()
  await expect(
    page.evaluate(() =>
      window.desktop.openGeneratedTlsLocation('C:/external' as never),
    ),
  ).rejects.toThrow('无效的 TLS 文件打开目标')
  await guide.getByRole('button', { name: '关闭' }).click()
  await expect(guide).toBeHidden()
  await expect(generate).toHaveCount(0)
  await expect(page.getByRole('button', { name: '选择证书…' })).toHaveCount(0)

  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  await expect(guideButton).toBeEnabled()
  await guideButton.press('Enter')
  await expect(guide).toBeVisible()
  await guide.getByText('Linux', { exact: true }).click()
  await expect(
    guide.getByText(/在你打开网页所用的浏览器中进入证书管理/),
  ).toBeVisible()
  await expect(guide.getByText(/先回到客户端启用 TLS/)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(guide).toBeHidden()
  await expect(guideButton).toBeFocused()

  await page.getByRole('button', { name: '删除生成的证书' }).click()
  const confirm = page.getByRole('dialog', { name: '删除生成的 TLS 证书？' })
  await expect(confirm.getByText(/1 组证书和私钥/)).toBeVisible()
  await expect(confirm.getByText(/停用 TLS 并重启监听/)).toBeVisible()
  await confirm.getByRole('button', { name: '删除生成的证书' }).click()
  await expect(generate).toBeEnabled()
  await expect(stat(directory)).rejects.toMatchObject({ code: 'ENOENT' })
  const snapshot = await page.evaluate(() => window.desktop.serverInfo())
  expect(snapshot.config).toMatchObject({
    certificatePath: '',
    keyPath: '',
    tlsEnabled: false,
  })
  expect(snapshot.generatedTls).toEqual({ count: 0, inUse: false })
})
