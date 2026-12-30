import type { Locator } from '@playwright/test'

import { expect, test } from '@playwright/test'

async function expectInlineNumberSuffix(control: Locator, unit: string) {
  const suffix = control.locator(
    '.t-input-number .t-input__suffix:not(.t-input__suffix-icon)',
  )
  await expect(suffix).toHaveText(unit)
  await expect
    .poll(() => {
      return suffix.evaluate((element) => {
        const range = element.ownerDocument.createRange()
        range.selectNodeContents(element)
        const text = range.getBoundingClientRect()
        const field = element.parentElement?.getBoundingClientRect()
        const input = element.previousElementSibling?.getBoundingClientRect()
        return Boolean(
          field &&
          input &&
          range.getClientRects().length === 1 &&
          input.width >= 20 &&
          input.right <= text.left &&
          text.right < field.right &&
          text.top >= field.top &&
          text.bottom <= field.bottom,
        )
      })
    })
    .toBe(true)
}

test('edits a lightweight grid and preserves merged content through undo', async ({
  page,
}) => {
  const errors: string[] = []
  const events: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => events.push(message.text()))
  await page.goto('/tests/standalone.html')
  await page.waitForFunction(() => Boolean(window.__designer))
  const id = await page.evaluate(() => {
    const ctx = window.__designer
    ctx.events.on('*', console.log)
    const store = ctx.store()
    const node = store.element.add('table')
    if (!node) {
      throw new Error('Missing table')
    }
    store.element.updateProps(node.id, {
      columns: Array.from({ length: 6 }, (_, index) => {
        return { title: `Column ${index}`, width: 1 }
      }),
      rows: Array.from({ length: 50 }, (_, row) => {
        return Array.from({ length: 6 }, (_, col) => `${row}:${col}`)
      }),
    })
    store.selection.set([node.id])
    store.ui.openDialog('element')
    return node.id
  })
  await page.getByRole('button', { exact: true, name: '结构与尺寸' }).click()
  const grid = page.getByRole('grid', { name: '表格网格' })
  const body = grid.locator('[data-test-part="table-grid-body"]')
  const layout = page.locator('[data-component="table-structure__workspace"]')
  const gridEditor = layout.locator('[data-part="table-structure__editor"]')
  const quickSettings = layout.locator('[data-part="table-column-quick"]')
  const cell = (name: string) =>
    grid.getByRole('gridcell', { exact: true, name })
  const wideGrid = await gridEditor.boundingBox()
  const wideSettings = await quickSettings.boundingBox()
  if (!wideGrid || !wideSettings) {
    throw new Error('Missing wide table layout')
  }
  expect(wideSettings.y).toBeGreaterThan(wideGrid.y + wideGrid.height)
  expect(wideSettings.width).toBeCloseTo(wideGrid.width, 0)
  await page.setViewportSize({ height: 1000, width: 1050 })
  const narrowGrid = await gridEditor.boundingBox()
  const narrowSettings = await quickSettings.boundingBox()
  if (!narrowGrid || !narrowSettings) {
    throw new Error('Missing narrow table layout')
  }
  expect(narrowSettings.y - (narrowGrid.y + narrowGrid.height)).toBeGreaterThan(
    0,
  )
  await page.setViewportSize({ height: 1000, width: 1440 })
  await expect(body.getByRole('gridcell')).toHaveCount(300)
  await expect(body.getByRole('textbox')).toHaveCount(0)
  await expect(layout.getByText('6 列 × 50 数据行')).toHaveCount(0)
  await cell('A1').click()
  await cell('B2').click({ modifiers: ['Shift'] })
  await expect(grid.locator('[aria-selected="true"]')).toHaveCount(4)
  await expect(
    layout.getByRole('group', { name: '单元格样式 · A1–B2' }),
  ).toBeVisible()
  await page.getByRole('button', { exact: true, name: '合并选区' }).click()
  await expect(
    layout.getByRole('group', { name: '单元格样式 · A1' }),
  ).toBeVisible()
  await expect(body.getByRole('gridcell')).toHaveCount(297)
  await expect(cell('A1')).toHaveAttribute('rowspan', '2')
  await cell('C2').click()
  await cell('A1').click({ modifiers: ['Shift'] })
  await expect(grid.locator('[aria-selected="true"]')).toHaveCount(3)
  await page.getByRole('button', { exact: true, name: '拆分单元格' }).click()
  await expect(cell('B2')).toHaveText('1:1')

  await cell('C3').dblclick()
  const inline = grid.getByRole('textbox', { name: '单元格内容' })
  await expect(inline).toBeFocused()
  await expect(
    page.locator(
      '[data-test-part="table-grid-body"] [data-component="variable-text"]',
    ),
  ).toHaveCount(1)
  await inline.fill('新的内容')
  await page.keyboard.press('Escape')
  await expect(cell('C3')).toHaveText('新的内容')
  await expect
    .poll(async () => {
      return page.evaluate(
        (nodeId) =>
          window.__designer.store().element.find(nodeId)?.node.props.rows,
        id,
      )
    })
    .toMatchObject({ 2: { 2: '新的内容' } })
  await page.getByRole('button', { exact: true, name: '撤销' }).click()
  await expect(cell('C3')).toHaveText('2:2')
  await page.getByRole('button', { exact: true, name: '重做' }).click()
  await expect(cell('C3')).toHaveText('新的内容')

  await cell('A1').click()
  await page.keyboard.press('ArrowRight')
  await expect(
    page.locator('[data-test-part="table-structure__selection"]'),
  ).toHaveText('数据行 · B1')
  await page.keyboard.type('new')
  await expect(inline).toHaveText('new')
  await page.keyboard.press('Escape')
  await expect(cell('B1')).toHaveText('new')

  await cell('B5').scrollIntoViewIfNeeded()
  const first = await cell('A4').boundingBox()
  const last = await cell('B5').boundingBox()
  if (!first || !last) {
    throw new Error('Missing grid cell bounds')
  }
  await page.mouse.move(first.x + 10, first.y + 10)
  await page.mouse.down()
  await page.mouse.move(last.x + 10, last.y + 10, { steps: 8 })
  await page.mouse.up()
  await expect(grid.locator('[aria-selected="true"]')).toHaveCount(4)
  await expect(
    page.locator('[data-test-part="table-structure__selection"]'),
  ).toContainText('数据行 · A4–B5')
  await page.getByRole('button', { exact: true, name: '合并选区' }).click()
  await expect(cell('A4')).toHaveAttribute('rowspan', '2')
  await page.getByRole('button', { exact: true, name: '拆分单元格' }).click()
  await expect(cell('B5')).toBeVisible()
  expect(events.some((event) => event.startsWith('drag:start'))).toBe(true)
  expect(
    events.some((event) => event.startsWith('action:element.updateProps')),
  ).toBe(true)
  await cell('D1').dblclick()
  await expect(
    cell('D1').getByRole('button', { name: '插入变量' }),
  ).toBeVisible()
  await inline.fill('{{ missing.path }}')
  await cell('E1').click()
  await expect(
    cell('D1').locator('[data-component="variable-text__chip"]'),
  ).toBeVisible()
  await page.getByRole('button', { exact: true, name: '添加数据行' }).click()
  await expect(body.locator('tr')).toHaveCount(51)
  await expect(
    page.locator('[data-test-part="table-structure__selection"]'),
  ).toHaveText('数据行 · A51')
  await page
    .getByRole('button', { exact: true, name: '第 51 数据行操作' })
    .click()
  await page.getByText('删除数据行', { exact: true }).click()
  await expect(body.locator('tr')).toHaveCount(50)
  await cell('A1').click()
  await page.keyboard.press('Shift+ArrowUp')
  await expect(
    page.locator('[data-test-part="table-structure__selection"]'),
  ).toContainText('选区跨越表头和数据行')
  await expect(
    grid.locator('[data-header-row][aria-selected="true"]'),
  ).toHaveCount(1)
  await expect(
    page.getByRole('button', { exact: true, name: '合并选区' }),
  ).toBeDisabled()
  await expect(
    page.getByRole('button', { exact: true, name: '拆分单元格' }),
  ).toBeDisabled()

  await cell('A1').dblclick()
  await inline.fill('隐藏表头时保留正文编辑')
  await page
    .getByRole('dialog', { exact: true, name: '表格' })
    .locator('[data-card="columns"] [data-inspector-key="headerVisible"]')
    .getByRole('switch', { checked: true })
    .click()
  await expect(grid.locator('[data-header-row]')).toHaveCount(0)
  await expect(cell('A1')).toHaveText('隐藏表头时保留正文编辑')
  expect(errors).toEqual([])
})

test('fills header and data cells with borderless editors and centers the text', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  await page.waitForFunction(() => Boolean(window.__designer))
  await page.evaluate(() => {
    const store = window.__designer.store()
    const node = store.element.add('table')
    if (!node) {
      throw new Error('Missing table')
    }
    store.element.updateProps(node.id, {
      cellOverrides: {
        '0:0': { background: '#f0f5ff', vAlign: 'top' },
        '0:1': { fontSize: 24, vAlign: 'bottom' },
      },
      columns: [
        { title: 'Name', width: 1 },
        { title: 'Value', width: 1 },
      ],
      fontSize: 10,
      headerMerges: [{ col: 0, colspan: 1, row: 0, rowspan: 2 }],
      headerRows: [
        ['Name', 'Details'],
        ['', 'Value'],
      ],
      merges: [{ col: 0, colspan: 1, row: 0, rowspan: 2 }],
      rows: [
        ['', ''],
        ['', 'Next row'],
      ],
    })
    store.selection.set([node.id])
    store.ui.openDialog('element')
  })
  await page.getByRole('button', { exact: true, name: '结构与尺寸' }).click()
  const grid = page.getByRole('grid', { name: '表格网格' })
  const edge = { position: { x: 4, y: 4 } }
  for (const cell of [
    grid.locator('[data-header-row="0"][data-header-col="0"]'),
    grid.locator('[data-header-row="0"][data-header-col="1"]'),
    grid.getByRole('gridcell', { exact: true, name: 'A1' }),
    grid.getByRole('gridcell', { exact: true, name: 'B1' }),
  ]) {
    const field = cell.locator('[data-component="variable-text"]')
    const editor = cell.getByRole('textbox')
    const headerRow = await cell.getAttribute('data-header-row')
    if (headerRow !== null) {
      await cell.hover(edge)
      await expect(field).toHaveCSS('border-width', '0px')
      await cell.click(edge)
    } else {
      await cell.dblclick(edge)
      await expect(editor).toHaveAttribute('data-empty', 'true')
      await editor.fill('Value')
    }
    await expect(editor).toBeFocused()
    await expect(cell).toHaveAttribute('aria-selected', 'true')
    await expect(cell).not.toHaveCSS('box-shadow', 'none')
    await expect(field).toHaveCSS('border-width', '0px')
    await expect(field).toHaveCSS('box-shadow', 'none')
    const offsets = await editor.evaluate((textbox) => {
      const cell = textbox.closest('[role="gridcell"]')
      if (!cell) {
        throw new Error('Missing grid cell')
      }
      const cellBox = cell.getBoundingClientRect()
      const editorBox = textbox.getBoundingClientRect()
      const range = document.createRange()
      range.selectNodeContents(textbox)
      const text = range.getBoundingClientRect()
      return {
        height: cellBox.height - editorBox.height,
        line: text.top + text.height / 2 - (cellBox.top + cellBox.height / 2),
        width: cellBox.width - editorBox.width,
      }
    })
    expect(Math.abs(offsets.width)).toBeLessThanOrEqual(2)
    expect(Math.abs(offsets.height)).toBeLessThanOrEqual(2)
    expect(Math.abs(offsets.line)).toBeLessThanOrEqual(1)
  }
})

test('applies and clears an independent static cell style in the live preview', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  await page.waitForFunction(() => Boolean(window.__designer))
  const id = await page.evaluate(() => {
    const store = window.__designer.store()
    const node = store.element.add('table')
    if (!node) {
      throw new Error('Missing table')
    }
    store.element.updateProps(node.id, {
      columns: [
        { bodyStyle: { bold: true }, title: 'Name', width: 1 },
        { title: 'Value', width: 1 },
      ],
      fontSize: 12,
      rows: [
        ['First', 'Second'],
        ['Third', 'Fourth'],
      ],
    })
    store.selection.set([node.id])
    store.ui.openDialog('element')
    return node.id
  })
  const readOverrides = () => {
    return page.evaluate((id) => {
      return window.__designer.store().element.get(id)?.props.cellOverrides
    }, id)
  }
  await page.getByRole('button', { exact: true, name: '结构与尺寸' }).click()
  const grid = page.getByRole('grid', { name: '表格网格' })
  const cell = grid.getByRole('gridcell', { exact: true, name: 'A2' })
  const style = page.getByRole('group', { name: '单元格样式 · A2' })
  const preview = page.locator('[data-test-part="settings-workspace__paper"]')
  const styledCell = preview.locator('tbody td').filter({ hasText: 'Third' })
  const otherCell = preview.locator('tbody td').filter({ hasText: 'First' })
  const inheritedOverrides = await readOverrides()
  await cell.click()
  await style.getByText('独立设置', { exact: true }).click()
  const fontSizeField = style
    .locator('[data-component="designer-field"]')
    .filter({ hasText: '字号' })
  const paddingField = style
    .locator('[data-component="designer-field"]')
    .filter({ hasText: '单元格内边距' })
  const fontSize = fontSizeField.getByRole('textbox', { name: '字号' })
  for (const viewportWidth of [1440, 920]) {
    await page.setViewportSize({ height: 1000, width: viewportWidth })
    await expectInlineNumberSuffix(fontSizeField, 'pt')
    await expectInlineNumberSuffix(paddingField, 'mm')
  }
  await page.setViewportSize({ height: 1000, width: 1440 })
  await expect(fontSize).toHaveValue('12')
  expect(await readOverrides()).toEqual(inheritedOverrides)
  await fontSizeField.locator('[data-part="number-presets"]').click()
  await page
    .locator('.t-select-option:visible')
    .getByText('18 pt', { exact: true })
    .click()
  await expect.poll(readOverrides).toEqual({ '1:0': { fontSize: 18 } })
  await expect(styledCell).toHaveCSS('font-size', '24px')
  await expect(styledCell).toHaveCSS('font-weight', '700')
  await expect(otherCell).toHaveCSS('font-size', '16px')
  await page.getByRole('button', { exact: true, name: '撤销' }).click()
  await expect.poll(readOverrides).toEqual(inheritedOverrides)
  await expect(styledCell).toHaveCSS('font-size', '16px')
  await page.getByRole('button', { exact: true, name: '重做' }).click()
  await expect(styledCell).toHaveCSS('font-size', '24px')
  await cell.click()
  await style.getByText('跟随列样式', { exact: true }).click()
  await expect.poll(readOverrides).toEqual({})
  await expect(styledCell).toHaveCSS('font-size', '16px')
})

test('batches style patches on visible data cells and keeps grid rows stable', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  await page.waitForFunction(() => Boolean(window.__designer))
  const id = await page.evaluate(() => {
    const store = window.__designer.store()
    const node = store.element.add('table')
    if (!node) {
      throw new Error('Missing table')
    }
    store.element.updateProps(node.id, {
      cellOverrides: { '0:0': { fontSize: 14 }, '1:0': { bold: false } },
      columns: [
        { bodyStyle: { bold: true }, title: 'Name', width: 1 },
        { title: 'Value', width: 1 },
      ],
      merges: [{ col: 0, colspan: 1, row: 0, rowspan: 2 }],
      rows: [
        ['{{ missing.path }}', 'Value'],
        ['Covered', ''],
        ['A long value '.repeat(12), 'Last'],
      ],
    })
    store.selection.set([node.id])
    store.ui.openDialog('element')
    return node.id
  })
  const readOverrides = () => {
    return page.evaluate((id) => {
      return window.__designer.store().element.get(id)?.props.cellOverrides
    }, id)
  }
  await page.getByRole('button', { exact: true, name: '结构与尺寸' }).click()
  const grid = page.getByRole('grid', { name: '表格网格' })
  const cell = (name: string) =>
    grid.getByRole('gridcell', { exact: true, name })
  const rowHeight = (index: number) => {
    return grid
      .locator('[data-test-part="table-grid-body"] > tr')
      .nth(index)
      .evaluate((element) => element.getBoundingClientRect().height)
  }
  await expect(
    cell('A1').locator('[data-component="variable-text__chip"]'),
  ).toHaveCSS('font-weight', '400')
  await expect(cell('B1')).toHaveCSS('font-weight', '400')
  const initialOverrides = await readOverrides()
  await cell('A1').click()
  await cell('B2').click({ modifiers: ['Shift'] })
  const style = page.getByRole('group', { name: '单元格样式 · A1–B2' })
  const bold = style
    .locator('[data-component="designer-field"]')
    .filter({ hasText: '加粗' })
  await expect(bold.getByRole('checkbox')).toHaveJSProperty(
    'indeterminate',
    true,
  )
  await bold.locator('label[aria-checked="mixed"]').click()
  await expect.poll(readOverrides).toEqual({
    '0:0': { bold: true, fontSize: 14 },
    '0:1': { bold: true },
    '1:0': { bold: false },
    '1:1': { bold: true },
  })
  const previewValue = page
    .locator('[data-test-part="settings-workspace__paper"] tbody td')
    .filter({ hasText: 'Value' })
    .first()
  await expect(cell('B1')).toHaveCSS('font-weight', '400')
  await expect(previewValue).toHaveCSS('font-weight', '700')
  await page.getByRole('button', { exact: true, name: '撤销' }).click()
  await expect.poll(readOverrides).toEqual(initialOverrides)
  await expect(previewValue).toHaveCSS('font-weight', '400')
  await cell('A1').click()
  await cell('B2').click({ modifiers: ['Shift'] })
  await style.getByText('跟随列样式', { exact: true }).click()
  await expect.poll(readOverrides).toEqual({ '1:0': { bold: false } })

  const emptyHeight = await rowHeight(1)
  const wrappedHeight = await rowHeight(2)
  await cell('B2').dblclick()
  const inline = grid.getByRole('textbox', { name: '单元格内容' })
  await expect(inline).toBeFocused()
  const editorBox = await inline.boundingBox()
  expect(editorBox?.height).toBeCloseTo(emptyHeight - 1, 1)
  expect(await rowHeight(1)).toBeCloseTo(emptyHeight, 1)
  await page.keyboard.press('Escape')
  await cell('A3').dblclick()
  await expect(inline).toBeFocused()
  expect(await rowHeight(2)).toBeCloseTo(wrappedHeight, 1)
  await page.keyboard.press('Escape')

  const resize = grid
    .locator('[data-test-part="table-structure__resize"]')
    .first()
  const handle = await resize.boundingBox()
  if (!handle) {
    throw new Error('Missing resize handle')
  }
  const x = handle.x + handle.width / 2
  const y = handle.y + handle.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 180, y, { steps: 6 })
  await page.mouse.up()
  expect(await rowHeight(2)).toBeLessThan(wrappedHeight)
  expect(await rowHeight(1)).toBeCloseTo(emptyHeight, 1)
})

test('keeps grid cells independent of print styles, dark theme and selection', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/tests/standalone.html')
  await page.waitForFunction(() => Boolean(window.__designer))
  await page.evaluate(() => {
    const ctx = window.__designer
    const store = ctx.store()
    const node = store.element.add('table')
    if (!node) {
      throw new Error('Missing table')
    }
    store.element.updateProps(node.id, {
      cellOverrides: {
        '0:0': { background: 'transparent' },
        '0:1': {
          background: '#f5cd67',
          color: '#ff0000',
          fontSize: 28,
          paddingMm: 9,
        },
      },
      headerBackground: '#cceeff',
      rows: [['Default', 'Custom', 'Unset']],
    })
    store.selection.set([node.id])
    store.ui.openDialog('element')
  })
  await page.getByRole('button', { exact: true, name: '结构与尺寸' }).click()
  const grid = page.getByRole('grid', { name: '表格网格' })
  const cell = (name: string) =>
    grid.getByRole('gridcell', { exact: true, name })
  await expect(cell('A1')).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await expect(cell('C1')).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  const custom = cell('B1')
  await custom.click()
  await expect(custom).toHaveAttribute('aria-selected', 'true')
  await expect(custom).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  for (const property of ['color', 'font-size', 'padding']) {
    const value = await cell('A1').evaluate(
      (element, key) => getComputedStyle(element).getPropertyValue(key),
      property,
    )
    await expect(custom).toHaveCSS(property, value)
  }
  await expect(custom).not.toHaveCSS('box-shadow', 'none')
  await expect(grid.locator('[data-header-row="0"]').first()).toHaveCSS(
    'background-color',
    'rgb(255, 255, 255)',
  )
  const column = grid
    .locator('[data-component="table-structure__column"]')
    .first()
  const columnBackground = await column.evaluate(
    (element) => getComputedStyle(element).backgroundColor,
  )
  expect(columnBackground).not.toBe('rgb(255, 255, 255)')
  expect(columnBackground).not.toBe('rgba(0, 0, 0, 0)')
  const gutters = grid.locator('[data-component="table-structure__gutter"]')
  await expect(gutters).toHaveCount(3)
  await expect(gutters.first()).toHaveText('#')
  for (const gutter of await gutters.all()) {
    await expect(gutter).toHaveCSS('background-color', columnBackground)
  }
})

test('keeps width controls within their field and the preview stable across tabs', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  await page.waitForFunction(() => Boolean(window.__designer))
  await page.evaluate(() => {
    const store = window.__designer.store()
    const node = store.element.add('table')
    if (!node) {
      throw new Error('Missing table')
    }
    store.selection.set([node.id])
    store.ui.openDialog('element')
  })
  const width = page.locator('[data-test-part="field-table__width"]')
  const mode = width.locator('[data-component="field-table__width-mode"]')
  const preview = page.locator('[data-component="settings-workspace__preview"]')
  const previewBounds = () => {
    return preview.evaluate((element) => {
      const { width, x } = element.getBoundingClientRect()
      return { width, x }
    })
  }
  for (const viewportWidth of [1440, 920]) {
    await page.setViewportSize({ height: 1000, width: viewportWidth })
    await page.getByRole('button', { exact: true, name: '基础与布局' }).click()
    const initial = await previewBounds()
    await page.getByRole('button', { exact: true, name: '结构与尺寸' }).click()
    await expect.poll(previewBounds).toEqual(initial)
    await page.locator('[data-part="open-column"]').click()
    for (const option of ['权重', '百分比', '固定宽度']) {
      await mode.click()
      await page
        .locator('.t-select-option:visible')
        .getByText(option, { exact: true })
        .click()
      await expect(mode.locator('input')).toHaveValue(option)
      if (option !== '权重') {
        await expectInlineNumberSuffix(width, option === '百分比' ? '%' : 'mm')
      }
      if (viewportWidth === 1440) {
        await expect
          .poll(() => {
            return width.locator('.t-input').evaluateAll((controls) => {
              const [select, number] = controls
              if (controls.length !== 2 || !select || !number) {
                return null
              }
              const selectBounds = select.getBoundingClientRect()
              const numberBounds = number.getBoundingClientRect()
              return {
                bottom: selectBounds.bottom - numberBounds.bottom,
                top: selectBounds.top - numberBounds.top,
              }
            })
          })
          .toEqual({ bottom: 0, top: 0 })
      }
      await expect
        .poll(() => {
          return width.evaluate((element) => {
            const field = element.getBoundingClientRect()
            return (
              Array.from(element.children).every((control) => {
                const bounds = control.getBoundingClientRect()
                return (
                  bounds.left >= field.left && bounds.right <= field.right + 0.5
                )
              }) && element.scrollWidth <= element.clientWidth + 1
            )
          })
        })
        .toBe(true)
      await expect.poll(previewBounds).toEqual(initial)
    }
  }
})

test('zooms the preview and shows column insertion positions while dragging', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  await page.waitForFunction(() => Boolean(window.__designer))
  await page.evaluate(() => {
    const ctx = window.__designer
    ctx.events.on('*', console.log)
    const store = ctx.store()
    const node = store.element.add('table')
    if (!node) {
      throw new Error('Missing table')
    }
    store.element.updateProps(node.id, {
      columns: ['First', 'Second', 'Third'].map((title) => {
        return { title, width: 1 }
      }),
    })
    store.selection.set([node.id])
    store.ui.openDialog('element')
  })
  await page.getByRole('button', { exact: true, name: '结构与尺寸' }).click()
  const preview = page.locator('[data-component="settings-workspace__preview"]')
  const canvas = preview.locator(
    '[data-component="settings-workspace__canvas"]',
  )
  const paper = preview.locator('[data-test-part="settings-workspace__paper"]')
  const fittedZoom = await paper.evaluate((element) =>
    Number(element.style.zoom),
  )
  await canvas.hover()
  await page.keyboard.down('Control')
  await page.mouse.wheel(0, -120)
  await page.keyboard.up('Control')
  await expect
    .poll(() => paper.evaluate((element) => Number(element.style.zoom)))
    .toBeGreaterThan(fittedZoom)
  const zoom = await paper.evaluate((element) => Number(element.style.zoom))
  await expect(preview.locator('.t-select input')).toHaveValue(
    `${Math.round(zoom * 100)}%`,
  )
  await page.mouse.wheel(0, 120)
  await expect(paper).toHaveCSS('zoom', String(zoom))

  const columns = page.locator('[data-component="table-structure__column"]')
  const readColumnTitles = () =>
    page.evaluate(() => {
      const node = window.__designer.store().selection.nodes[0]
      const columns = node?.props.columns as undefined | { title: string }[]
      return columns?.map((column) => column.title)
    })
  const source = columns.nth(0).locator('button[data-table-column-button]')
  const target = columns.nth(1).locator('button[data-table-column-button]')
  const sourceBox = await source.boundingBox()
  const targetBox = await target.boundingBox()
  if (!sourceBox || !targetBox) {
    throw new Error('Missing column drag bounds')
  }
  await page.mouse.move(
    sourceBox.x + sourceBox.width / 2,
    sourceBox.y + sourceBox.height / 2,
  )
  await page.mouse.down()
  await page.mouse.move(
    targetBox.x + targetBox.width / 2,
    targetBox.y + targetBox.height / 2,
    { steps: 10 },
  )
  await expect(columns.nth(0)).toHaveAttribute('data-dragging', 'true')
  await expect(columns.nth(1)).toHaveAttribute('data-drop', 'after')
  await page.mouse.up()
  await expect(
    page.locator('[data-component="table-structure__column"][data-drop]'),
  ).toHaveCount(0)
  await expect.poll(readColumnTitles).toEqual(['Second', 'First', 'Third'])
  const movedSource = await columns
    .nth(1)
    .locator('button[data-table-column-button]')
    .boundingBox()
  const movedTarget = await columns
    .nth(0)
    .locator('button[data-table-column-button]')
    .boundingBox()
  if (!movedSource || !movedTarget) {
    throw new Error('Missing reordered column bounds')
  }
  await page.mouse.move(
    movedSource.x + movedSource.width / 2,
    movedSource.y + movedSource.height / 2,
  )
  await page.mouse.down()
  await page.mouse.move(
    movedTarget.x + movedTarget.width / 2,
    movedTarget.y + movedTarget.height / 2,
    { steps: 10 },
  )
  await expect(columns.nth(0)).toHaveAttribute('data-drop', 'before')
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(
    page.locator('[data-component="table-structure__column"][data-drop]'),
  ).toHaveCount(0)
  await expect.poll(readColumnTitles).toEqual(['Second', 'First', 'Third'])
})

test('applies commands from their row and column menus', async ({ page }) => {
  await page.goto('/tests/standalone.html')
  await page.waitForFunction(() => Boolean(window.__designer))
  await page.evaluate(() => {
    const store = window.__designer.store()
    const node = store.element.add('table')
    if (!node) {
      throw new Error('Missing table')
    }
    store.element.updateProps(node.id, {
      cellOverrides: { '0:0': { bold: true } },
      headerRows: [['名称', '规格', '数量']],
      rows: [
        ['笔记本', 'A5', '2'],
        ['纸张', 'A4', '1'],
      ],
    })
    store.selection.set([node.id])
    store.ui.openDialog('element')
  })
  await page.getByRole('button', { exact: true, name: '结构与尺寸' }).click()
  const grid = page.getByRole('grid', { name: '表格网格' })
  const addHeader = page.getByText('在下方插入行', { exact: true })
  const columnActions = grid.getByRole('button', { name: '第 2 列操作' })
  await columnActions.hover()
  const radius = await columnActions.evaluate(
    (button) => getComputedStyle(button).borderRadius,
  )
  for (const name of ['表头第 1 行操作', '第 1 数据行操作']) {
    const rowActions = grid.getByRole('button', { exact: true, name })
    await rowActions.hover()
    await expect(rowActions).toHaveCSS('border-radius', radius)
  }
  await grid.getByRole('button', { name: '表头第 1 行操作' }).click()
  await addHeader.click()
  await expect(addHeader).toBeHidden()
  await expect(
    grid.getByRole('button', { name: '表头第 2 行操作' }),
  ).toBeVisible()
  await grid.getByRole('button', { name: '表头第 1 行操作' }).click()
  await page.getByText('删除表头行', { exact: true }).click()
  await expect(
    grid.getByRole('button', { name: '表头第 2 行操作' }),
  ).toHaveCount(0)
  await expect(
    grid.getByRole('textbox', { name: '表头第 1 行，第 1 列' }),
  ).toHaveText('')
  await grid.getByRole('button', { name: '第 2 列操作' }).click()
  await page.getByText('向左移动列', { exact: true }).click()
  await expect(
    grid.getByRole('gridcell', { exact: true, name: 'A1' }),
  ).toHaveText('A5')
  await expect(
    grid.getByRole('gridcell', { exact: true, name: 'B1' }),
  ).toHaveText('笔记本')

  const cell = (name: string) =>
    grid.getByRole('gridcell', { exact: true, name })
  await grid.getByRole('button', { name: '第 2 数据行操作' }).click()
  const insertAbove = page.getByText('在上方插入行', { exact: true })
  await insertAbove.click()
  await expect(insertAbove).toBeHidden()
  await expect(cell('B2')).toHaveText('')
  await expect(cell('B3')).toHaveText('纸张')
  await grid.getByRole('button', { name: '第 3 数据行操作' }).click()
  await page.getByText('向上移动行', { exact: true }).click()
  await expect(cell('B2')).toHaveText('纸张')

  const handles = grid.locator('[data-test-part="table-structure__row-handle"]')
  const target = grid
    .locator('[data-component="table-structure__body-row"]')
    .nth(2)
  await handles.first().dragTo(target)
  await expect(cell('B3')).toHaveText('笔记本')
  const previewRows = page.locator(
    '[data-test-part="settings-workspace__paper"] tbody tr',
  )
  await expect(cell('B3')).toHaveCSS('font-weight', '400')
  await expect(previewRows.nth(2).getByText('笔记本')).toHaveCSS(
    'font-weight',
    '700',
  )
  await page.getByRole('button', { exact: true, name: '撤销' }).click()
  await expect(cell('B1')).toHaveText('笔记本')
  await expect(previewRows.first().getByText('笔记本')).toHaveCSS(
    'font-weight',
    '700',
  )
})
