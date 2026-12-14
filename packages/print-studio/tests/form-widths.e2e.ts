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
  // Compare layout widths before the dialog's scale animation; exclude the padded sidebar gutter.
  const widths = await searchWrap.evaluate((element) => {
    const box = element.parentElement
    if (!box) {
      throw new Error('Missing search container')
    }
    const style = getComputedStyle(box)
    return {
      container:
        box.clientWidth -
        parseFloat(style.paddingLeft) -
        parseFloat(style.paddingRight),
      control: (element as HTMLElement).offsetWidth,
    }
  })
  expect(widths.container).toBeGreaterThan(0)
  expect(widths.control).toBeCloseTo(widths.container, 0)
  await search.fill('订单')
  await expect(search).toHaveValue('订单')
})

test('shares disclosure titles and sizes controls in table settings', async ({
  page,
}) => {
  await page.evaluate(() => {
    const store = window.__designer.store()
    const table = store.element.add('table')
    if (!table) {
      throw new Error('Missing table')
    }
    store.element.updateProps(table.id, {
      mergeRules: [{ columns: [0], fields: [], type: 'fields' }],
      summary: {
        columns: {
          '0': { type: 'sum' },
          '1': { text: '合计', type: 'text' },
        },
        enabled: true,
      },
    })
    store.selection.set([table.id])
    store.ui.openDialog('element')
  })
  const workspace = page.locator('[data-component="settings-workspace"]')
  await workspace.getByRole('button', { name: '结构与尺寸' }).click()
  await workspace
    .locator('[data-component="table-structure__column-button"]')
    .first()
    .click()
  await workspace.locator('[data-part="open-column"]').click()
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
  const bordersTitle = style.getByRole('button', { exact: true, name: '边框' })
  const bordersHeader = style.locator(
    '[data-part="section-disclosure__header"]',
  )
  const background = await bordersHeader.evaluate(
    (element) => getComputedStyle(element).backgroundColor,
  )
  const font = await bordersTitle.evaluate(
    (element) => getComputedStyle(element).fontSize,
  )
  await expect(bordersTitle).toHaveAttribute('aria-expanded', 'false')
  await bordersTitle.press('Enter')
  await expect(bordersTitle).toHaveAttribute('aria-expanded', 'true')
  const borders = style.locator('[data-component="field-borders"]')
  await expect(borders).not.toContainText('边线微调')
  await expect(
    borders.locator('[data-component="form-block__header"]'),
  ).toHaveCount(0)
  const fields = borders.locator('[data-part="settings-field-row"]')
  const firstRow = fields.nth(0).locator('.t-form__label')
  const secondRow = fields.nth(1).locator('.t-form__label')
  await expect(firstRow).toHaveText(['边框模式', '边线范围'])
  await expect(secondRow).toHaveText(['线型', '粗细', '颜色'])
  const rowPositions = await fields.evaluateAll((rows) =>
    rows.map((row) => {
      return [...row.querySelectorAll('.t-form__label')].map((label) => {
        const { x, y } = label.getBoundingClientRect()
        return { x, y }
      })
    }),
  )
  expect(rowPositions[0][0].x).toBeCloseTo(rowPositions[1][0].x, 0)
  expect(rowPositions[1][0].y).toBeGreaterThan(rowPositions[0][0].y)
  for (const row of rowPositions) {
    expect(row.every((label) => label.y === row[0].y)).toBe(true)
  }
  await expect(
    borders.locator('[data-control-width="short"]').first(),
  ).toBeVisible()
  await expect(
    borders.locator('[data-control-width="medium"]').first(),
  ).toBeVisible()

  await workspace.locator('[data-part="subpage-back"]').click()
  const rule = workspace.locator('[data-test-part="field-table__merge-rule"]')
  await expect(
    rule.locator('[data-part="section-disclosure__header"]'),
  ).toHaveCSS('background-color', background)
  const ruleTitle = rule.getByRole('button', { name: /规则 1/ })
  await expect(ruleTitle).toHaveCSS('font-size', font)
  await ruleTitle.click()
  await expect(ruleTitle).toHaveAttribute('aria-expanded', 'true')
  await expect(rule.getByRole('button', { name: '删除合并规则' })).toBeVisible()
  const mergeRules = workspace.locator('[data-settings-section="动态合并规则"]')
  const addRule = mergeRules
    .locator('[data-test-part="form-block__actions"]')
    .getByRole('button', { exact: true, name: '添加合并规则' })
  await expect(addRule).toBeVisible()
  await expect(
    mergeRules
      .locator('[data-component="form-block__content"]')
      .getByRole('button', { exact: true, name: '添加合并规则' }),
  ).toHaveCount(0)
  await addRule.click()
  await expect(rule).toHaveCount(2)
  const newRule = rule.last()
  await expect(newRule.getByRole('button', { name: /规则 2/ })).toHaveAttribute(
    'aria-expanded',
    'true',
  )
  await newRule.getByRole('button', { name: '按指定分组字段' }).click()
  const binding = newRule.locator(
    '[data-part="field-table__merge-binding-trigger"]',
  )
  const bindingButton = binding.getByRole('button', {
    name: '从数据源选取字段',
  })
  const bindingFrame = newRule.locator(
    '[data-component="split-input-frame"][data-joined]',
  )
  await expect(
    bindingFrame.getByRole('textbox', { name: '分组字段' }),
  ).toBeVisible()
  await expect(
    bindingFrame.locator('[data-component="split-input-frame__append"]'),
  ).toHaveCSS('border-left-width', '1px')
  await expect(bindingButton).toBeDisabled()
  expect(await bindingButton.getAttribute('title')).toBeNull()
  await binding.hover()
  await expect(
    page.getByText('请先绑定行数据源，再选择列字段', { exact: true }),
  ).toBeVisible()
  const summaryColumns = workspace.locator(
    '[data-test-part="field-table__summary-column"]',
  )
  const column = summaryColumns.first()
  const [method, digits] = await Promise.all([
    column.locator('[data-control-width="long"]').first().boundingBox(),
    column.locator('[data-control-width="medium"]').boundingBox(),
  ])
  if (!method || !digits) {
    throw new Error('Missing summary controls')
  }
  expect(digits.x).toBeGreaterThan(method.x + method.width)
  const textColumn = summaryColumns.nth(1)
  const summaryType = textColumn.locator('.t-select__wrap')
  const summaryText = textColumn.locator('[data-component="variable-text"]')
  const [type, text] = await Promise.all([
    summaryType.boundingBox(),
    summaryText.boundingBox(),
  ])
  if (!type || !text) {
    throw new Error('Missing summary text controls')
  }
  expect(text.height).toBeCloseTo(type.height, 0)
  expect(text.width).toBeGreaterThanOrEqual(type.width)
  expect(text.x).toBeGreaterThan(type.x + type.width)
})
