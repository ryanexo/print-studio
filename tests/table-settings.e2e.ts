import { expect, test } from '@playwright/test'

test('edits table settings with navigation, search, live feedback and undo', async ({
  page,
}) => {
  const errors: string[] = []
  const events: string[] = []
  page.on('console', (message) => {
    events.push(message.text())
  })
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  const frame = page.frames().find((frame) => frame.url().includes('designer'))
  const target = frame ?? page
  await target.waitForFunction(() =>
    Boolean(
      (
        window as unknown as {
          __designer: import('../src/designer/context/editor-context').EditorContext
        }
      ).__designer,
    ),
  )
  await target.evaluate(() => {
    const ctx = (
      window as unknown as {
        __designer: import('../src/designer/context/editor-context').EditorContext
      }
    ).__designer
    ctx.events.on('*', console.log)
    const store = ctx.store()
    const node = store.element.add('table')
    if (!node) {
      throw new Error('Missing table')
    }
    store.element.updateProps(node.id, {
      summary: {
        columns: { '0': { text: '合计', type: 'text' } },
        enabled: true,
      },
    })
    store.selection.set([node.id])
    store.ui.openDialog('element')
  })
  const workspace = target.locator('.settings-workspace')
  await expect(workspace).toBeVisible()
  await expect
    .poll(async () => {
      const box = await workspace.boundingBox()
      return box?.width ?? 0
    })
    .toBeGreaterThan(1200)
  await workspace.getByRole('button', { name: '表头样式' }).click()
  await expect(workspace.getByText('表头独立边框')).toBeVisible()
  await workspace.getByPlaceholder('搜索设置名称').fill('汇总行')
  await expect(workspace.getByText('汇总行边框', { exact: true })).toBeVisible()
  await workspace.getByRole('button', { name: '汇总行' }).click()
  await expect(
    workspace.locator('.settings-workspace__paper tfoot'),
  ).toContainText('合计')
  const style = workspace.locator('.table-cell-style').first()
  await style.locator('summary').click()
  await expect(style.getByText('恢复继承')).toBeVisible()
  await style.locator('.t-switch').click()
  await expect(
    workspace.getByRole('button', { exact: true, name: '撤销' }),
  ).toBeEnabled()
  await workspace.getByRole('button', { exact: true, name: '撤销' }).click()
  await workspace.getByRole('button', { exact: true, name: '重做' }).click()
  await page.screenshot({
    fullPage: true,
    path: 'test-results/table-settings.png',
  })
  expect(
    events.some((message) => message.startsWith('action:history.undo')),
  ).toBe(true)
  expect(errors).toEqual([])
})

test('returns from continuation layout to the original settings workspace', async ({
  page,
}) => {
  const errors: string[] = []
  const events: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => events.push(message.text()))
  await page.goto('/')
  const target =
    page.frames().find((frame) => frame.url().includes('designer')) ?? page
  await target.waitForFunction(() =>
    Boolean((window as unknown as { __designer?: unknown }).__designer),
  )
  await target.evaluate(() => {
    const ctx = (
      window as unknown as {
        __designer: import('../src/designer/context/editor-context').EditorContext
      }
    ).__designer
    ctx.events.on('*', console.log)
    const store = ctx.store()
    const node = store.element.add('table')
    if (!node) {
      throw new Error('Missing table')
    }
    store.element.updateProps(node.id, {
      overflow: { ...(node.props.overflow as object), enabled: true },
    })
    store.selection.set([node.id])
    store.ui.openDialog('element')
  })
  const workspace = target.locator('.settings-workspace:visible')
  await workspace.getByRole('button', { name: '打印与分页' }).click()
  const editor = workspace.locator('.settings-workspace__scroll')
  await editor.evaluate((element) => {
    element.scrollTop = 80
  })
  const scrollTop = await editor.evaluate((element) => element.scrollTop)
  await workspace.getByRole('button', { exact: true, name: '编辑' }).click()
  await expect(workspace).toHaveCount(0)
  const banner = target.locator('[data-tutorial-control="template-done"]')
  await expect(banner).toBeVisible()
  await target.evaluate(() => {
    const ctx = (
      window as unknown as {
        __designer: import('../src/designer/context/editor-context').EditorContext
      }
    ).__designer
    ctx.store().element.add('text')
  })
  await banner.click()
  await expect(workspace).toBeVisible()
  await expect(workspace.locator('[aria-current="page"]')).toContainText(
    '打印与分页',
  )
  expect(await editor.evaluate((element) => element.scrollTop)).toBe(scrollTop)
  await workspace.getByRole('button', { exact: true, name: '编辑' }).click()
  await expect(workspace).toHaveCount(0)
  await banner.click()
  await expect(workspace).toBeVisible()
  expect(
    events.some((event) => event.startsWith('action:navigation.enterTemplate')),
  ).toBe(true)
  expect(
    events.some((event) => event.startsWith('action:ui.resumeDialog')),
  ).toBe(true)
  expect(errors).toEqual([])
})
