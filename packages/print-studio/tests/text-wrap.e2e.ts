import { expect, test } from '@playwright/test'

const identifier = 'ID: B123456789123456789'

for (const type of ['text', 'table'] as const) {
  test(`${type} settings apply wrapping rules to the preview`, async ({
    page,
  }) => {
    await page.goto('/tests/standalone.html')
    await page.waitForFunction(() => Boolean(window.__designer))
    await expect(page.locator('[data-startup-loading]')).toBeHidden()
    const id = await page.evaluate(
      ({ identifier, type }) => {
        const store = window.__designer.store()
        const node = store.element.add(type, { width: 23 })
        if (!node) {
          throw new Error('Missing element')
        }
        store.element.updateProps(
          node.id,
          type === 'text'
            ? { autoHeight: true, fontFamily: 'Arial', text: identifier }
            : {
                columns: [{ title: 'Code', width: 1 }],
                fontFamily: 'Arial',
                headerVisible: false,
                rows: [[identifier]],
              },
        )
        store.selection.set([node.id])
        store.ui.openDialog('element')
        return node.id
      },
      { identifier, type },
    )
    const dialog = page.getByRole('dialog')
    if (type === 'text') {
      const tabs = dialog.locator('[data-dialog-tab]')
      await tabs.getByText('文本', { exact: true }).click()
      await expect(dialog.getByText('换行规则', { exact: true })).toBeHidden()
      await tabs.getByText('布局', { exact: true }).click()
    } else {
      await dialog
        .getByRole('searchbox', { name: '搜索设置名称' })
        .fill('换行规则')
    }
    const canvas = page.locator(
      `[data-component="element-renderer"][data-element-id="${id}"]`,
    )
    const preview = canvas.locator(
      type === 'text' ? '[data-test-part="variable-text-preview"]' : 'td',
    )
    const select = dialog.locator(
      '[data-inspector-key="wrapMode"]:visible .t-select',
    )
    await expect(preview).toHaveText(identifier)
    await expect(preview).toHaveCSS('overflow-wrap', 'anywhere')
    const initialHeight = await preview.evaluate((el) => el.clientHeight)

    await select.click()
    await page
      .locator('.t-select-option:visible')
      .getByText('仅在自然断点换行', { exact: true })
      .click()
    await expect(preview).toHaveCSS('overflow-wrap', 'normal')
    await expect
      .poll(() => preview.evaluate((el) => el.clientHeight))
      .toBeLessThan(initialHeight)

    await select.click()
    await page
      .locator('.t-select-option:visible')
      .getByText('逐字符换行', { exact: true })
      .click()
    await expect(preview).toHaveCSS('line-break', 'anywhere')
    const wrapMode = await page.evaluate((id) => {
      return window.__designer.store().element.get(id)?.props.wrapMode
    }, id)
    expect(wrapMode).toBe('character')
  })
}

test('long identifiers increase table row heights and paginate without changing data', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  const result = await page.evaluate(async (identifier) => {
    const { registerBuiltinElements } = await import('/@sdk/elements/index.ts')
    const { createElement, createPage } =
      await import('/@sdk/core/document-model.ts')
    const { expandDocument } = await import('/@sdk/core/document-expand.ts')
    const { HtmlParser } = await import('/@sdk/parser/v1.0.0/html-parser.ts')
    const rows = [
      [identifier, 'ABC'],
      [identifier, 'DEF'],
      [identifier, 'GHI'],
    ]
    registerBuiltinElements()
    const sheet = createPage(100, 41, 'Wrapping', {
      margins: { bottom: 0, left: 0, right: 0, top: 0 },
    })
    const table = createElement('table', {
      height: 1,
      props: {
        columns: [
          { title: 'Code', width: 1 },
          { bodyStyle: { wrap: false }, title: 'Other', width: 1 },
        ],
        fontFamily: 'Arial',
        fontSize: 12,
        headerVisible: false,
        padding: 0.5,
        pagination: { positionMode: 'flow' },
        rows,
      },
      width: 42,
      x: 0,
      y: 0,
    })
    sheet.elements.push(table)
    const template = { name: 'Wrapping', pages: [sheet], version: '1' }
    const wrapped = expandDocument(template, {})
    const html = await new HtmlParser().parse(wrapped.document)
    table.props.wrapMode = 'normal'
    const normal = expandDocument(template, {})
    return {
      html,
      normalPages: normal.document.pages.length,
      warnings: wrapped.warnings,
      wrappedPages: wrapped.document.pages.length,
      wrappedRows: wrapped.document.pages.flatMap((entry) =>
        entry.elements.flatMap((node) => node.props.rows),
      ),
    }
  }, identifier)

  expect(result.warnings).toEqual([])
  expect(result.wrappedPages).toBeGreaterThan(result.normalPages)
  expect(result.wrappedRows).toEqual([
    [identifier, 'ABC'],
    [identifier, 'DEF'],
    [identifier, 'GHI'],
  ])
  expect(result.html).toContain('overflow-wrap: anywhere')
  expect(result.html).toContain('white-space: nowrap')
})
