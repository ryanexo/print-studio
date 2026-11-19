import { expect, test } from '@playwright/test'

import costSheet from '../src/designer/template-library/builtin/cost-sheet.json' with { type: 'json' }

test('opens and resizes table structure without resize observer errors', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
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
    const store = ctx.store()
    store.document.create()
    const node = store.element.add('table')
    if (!node) {
      throw new Error('Missing table')
    }
    store.selection.set([node.id])
    store.ui.openDialog('element')
  })

  const workspace = target.locator('.settings-workspace')
  await workspace.getByRole('button', { name: '结构与列' }).click()
  const viewport = workspace.locator('.table-structure__viewport')
  const table = viewport.locator('.table-structure__table')
  await expect(table).toBeVisible()
  for (const width of [1200, 800, 1440]) {
    await page.setViewportSize({ height: 1000, width })
    await expect
      .poll(async () => {
        return table.evaluate((element) => {
          const viewportWidth = element.parentElement?.clientWidth ?? 0
          return Math.abs(
            element.getBoundingClientRect().width -
              Math.max(
                280,
                viewportWidth,
                element.querySelectorAll('col').length * 120,
              ),
          )
        })
      })
      .toBeLessThan(2)
  }
  await page.waitForTimeout(100)
  expect(errors).toEqual([])
})

test('switches row data sources atomically and edits independent column headers', async ({
  page,
}, testInfo) => {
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
    store.dataSource.upsert({
      key: 'order',
      label: '订单数据',
      sampleData: { items: [{ name: '动态商品', quantity: 3 }] },
      schema: [
        { name: 'id', type: 'string' },
        {
          children: [
            { name: 'name', type: 'string' },
            { name: 'quantity', type: 'number' },
          ],
          name: 'items',
          type: 'array',
        },
      ],
      type: 'object',
    })
    const node = store.element.add('table')
    if (!node) {
      throw new Error('Missing table')
    }
    store.element.updateProps(node.id, {
      columns: [
        { align: 'left', bind: 'name', title: '名称', width: 2 },
        { align: 'right', bind: 'quantity', title: '数量', width: 1 },
      ],
      headerFontSize: 12,
      rows: [['静态商品', '1']],
    })
    store.selection.set([node.id])
    store.ui.openDialog('element')
  })
  const workspace = target.locator('.settings-workspace')
  const preview = workspace.locator('.settings-workspace__paper')
  await workspace.getByRole('button', { name: '数据行' }).click()
  const dataSource = workspace.locator('.table-data-source:visible')
  await expect(dataSource).toBeVisible()
  await expect
    .poll(async () => {
      return dataSource.evaluate((element) => {
        const style = getComputedStyle(element)
        return `${style.paddingTop} ${style.paddingBottom}`
      })
    })
    .toBe('8px 12px')
  const dataSourceField = workspace.locator(
    '.table-data-source .designer-field',
  )
  const dataSourceLabel = dataSourceField.locator('.t-form__label')
  const dataSourceContent = dataSourceField.locator(
    '.table-data-source__content',
  )
  await expect(dataSourceLabel).toBeVisible()
  await expect(dataSourceContent).toBeVisible()
  const labelBox = await dataSourceLabel.boundingBox()
  const contentBox = await dataSourceContent.boundingBox()
  expect(labelBox).not.toBeNull()
  expect(contentBox).not.toBeNull()
  expect(contentBox?.x ?? 0).toBeGreaterThan(labelBox?.x ?? 0)
  expect(Math.abs((contentBox?.y ?? 0) - (labelBox?.y ?? 0))).toBeLessThan(12)
  await expect(
    workspace.getByRole('grid', { name: '数据行网格' }),
  ).toBeVisible()
  await expect(
    workspace.locator('[data-inspector-key="dataPreview"]'),
  ).toHaveCount(0)
  await expect(workspace).not.toContainText('行数据绑定：')
  await workspace.getByText('动态数据', { exact: true }).click()
  let picker = target.locator('.binding-picker')
  await expect(picker).toBeVisible()
  await target
    .getByRole('dialog', { name: '选择行数据源' })
    .getByRole('button', { exact: true, name: '关闭' })
    .click()
  await expect(picker).toHaveCount(0)
  await expect(workspace.getByRole('radio', { name: '静态数据' })).toBeChecked()
  await expect(
    workspace.getByRole('radio', { name: '动态数据' }),
  ).not.toBeChecked()
  await expect(
    workspace.getByRole('grid', { name: '数据行网格' }),
  ).toBeVisible()
  await expect(preview).toContainText('静态商品')
  await workspace.getByText('动态数据', { exact: true }).click()
  picker = target.locator('.binding-picker')
  await picker.getByRole('button', { name: '订单数据 order 2' }).click()
  await picker.locator('button[title="order.items"]').click()
  await picker.locator('#replace').click()
  await expect(picker).toHaveCount(0)
  await expect(workspace.getByRole('grid', { name: '数据行网格' })).toHaveCount(
    0,
  )
  await expect(workspace.locator('.table-data-source__binding')).toContainText(
    '订单数据',
  )
  await expect(workspace.locator('.table-data-source__binding')).toContainText(
    'order.items',
  )
  const sourceContentGap = await dataSourceContent.evaluate((element) => {
    return getComputedStyle(element).rowGap
  })
  expect(sourceContentGap).toBe('12px')
  await expect(preview).toContainText('动态商品')
  await expect(preview).not.toContainText('静态商品')
  await workspace.getByRole('button', { exact: true, name: '更换' }).click()
  await expect(picker).toBeVisible()
  await expect(picker.locator('button[title="order.items"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await target
    .getByRole('dialog', { name: '选择行数据源' })
    .getByRole('button', { exact: true, name: '关闭' })
    .click()
  await workspace.getByText('静态数据', { exact: true }).click()
  await expect(
    workspace.getByRole('grid', { name: '数据行网格' }),
  ).toBeVisible()
  await expect(workspace.locator('.table-data-source__binding')).toHaveCount(0)
  await workspace.getByRole('button', { exact: true, name: '撤销' }).click()
  await expect(preview).toContainText('动态商品')
  await expect(workspace.getByRole('grid', { name: '数据行网格' })).toHaveCount(
    0,
  )
  await workspace.getByRole('button', { name: '结构与列' }).click()
  const structureDataSource = workspace.locator('.table-data-source:visible')
  await expect(structureDataSource).toBeVisible()
  await expect(
    structureDataSource.evaluate((element) => {
      const style = getComputedStyle(element)
      return `${style.paddingTop} ${style.paddingBottom}`
    }),
  ).resolves.toBe('8px 12px')
  const style = workspace.locator('.table-header-style:visible')
  const inherit = style.getByRole('switch').first()
  await expect(style.locator('.table-header-style__grid')).toHaveCount(0)
  await inherit.click()
  await expect(
    style.locator('.table-header-style__grid > .designer-field'),
  ).toHaveCount(9)
  const size = style
    .locator('.designer-field')
    .filter({ has: target.getByText('字号', { exact: true }) })
    .locator('input')
  await size.fill('22')
  await size.blur()
  await expect(preview.locator('th').first()).toHaveCSS(
    'font-size',
    '29.3333px',
  )
  await expect(preview.locator('th').nth(1)).toHaveCSS('font-size', '16px')
  await page.screenshot({
    path: testInfo.outputPath('column-header-style.png'),
  })
  await inherit.click()
  await expect(preview.locator('th').first()).toHaveCSS('font-size', '16px')
  expect(
    events.some((event) => event.startsWith('action:element.update')),
  ).toBe(true)
  expect(events.some((event) => event.startsWith('action:history.undo'))).toBe(
    true,
  )
  expect(errors).toEqual([])
})

for (const fixed of [false, true]) {
  test(`keeps cost sheet columns bounded after adding, dragging and manual widths (fixed: ${fixed})`, async ({
    page,
  }) => {
    const events: string[] = []
    const errors: string[] = []
    page.on('console', (message) => events.push(message.text()))
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto('/')
    const target =
      page.frames().find((frame) => frame.url().includes('designer')) ?? page
    await target.waitForFunction(() =>
      Boolean((window as unknown as { __designer?: unknown }).__designer),
    )
    await target.evaluate(
      ({ document, fixed }) => {
        const ctx = (
          window as unknown as {
            __designer: import('../src/designer/context/editor-context').EditorContext
          }
        ).__designer
        ctx.events.on('*', console.log)
        const store = ctx.store()
        store.document.load(
          document as import('../src/core/types').PrintDocument,
        )
        const node = store.document.data.pages
          .flatMap((page) => page.elements)
          .find(
            (entry) =>
              Array.isArray(entry.props.columns) &&
              entry.props.columns.length >= 7,
          )
        if (!node) {
          throw new Error('Missing cost sheet table')
        }
        if (fixed) {
          store.element.updateProps(node.id, {
            columns: Array.from({ length: 7 }, (_, index) => {
              return {
                title: `第${index + 1}列`,
                width: node.width / 7,
                widthMode: 'fixed',
              }
            }),
          })
        }
        store.selection.set([node.id])
        store.ui.openDialog('element')
      },
      { document: costSheet, fixed },
    )
    const workspace = target.locator('.settings-workspace')
    await workspace.getByRole('button', { name: '结构与列' }).click()
    const table = workspace.locator('.table-structure__table')
    const viewport = workspace.locator('.table-structure__viewport')
    const columnCount = await table.locator('col').count()
    for (let added = 1; added <= 3; added++) {
      await workspace
        .getByRole('button', { exact: true, name: '添加列' })
        .click()
      await expect(table.locator('col')).toHaveCount(columnCount + added)
      await expect
        .poll(async () => {
          const viewportWidth = await viewport.evaluate(
            (element) => element.clientWidth,
          )
          const tableWidth = await table.evaluate(
            (element) => element.getBoundingClientRect().width,
          )
          return (
            tableWidth -
            Math.max(viewportWidth, 120 * (columnCount + added), 280)
          )
        })
        .toBeLessThanOrEqual(2)
    }
    const widthInput = workspace.locator(
      '.field-table__entry:visible .field-table__width .t-input-number input',
    )
    await widthInput.fill('0.2')
    await widthInput.press('Tab')
    const stableWidth = await table.evaluate(
      (element) => element.getBoundingClientRect().width,
    )

    for (const delta of [-2000, 2000, -2000]) {
      const handle = table.locator('.table-structure__resize').nth(5)
      await handle.scrollIntoViewIfNeeded()
      const bounds = await handle.boundingBox()
      if (!bounds) {
        throw new Error('Missing cost sheet column handle')
      }
      await page.mouse.move(
        bounds.x + bounds.width / 2,
        bounds.y + bounds.height / 2,
      )
      await page.mouse.down()
      await page.mouse.move(bounds.x + delta, bounds.y + bounds.height / 2, {
        steps: 10,
      })
      await expect(
        target.getByText('无法继续缩小，请在列设置中手动调整列宽。'),
      ).toBeVisible()
      expect(
        await table.evaluate(
          (element) => element.getBoundingClientRect().width,
        ),
      ).toBeCloseTo(stableWidth, 0)
      const widths = await table
        .locator('thead tr')
        .first()
        .locator('th')
        .evaluateAll((cells) =>
          cells.map((cell) => cell.getBoundingClientRect().width),
        )
      expect(widths.every((width) => width >= 79 && width <= stableWidth)).toBe(
        true,
      )
      await page.mouse.up()
    }
    await workspace.getByRole('button', { exact: true, name: '添加列' }).click()
    expect(
      await table.evaluate((element) => element.getBoundingClientRect().width),
    ).toBeLessThanOrEqual(stableWidth + 121)
    await page.screenshot({
      path: `test-results/cost-sheet-column-widths-${fixed}.png`,
    })
    expect(events.some((event) => event.startsWith('drag:start'))).toBe(true)
    expect(events.some((event) => event.startsWith('drag:end'))).toBe(true)
    expect(errors).toEqual([])
  })
}

test('limits column dragging and keeps variable text clear of its actions', async ({
  page,
}) => {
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
      columns: Array.from({ length: 7 }, (_, index) => {
        return {
          title: `第${index + 1}列`,
          width: 1,
        }
      }),
    })
    store.selection.set([node.id])
    store.ui.openDialog('element')
  })
  const workspace = target.locator('.settings-workspace')
  await workspace.getByRole('button', { name: '结构与列' }).click()
  const table = workspace.locator('.table-structure__table')
  const resize = table.locator('.table-structure__resize').nth(5)
  await resize.scrollIntoViewIfNeeded()
  const initialWidth = await table.evaluate(
    (element) => element.getBoundingClientRect().width,
  )
  const bounds = await resize.boundingBox()
  if (!bounds) {
    throw new Error('Missing resize handle')
  }
  await page.mouse.move(
    bounds.x + bounds.width / 2,
    bounds.y + bounds.height / 2,
  )
  await page.mouse.down()
  await page.mouse.move(bounds.x - initialWidth, bounds.y + bounds.height / 2, {
    steps: 10,
  })
  await expect(
    target.getByText('无法继续缩小，请在列设置中手动调整列宽。'),
  ).toBeVisible()
  expect(
    await table.evaluate((element) => element.getBoundingClientRect().width),
  ).toBeLessThanOrEqual(initialWidth + 2)
  await page.mouse.up()

  const field = table.locator('.variable-text').first()
  const editor = field.locator('.variable-text__editor')
  await editor.fill('一段很长的表头文字，用于检查输入区域是否被按钮遮挡')
  const editorBox = await editor.boundingBox()
  const actionsBox = await field
    .locator('.variable-text__actions')
    .boundingBox()
  if (!editorBox || !actionsBox) {
    throw new Error('Missing variable text geometry')
  }
  expect(editorBox.x + editorBox.width).toBeLessThanOrEqual(actionsBox.x + 1)
})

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
      fontSize: 24,
      text: 'Second',
    })
    store.selection.set([first.id, second.id])
    ctx.commands.invoke('element.openSettings')
  })
  const dialog = target.locator('.base-dialog-host[data-dialog-active="true"]')
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('[data-inspector-key="text"]')).toHaveCount(0)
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
        text: node.props.text,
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
