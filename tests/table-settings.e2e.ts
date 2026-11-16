import { expect, test } from '@playwright/test'

test('previews, resets, cancels and confirms every element settings dialog', async ({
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

  for (const type of [
    'text',
    'rect',
    'ellipse',
    'line',
    'image',
    'barcode',
    'qrcode',
    'table',
  ]) {
    await target.evaluate((type) => {
      const ctx = (
        window as unknown as {
          __designer: import('../src/designer/context/editor-context').EditorContext
        }
      ).__designer
      ctx.events.on('*', console.log)
      const store = ctx.store()
      store.document.create()
      const node = store.element.add(type)
      if (!node) {
        throw new Error(`Missing element ${type}`)
      }
      store.element.rename(node.id, 'Original')
      store.selection.set([node.id])
      store.ui.openDialog('element')
    }, type)
    const dialog = target.locator(
      '.base-dialog-host[data-dialog-active="true"]',
    )
    const name = dialog.getByPlaceholder('在图层面板中显示的名称')
    await name.fill('Preview')
    await expect
      .poll(() =>
        target.evaluate(() => {
          const store = (
            window as unknown as {
              __designer: import('../src/designer/context/editor-context').EditorContext
            }
          ).__designer.store()
          return {
            committed: store.document.getDocument().pages[0].elements[0].name,
            live: store.document.data.pages[0].elements[0].name,
          }
        }),
      )
      .toEqual({ committed: 'Original', live: 'Preview' })
    await dialog.getByRole('button', { exact: true, name: '复位' }).click()
    await expect(name).toHaveValue('Original')
    await name.fill('Cancelled')
    await dialog.getByRole('button', { exact: true, name: '取消' }).click()
    await target.evaluate(() => {
      const store = (
        window as unknown as {
          __designer: import('../src/designer/context/editor-context').EditorContext
        }
      ).__designer.store()
      if (store.document.data.pages[0].elements[0].name !== 'Original') {
        throw new Error('Cancel did not restore initial state')
      }
      store.ui.openDialog('element')
    })
    await name.fill('Closed')
    await dialog.locator('.base-dialog__close').click()
    await target.evaluate(() => {
      const store = (
        window as unknown as {
          __designer: import('../src/designer/context/editor-context').EditorContext
        }
      ).__designer.store()
      if (store.document.data.pages[0].elements[0].name !== 'Original') {
        throw new Error('Close did not restore initial state')
      }
      store.ui.openDialog('element')
    })
    await name.fill('First edit')
    await name.fill('Confirmed')
    await dialog.getByRole('button', { exact: true, name: '确认' }).click()
    await target.evaluate(() => {
      const store = (
        window as unknown as {
          __designer: import('../src/designer/context/editor-context').EditorContext
        }
      ).__designer.store()
      if (
        store.document.getDocument().pages[0].elements[0].name !== 'Confirmed'
      ) {
        throw new Error('Confirm did not commit preview')
      }
      store.history.undo()
      if (store.document.data.pages[0].elements[0].name !== 'Original') {
        throw new Error('Confirmation was not a single undo step')
      }
      store.history.redo()
      if (store.document.data.pages[0].elements[0].name !== 'Confirmed') {
        throw new Error('Redo did not restore confirmation')
      }
    })
  }
  expect(
    events.some((event) => event.startsWith('action:document.finishPreview')),
  ).toBe(true)
  expect(errors).toEqual([])
})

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

test('batch edits common settings with mixed values and preserves exclusive props', async ({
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
    store.document.create()
    const first = store.element.add('text')
    const second = store.element.add('text')
    if (!first || !second) {
      throw new Error('Missing selected elements')
    }
    store.element.updateProps(second.id, {
      color: '#ff0000',
      content: { format: 'plain', value: 'Second' },
      fontSize: 24,
    })
    store.selection.set([first.id, second.id])
    ctx.commands.invoke('element.openSettings')
  })
  const dialog = target.locator('.base-dialog-host[data-dialog-active="true"]')
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('[data-inspector-key="content"]')).toHaveCount(0)
  await expect(dialog.locator('[data-inspector-key="autoHeight"]')).toHaveCount(
    0,
  )
  const width = dialog.locator('[data-inspector-key="width"] input')
  await width.fill('80')
  await width.blur()
  await dialog.getByText('字体', { exact: true }).first().click()
  const size = dialog.locator('[data-inspector-key="fontSize"] input')
  await expect(size).toHaveValue('')
  await size.fill('32')
  await size.blur()
  await expect(size).toHaveValue('32')
  await dialog.getByRole('button', { exact: true, name: '确认' }).click()
  const values = await target.evaluate(() => {
    const store = (
      window as unknown as {
        __designer: import('../src/designer/context/editor-context').EditorContext
      }
    ).__designer.store()
    const values = store.selection.nodes.map((node) => {
      return {
        size: node.props.fontSize,
        text: (node.props.content as { value: string }).value,
        width: node.width,
      }
    })
    store.history.undo()
    const restored = store.document.data.pages[0].elements.map(
      (node) => node.props.fontSize,
    )
    return { restored, values }
  })
  expect(values.values.map((node) => node.size)).toEqual([32, 32])
  expect(values.values.map((node) => node.width)).toEqual([80, 80])
  expect(values.values[1].text).toBe('Second')
  expect(values.restored).toEqual([12, 24])
  expect(
    events.filter((event) => event.startsWith('action:element.updateProps'))
      .length,
  ).toBeGreaterThanOrEqual(2)
  expect(errors).toEqual([])
})
