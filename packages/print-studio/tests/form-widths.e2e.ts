import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/standalone.html')
  await page.waitForFunction(() => Boolean(window.__designer))
  await page.evaluate(() => {
    window.__designer.store().document.create()
  })
})

test('sizes schema controls and keeps the data source search full width', async ({
  page,
}) => {
  await page.evaluate(() => {
    window.__designer.store().ui.openDialog('page')
  })
  const pageDialog = page.getByRole('dialog', { name: '添加页面' })
  const pageForm = pageDialog.locator('[data-component="designer-form"]')
  const name = pageForm.locator('[data-sform-field="name"] .t-input__wrap')
  const preset = pageForm.locator('[data-sform-field="preset"] .t-select__wrap')
  const width = pageForm.locator('[data-sform-field="width"] .t-input-number')
  await expect(name).toHaveCSS('max-width', '280px')
  await expect(preset).toHaveCSS('max-width', '192px')
  await expect(width).toHaveCSS('max-width', '96px')
  await pageForm.evaluate((element: HTMLElement) => {
    element.style.width = '220px'
  })
  await expect(name).toHaveCSS('max-width', 'none')
  await expect(preset).toHaveCSS('max-width', 'none')
  await expect(width).toHaveCSS('max-width', 'none')
  await pageForm.evaluate((element: HTMLElement) => {
    element.style.width = ''
  })
  await name.evaluate((element: HTMLElement) => {
    element.dataset.controlWidth = 'full'
  })
  await expect(name).toHaveCSS('max-width', 'none')
  await pageDialog.locator('[data-dialog-close]').click()

  await page.evaluate(async () => {
    await window.__designer.commands.execute('data.manage')
  })
  const dataSource = page.getByRole('dialog', { name: '数据源管理' })
  const search = dataSource.getByRole('textbox', {
    name: '搜索名称、键名或说明',
  })
  const searchWrap = search.locator(
    'xpath=ancestor::*[contains(concat(" ", normalize-space(@class), " "), " t-input__wrap ")][1]',
  )
  const widths = await searchWrap.evaluate((element) => {
    return {
      container: element.parentElement?.getBoundingClientRect().width ?? 0,
      control: element.getBoundingClientRect().width,
    }
  })
  expect(widths.container).toBeGreaterThan(0)
  expect(widths.control).toBeCloseTo(widths.container, 0)
  await search.fill('订单')
  await expect(search).toHaveValue('订单')
})

test('uses width tiers for table styles, borders and summary controls', async ({
  page,
}) => {
  await page.evaluate(() => {
    const store = window.__designer.store()
    const table = store.element.add('table')
    if (!table) {
      throw new Error('Missing table')
    }
    store.element.updateProps(table.id, {
      summary: { columns: { '0': { type: 'sum' } }, enabled: true },
    })
    store.selection.set([table.id])
    store.ui.openDialog('element')
  })
  const workspace = page.locator('[data-component="settings-workspace"]')
  await workspace.getByRole('button', { name: '表格结构' }).click()
  await workspace
    .locator('[data-component="table-structure__column-button"]')
    .first()
    .click()
  const style = workspace.getByRole('group', { exact: true, name: '表体样式' })
  await style.getByText('独立设置', { exact: true }).click()
  const grid = style.locator('[data-test-part="table-style-editor__grid"]')
  await expect(grid.locator('[data-control-width="long"]')).toHaveCSS(
    'max-width',
    '192px',
  )
  const numbers = grid.locator('[data-control-width="short"]')
  await expect(numbers).toHaveCount(2)
  for (const number of await numbers.all()) {
    await expect(number).toHaveCSS('max-width', '96px')
  }
  const narrowNumber = numbers.first()
  const narrowField = narrowNumber.locator(
    'xpath=ancestor::*[@data-component="designer-field"][1]',
  )
  await narrowField.evaluate((element: HTMLElement) => {
    element.style.width = '220px'
  })
  await expect(narrowNumber).toHaveCSS('max-width', 'none')
  await narrowField.evaluate((element: HTMLElement) => {
    element.style.width = ''
  })
  await style.getByText('边框', { exact: true }).click()
  const borders = style.locator('[data-component="field-borders"]')
  await expect(
    borders.locator('[data-control-width="short"]').first(),
  ).toHaveCSS('max-width', '96px')
  await expect(
    borders.locator('[data-control-width="medium"]').first(),
  ).toHaveCSS('max-width', '144px')

  await workspace.getByRole('button', { exact: true, name: '汇总行' }).click()
  await workspace.getByRole('button', { name: '汇总列配置' }).click()
  const column = workspace
    .locator('[data-test-part="field-table__summary-column"]')
    .first()
  await expect(column.locator('[data-control-width="long"]').first()).toHaveCSS(
    'max-width',
    '192px',
  )
  await expect(column.locator('[data-control-width="medium"]')).toHaveCSS(
    'max-width',
    '144px',
  )
})
