import { expect, test } from '@playwright/test'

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
  await page.getByRole('button', { exact: true, name: '数据源' }).click()
  const grid = page.getByRole('grid', { name: '数据行网格' })
  const cell = (name: string) =>
    grid.getByRole('gridcell', { exact: true, name })
  await expect(grid.getByRole('gridcell')).toHaveCount(300)
  await expect(
    page.locator(
      '[data-test-part="table-rows"] [data-component="variable-text"]',
    ),
  ).toHaveCount(1)
  await cell('A1').click()
  await cell('B2').click({ modifiers: ['Shift'] })
  await expect(grid.locator('[aria-selected="true"]')).toHaveCount(4)
  await page.getByRole('button', { exact: true, name: '合并选区' }).click()
  await expect(grid.getByRole('gridcell')).toHaveCount(297)
  await expect(cell('A1')).toHaveCSS('grid-row', '2 / span 2')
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
      '[data-test-part="table-rows"] [data-component="variable-text"]',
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
    page.locator('[data-test-part="table-rows__address"]'),
  ).toHaveText('B1')
  await page.keyboard.type('new')
  await expect(inline).toHaveText('new')
  await page.keyboard.press('Escape')
  await expect(cell('B1')).toHaveText('new')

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
  expect(events.some((event) => event.startsWith('drag:start'))).toBe(true)
  expect(
    events.some((event) => event.startsWith('action:element.updateProps')),
  ).toBe(true)
  await cell('D1').click()
  const formula = page
    .locator('[data-test-part="table-rows__formula"]')
    .getByRole('textbox')
  await formula.fill('{{ missing.path }}')
  await cell('E1').click()
  await expect(
    cell('D1').locator('[data-component="variable-text__chip"]'),
  ).toBeVisible()
  await page.getByRole('button', { exact: true, name: '+ 添加行' }).click()
  await expect(grid).toHaveAttribute('aria-rowcount', '51')
  await expect(
    page.locator('[data-test-part="table-rows__address"]'),
  ).toHaveText('A51')
  await page.getByRole('button', { exact: true, name: '删除行' }).click()
  await expect(grid).toHaveAttribute('aria-rowcount', '50')
  expect(errors).toEqual([])
})
