import type { Locator } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { loadBuiltinDocument } from '@printstack/print-studio'

async function boundsOf(locator: Locator) {
  const bounds = await locator.boundingBox()
  if (!bounds) {
    throw new Error('Control is not visible')
  }
  return bounds
}

function contrastRatio(first: string, second: string) {
  function luminance(color: string) {
    const channels = color.match(/\d+/g)?.slice(0, 3).map(Number)
    if (!channels || channels.length < 3) {
      throw new Error(`Unable to measure color: ${color}`)
    }
    const linear = channels.map((channel) => {
      const value = channel / 255
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
    })
    return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722
  }

  const firstLuminance = luminance(first)
  const secondLuminance = luminance(second)
  return (
    (Math.max(firstLuminance, secondLuminance) + 0.05) /
    (Math.min(firstLuminance, secondLuminance) + 0.05)
  )
}

test('guides cost sheet row source selection and applies an array source', async ({
  page,
}) => {
  const costSheet = await loadBuiltinDocument('costSheet')
  const events: string[] = []
  page.on('console', (message) => events.push(message.text()))
  await page.goto('/tests/standalone.html')
  const target =
    page.frames().find((frame) => frame.url().includes('designer')) ?? page
  await target.waitForFunction(() => Boolean(window.__designer))
  const id = await target.evaluate((document) => {
    const ctx = window.__designer
    ctx.events.on('*', console.log)
    const store = ctx.store()
    store.document.load(document)
    const node = store.document.data.pages
      .flatMap((page) => page.elements)
      .find((entry) => entry.name === '成本明细表')
    if (!node) {
      throw new Error('Missing cost sheet table')
    }
    store.element.updateProps(node.id, {
      cellOverrides: { '0:0': { bold: true } },
    })
    store.selection.set([node.id])
    store.ui.openDialog('element')
    return node.id
  }, costSheet)
  const workspace = target.locator('[data-component="settings-workspace"]')
  await workspace
    .getByRole('button', { exact: true, name: '基础与布局' })
    .click()
  await workspace.getByRole('button', { exact: true, name: '更换' }).click()
  const picker = target.locator('[data-test-part="binding-picker"]')
  await picker.getByRole('button', { name: /核算单位/ }).click()
  await expect(picker.getByRole('alert')).toContainText('「核算单位」不是数组')
  await expect(picker.locator('#replace')).toBeDisabled()
  await expect(
    picker.locator('[data-component="binding-picker__expression"]'),
  ).toHaveText('—')
  await picker.getByRole('button', { name: /成本汇总/ }).click()
  await expect(
    picker.locator('[data-component="binding-picker__expression"]'),
  ).toHaveText('costSummary')
  await picker.locator('#replace').click()
  await expect(picker).toHaveCount(0)
  await target.getByRole('button', { name: '仅绑定，保留原列' }).click()
  await expect(
    workspace.locator('[data-test-part="table-data-source__binding"]'),
  ).toContainText('costSummary')
  const overrides = await target.evaluate((nodeId) => {
    return window.__designer.store().element.get(nodeId)?.props.cellOverrides
  }, id)
  expect(overrides).toMatchObject({ '0:0': { bold: true } })
  expect(
    events.some((event) => event.startsWith('action:element.update')),
  ).toBe(true)
})

test('distinguishes variable clicks from table header range selection', async ({
  page,
}) => {
  const dragEvents: string[] = []
  page.on('console', (message) => {
    const text = message.text()
    if (text.startsWith('drag:') && text.includes('table-grid-selection')) {
      dragEvents.push(text.split(' ')[0])
    }
  })
  await page.goto('/tests/standalone.html')
  await page.waitForFunction(() => Boolean(window.__designer))
  await page.evaluate(() => {
    const ctx = window.__designer
    ctx.events.on('*', console.log)
    const store = ctx.store()
    const node = store.element.add('table')
    if (!node) {
      throw new Error('Missing table element')
    }
    store.selection.set([node.id])
    store.ui.openDialog('element')
  })

  const workspace = page.locator('[data-component="settings-workspace"]')
  await workspace
    .getByRole('button', { exact: true, name: '结构与尺寸' })
    .click()
  const header = workspace.locator('[data-header-row="0"][data-header-col="0"]')
  const editor = header.getByRole('textbox')
  await editor.fill('')
  await header.getByRole('button', { name: '插入变量' }).click()
  const picker = page.locator('[data-test-part="binding-picker"]')
  await picker.getByRole('button', { name: '当前页码' }).click()
  await picker.getByRole('button', { name: '应用' }).click()

  const chip = editor.locator('[data-component="variable-text__chip"]')
  await expect(chip).toHaveText('当前页码')
  const remove = page.getByRole('button', { name: '移除变量' })
  const nextHeader = workspace.locator(
    '[data-header-row="0"][data-header-col="1"]',
  )
  await chip.dragTo(nextHeader)
  await expect(header).toHaveAttribute('aria-selected', 'true')
  await expect(nextHeader).toHaveAttribute('aria-selected', 'true')
  await expect(chip).toHaveText('当前页码')
  await expect(nextHeader.getByRole('textbox')).toHaveText('数量')
  await expect(remove).toBeHidden()
  await expect.poll(() => dragEvents).toEqual(['drag:start', 'drag:end'])

  await chip.click()
  await expect(remove).toBeVisible()
  await remove.click()
  await expect(chip).toHaveCount(0)
  await expect(remove).toBeHidden()
  expect(dragEvents).toEqual(['drag:start', 'drag:end'])
})

test('lays out table structure synchronously without browser layout errors', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/tests/standalone.html')
  const target =
    page.frames().find((frame) => frame.url().includes('designer')) ?? page
  await target.waitForFunction(() => Boolean(window.__designer))
  const browserErrors = await target.evaluateHandle(() => {
    const messages: string[] = []
    window.addEventListener('error', (event) => messages.push(event.message))
    return messages
  })
  await target.evaluate(() => {
    const ctx = window.__designer
    const store = ctx.store()
    store.document.create()
    const node = store.element.add('table')
    if (!node) {
      throw new Error('Missing table')
    }
    store.selection.set([node.id])
    store.ui.openDialog('element')
  })

  const workspace = target.locator('[data-component="settings-workspace"]')
  const navigation = workspace.locator(
    '[data-component="settings-workspace__navigation"]',
  )
  const basicTab = navigation.getByRole('button', { name: '基础与布局' })
  const structureTab = navigation.getByRole('button', { name: '结构与尺寸' })
  for (const tab of [basicTab, structureTab]) {
    await expect(tab).toHaveCSS('align-items', 'center')
    await expect(tab).toHaveCSS('border-radius', '3px')
    await expect(tab).toHaveCSS('display', 'flex')
    await expect(tab).toHaveCSS('padding', '12px')
    await expect(tab).toHaveCSS('text-align', 'left')
  }
  await workspace.getByRole('button', { name: '结构与尺寸' }).click()
  const viewport = workspace.locator(
    '[data-test-part="table-structure__viewport"]',
  )
  const table = viewport.locator('[data-component="table-structure__table"]')
  await expect(table).toBeVisible()
  const layouts = await viewport.evaluate((element) => {
    const table = element.querySelector('table')
    if (!table) {
      throw new Error('Missing table structure preview')
    }
    const previousFlex = element.style.flex
    try {
      return [280, 520].map((width) => {
        element.style.flex = `0 0 ${width}px`
        return {
          columns: [...table.querySelectorAll('col:not([data-component])')].map(
            (column) => {
              return column.getBoundingClientRect().width
            },
          ),
          edgeSpace: Number.parseFloat(getComputedStyle(table).marginInlineEnd),
          gutter:
            table
              .querySelector('[data-component="table-structure__gutter-col"]')
              ?.getBoundingClientRect().width ?? 0,
          viewportWidth: element.clientWidth,
          width: table.getBoundingClientRect().width,
        }
      })
    } finally {
      element.style.flex = previousFlex
    }
  })
  expect(layouts[1].viewportWidth).toBeGreaterThan(360)
  for (const { columns, edgeSpace, gutter, viewportWidth, width } of layouts) {
    expect(gutter).toBeGreaterThan(0)
    expect(width).toBeCloseTo(
      Math.max(viewportWidth - edgeSpace, columns.length * 160 + gutter),
      0,
    )
    expect(columns.reduce((sum, width) => sum + width, 0)).toBeCloseTo(
      width - gutter,
      0,
    )
  }
  for (const width of [1200, 800, 1440]) {
    await page.setViewportSize({ height: 1000, width })
    await expect
      .poll(async () => {
        return table.evaluate((element) => {
          const viewportWidth = element.parentElement?.clientWidth ?? 0
          const edgeSpace = Number.parseFloat(
            getComputedStyle(element).marginInlineEnd,
          )
          const gutter =
            element
              .querySelector('[data-component="table-structure__gutter-col"]')
              ?.getBoundingClientRect().width ?? 0
          return Math.abs(
            element.getBoundingClientRect().width -
              Math.max(
                viewportWidth - edgeSpace,
                element.querySelectorAll('col:not([data-component])').length *
                  160 +
                  gutter,
              ),
          )
        })
      })
      .toBeLessThan(2)
  }
  const errorToasts = await target.evaluate(async () => {
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    })
    return window.__designer.store().ui.toasts.filter(({ kind }) => {
      return kind === 'error'
    })
  })
  expect(errorToasts).toEqual([])
  expect(await browserErrors.jsonValue()).toEqual([])
  await browserErrors.dispose()
  expect(errors).toEqual([])
})

test('adds data fields in bulk and aligns numeric format controls with display mode', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  const target =
    page.frames().find((frame) => frame.url().includes('designer')) ?? page
  await target.waitForFunction(() => Boolean(window.__designer))
  await target.evaluate(() => {
    const store = window.__designer.store()
    store.document.create()
    store.dataSource.upsert({
      key: 'orders',
      label: '订单',
      sampleData: [{ amount: 15, price: 3, qty: 5 }],
      schema: [
        { name: 'amount', type: 'number' },
        { name: 'price', type: 'number' },
        { name: 'qty', type: 'number' },
      ],
      type: 'array',
    })
    const table = store.element.add('table')
    if (!table) {
      throw new Error('Missing table')
    }
    store.element.update(table.id, { bindings: { rows: 'orders' } })
    store.element.updateProps(table.id, {
      columns: [
        { bind: 'amount', format: { type: 'number' }, title: '金额', width: 1 },
      ],
    })
    store.selection.set([table.id])
    store.ui.openDialog('element')
  })
  const workspace = target.locator('[data-component="settings-workspace"]')
  await workspace.getByRole('button', { name: '结构与尺寸' }).click()
  const toolbar = workspace.locator('[data-part="table-structure__toolbar"]')
  const stage = workspace.locator('[data-part="table-structure__stage"]')
  const addColumn = stage.getByRole('button', { name: '添加列' })
  await expect(addColumn.locator('span')).toHaveCSS(
    'writing-mode',
    'vertical-rl',
  )
  const sizes = await workspace.evaluate((element) => {
    const style = getComputedStyle(element)
    return {
      addColumn: style.getPropertyValue('--td-comp-size-xl').trim(),
      control: style.getPropertyValue('--td-comp-size-m').trim(),
      font: style.getPropertyValue('--td-font-size-body-medium').trim(),
    }
  })
  await expect(addColumn).toHaveCSS('width', sizes.addColumn)
  const modes = toolbar.locator(
    '[data-part="table-structure__resize-mode"] .t-radio-button',
  )
  await expect(modes).toHaveText(['相邻', '独立'])
  for (const mode of await modes.all()) {
    const bounds = await boundsOf(mode)
    expect(bounds.width).toBeGreaterThanOrEqual(2 * bounds.height)
    await expect(mode).toHaveCSS('height', sizes.control)
    await expect(mode).toHaveCSS('font-size', sizes.font)
  }
  const source = toolbar.getByRole('button', { name: '从数据源配置列' })
  await expect(source).toHaveCSS('height', sizes.control)
  await expect(
    toolbar.locator('[data-part="table-structure__total-width"]'),
  ).toHaveCSS('height', sizes.control)
  await expect(
    toolbar.locator('[data-part="table-structure__resize-mode"]'),
  ).toHaveCSS('height', sizes.control)
  await expect(workspace.locator('[data-part="open-column"]')).toHaveCSS(
    'height',
    sizes.control,
  )
  await source.click()
  const picker = target.locator('[data-component="table-column-picker"]')
  await expect(picker.getByText('已添加')).toBeVisible()
  const pickerSearch = picker.locator('.t-input').first()
  const pickerMode = picker.locator('.t-radio-group')
  await expect(pickerMode).toHaveCSS(
    'height',
    await pickerSearch.evaluate((element) => getComputedStyle(element).height),
  )
  const checkbox = picker
    .locator('.t-checkbox.t-is-checked .t-checkbox__input')
    .first()
  const mark = checkbox.locator('svg')
  const [box, icon] = await Promise.all([boundsOf(checkbox), boundsOf(mark)])
  expect(icon.x + icon.width / 2).toBeCloseTo(box.x + box.width / 2)
  expect(icon.y + icon.height / 2).toBeCloseTo(box.y + box.height / 2)
  await expect(mark.locator('path')).toHaveCSS('stroke-width', '3.5px')
  await picker.getByText('追加列').click()
  await picker.getByText('全选').click()
  await target.getByRole('button', { name: '添加 2 列' }).click()
  await expect(workspace.locator('[data-table-column-button]')).toHaveCount(3)
  await workspace.locator('[data-table-column-button="0"]').click()
  await workspace.locator('[data-part="open-column"]').click()
  const advanced = workspace.locator(
    '[data-component="field-table__advanced"]:visible',
  )
  const fields = advanced.locator('[data-component="designer-field"]')
  await expect(fields).toHaveCount(6)
  const rows = await fields.evaluateAll((elements) =>
    elements.map((element) => {
      const control = element.querySelector(
        '[data-component="designer-field__control"]',
      )
      const rect = element.getBoundingClientRect()
      return {
        bottom: rect.bottom,
        left: control?.getBoundingClientRect().left,
        top: rect.top,
      }
    }),
  )
  expect(new Set(rows.map(({ left }) => left)).size).toBe(1)
  expect(
    rows.slice(1).map(({ top }, index) => top - rows[index].bottom),
  ).toEqual([8, 8, 8, 8, 8])
})

test('sizes column controls by content and keeps focus and narrow layouts usable', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  const target =
    page.frames().find((frame) => frame.url().includes('designer')) ?? page
  await target.waitForFunction(() => Boolean(window.__designer))
  await target.evaluate(() => {
    const store = window.__designer.store()
    store.document.create()
    const table = store.element.add('table')
    if (!table) {
      throw new Error('Missing table')
    }
    store.selection.set([table.id])
    store.ui.openDialog('element')
  })

  const workspace = target.locator('[data-component="settings-workspace"]')
  await workspace.getByRole('button', { name: '结构与尺寸' }).click()
  await workspace
    .locator('[data-component="table-structure__column-button"]')
    .first()
    .click()
  await workspace.locator('[data-part="open-column"]').click()
  const configuration = workspace.locator(
    '[data-component="field-table__configuration"]:visible',
  )
  const booleanField = configuration.locator('[data-component="field-boolean"]')
  const rowNumber = booleanField.getByRole('switch')
  await rowNumber.focus()
  await expect(rowNumber).toBeFocused()
  await expect(booleanField).toHaveCSS('outline-style', 'solid')
  const booleanBounds = await boundsOf(booleanField)
  const rowNumberBounds = await boundsOf(rowNumber)
  expect(booleanBounds.width).toBeLessThan(100)
  expect(booleanBounds.width).toBeGreaterThanOrEqual(rowNumberBounds.width)
  const initialState = await rowNumber.getAttribute('aria-checked')
  await page.keyboard.press('Space')
  await expect(rowNumber).toHaveAttribute(
    'aria-checked',
    initialState === 'true' ? 'false' : 'true',
  )

  const widthControls = configuration.locator(
    '[data-component="field-table__width"]',
  )
  const widthMode = widthControls.locator(
    '[data-component="field-table__width-mode"]',
  )
  const widthValue = widthControls.locator('.t-input-number')
  const format = configuration.locator('[data-control-width="long"]').first()
  const title = configuration.locator(
    '[data-part="field-table__column-title"] [data-component="variable-text"]',
  )
  const nullText = configuration.locator(
    '[data-component="field-table__advanced"] [data-control-width="text"]',
  )
  const limits = configuration.locator('[data-control-width="short"]')
  await configuration.evaluate((element: HTMLElement) => {
    element.style.width = '600px'
  })
  await expect(format).toBeVisible()
  await expect(nullText).toBeVisible()
  await expect(limits).toHaveCount(2)
  const limitControls = await limits.all()
  const controls: [Locator, number][] = [
    [widthMode, 144],
    [widthValue, 96],
    [format, 192],
    [nullText, 280],
    [title, 280],
  ]
  for (const limit of limitControls) {
    controls.push([limit, 96])
  }
  for (const [control, width] of controls) {
    const bounds = await boundsOf(control)
    expect(bounds.width).toBeCloseTo(width, 0)
  }
  expect((await boundsOf(title)).height).toBeCloseTo(
    (await boundsOf(nullText.locator('.t-input'))).height,
    0,
  )

  await configuration.evaluate((element: HTMLElement) => {
    element.style.width = '240px'
  })
  const narrowMode = await boundsOf(widthMode)
  const narrowValue = await boundsOf(widthValue)
  const narrowConfiguration = await boundsOf(configuration)
  expect(narrowValue.y).toBeGreaterThan(narrowMode.y)
  for (const [control] of controls) {
    const bounds = await boundsOf(control)
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(
      narrowConfiguration.x + narrowConfiguration.width,
    )
  }
})

test('distinguishes light theme settings navigation states', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  const target =
    page.frames().find((frame) => frame.url().includes('designer')) ?? page
  await target.waitForFunction(() =>
    window.__designer?.commands.has('view.theme.light'),
  )
  await target.evaluate(async () => {
    const ctx = window.__designer
    await ctx.commands.execute('view.theme.light')
    const store = ctx.store()
    store.document.create()
    const node = store.element.add('table')
    if (!node) {
      throw new Error('Missing table')
    }
    store.selection.set([node.id])
    store.ui.openDialog('element')
  })

  const workspace = target.locator('[data-component="settings-workspace"]')
  const navigation = workspace.locator(
    '[data-component="settings-workspace__navigation"]',
  )
  await expect(
    workspace.locator('[data-component="settings-workspace__secondary"]'),
  ).toHaveCount(0)
  const selected = navigation.getByRole('button', { name: '结构与尺寸' })
  const unselected = navigation.getByRole('button', { name: '基础与布局' })
  await selected.click()
  await page.mouse.move(0, 0)

  const state = await selected.evaluate((element) => {
    const style = getComputedStyle(element)
    const parent = element.parentElement
    if (!parent) {
      throw new Error('Missing navigation panel')
    }
    return {
      background: style.backgroundColor,
      color: style.color,
      panelBackground: getComputedStyle(parent).backgroundColor,
    }
  })
  expect(state.background).not.toBe(state.panelBackground)
  expect(contrastRatio(state.background, state.color)).toBeGreaterThan(4.5)
  await expect(selected).toHaveAttribute('aria-current', 'page')
  await expect(unselected).not.toHaveCSS('color', state.color)
  await expect(workspace.locator('[data-card="columns"]')).toHaveCSS(
    'border-style',
    'solid',
  )

  const selectedBackground = await selected.evaluate((element) => {
    return getComputedStyle(element).backgroundColor
  })
  await selected.hover()
  await expect
    .poll(async () => {
      return selected.evaluate((element) => {
        return getComputedStyle(element).backgroundColor
      })
    })
    .not.toBe(selectedBackground)
})

test('inserts and preserves line breaks when editing table headers and column titles', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  await page.waitForFunction(() => Boolean(window.__designer))
  await page.evaluate(() => {
    const store = window.__designer.store()
    const node = store.element.add('table')
    if (!node) {
      throw new Error('Missing table element')
    }
    store.selection.set([node.id])
    store.ui.openDialog('element')
  })

  const workspace = page.locator('[data-component="settings-workspace"]')
  const structure = workspace.getByRole('button', {
    exact: true,
    name: '结构与尺寸',
  })
  await structure.click()
  const header = workspace
    .locator('[data-header-row="0"][data-header-col="0"]')
    .getByRole('textbox')
  await header.fill('品名')
  await header.press('End')
  await header.press('Enter')
  await page.keyboard.insertText('规格')
  await expect(header).toHaveJSProperty('textContent', '品名\n规格')

  await workspace
    .locator('[data-component="table-structure__column-button"]')
    .first()
    .click()
  await workspace.locator('[data-part="open-column"]').click()
  const columnTitle = workspace
    .locator('[data-part="field-table__column-title"]')
    .getByRole('textbox')
  await expect(columnTitle).toHaveJSProperty('textContent', '品名\n规格')
  await columnTitle.fill('产品')
  await columnTitle.press('End')
  await columnTitle.press('Enter')
  await page.keyboard.insertText('型号')
  await expect(columnTitle).toHaveJSProperty('textContent', '产品\n型号')
  await columnTitle.blur()
  await expect(
    workspace
      .locator('[data-test-part="settings-workspace__paper"] th')
      .first(),
  ).toHaveJSProperty('innerText', '产品\n型号')
})

test('switches row data sources atomically and edits independent column header and body styles', async ({
  page,
}, testInfo) => {
  const errors: string[] = []
  const events: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => events.push(message.text()))
  await page.goto('/tests/standalone.html')
  const target =
    page.frames().find((frame) => frame.url().includes('designer')) ?? page
  await target.waitForFunction(() => Boolean(window.__designer))
  await target.evaluate(() => {
    const ctx = window.__designer
    ctx.events.on('*', console.log)
    const store = ctx.store()
    store.document.create()
    store.dataSource.upsert({
      key: 'order',
      label: '订单数据',
      sampleData: {
        items: [
          { name: '动态商品', quantity: 3 },
          { name: '第二条示例', quantity: 4 },
          { name: '第三条不进网格', quantity: 5 },
        ],
      },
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
        { bind: 'name', title: '名称', width: 2 },
        { align: 'right', bind: 'quantity', title: '数量', width: 1 },
      ],
      headerFontSize: 12,
      rows: [['静态商品', '1']],
    })
    store.selection.set([node.id])
    store.ui.openDialog('element')
  })
  const workspace = target.locator('[data-component="settings-workspace"]')
  const preview = workspace.locator(
    '[data-test-part="settings-workspace__paper"]',
  )
  await workspace
    .getByRole('button', { exact: true, name: '基础与布局' })
    .click()
  await expect(workspace.locator('[data-card="empty"]')).toBeVisible()
  await expect(
    workspace.getByRole('button', { exact: true, name: '数据源' }),
  ).toHaveCount(0)
  const dataSource = workspace.locator(
    '[data-test-part="table-data-source"]:visible',
  )
  await expect(dataSource).toBeVisible()
  await expect
    .poll(async () => {
      return dataSource.evaluate((element) => {
        const style = getComputedStyle(element)
        return `${style.paddingTop} ${style.paddingBottom}`
      })
    })
    .toBe('0px 0px')
  const dataSourceField = workspace.locator(
    '[data-test-part="table-data-source"] [data-component="designer-field"]',
  )
  const dataSourceLabel = dataSourceField.locator('.t-form__label')
  const dataSourceContent = dataSourceField.locator(
    '[data-test-part="table-data-source__content"]',
  )
  await expect(dataSourceLabel).toBeVisible()
  await expect(dataSourceContent).toBeVisible()
  const labelBox = await dataSourceLabel.boundingBox()
  const contentBox = await dataSourceContent.boundingBox()
  expect(labelBox).not.toBeNull()
  expect(contentBox).not.toBeNull()
  expect(contentBox?.y ?? 0).toBeGreaterThan(labelBox?.y ?? 0)
  const info = workspace.locator('[data-card="info"]')
  const name = await boundsOf(
    info
      .locator('[data-component="designer-form"]')
      .filter({ hasText: /^名称$/ }),
  )
  const source = await boundsOf(dataSourceField)
  expect(source.y).toBeGreaterThanOrEqual(name.y + name.height)
  expect(source.x).toBeCloseTo(name.x, 0)
  await expect(
    workspace.locator('[data-inspector-key="dataPreview"]'),
  ).toHaveCount(0)
  await expect(workspace).not.toContainText('行数据绑定：')
  await workspace.getByText('动态数据', { exact: true }).click()
  let picker = target.locator('[data-test-part="binding-picker"]')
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
  await expect(preview).toContainText('静态商品')
  await workspace.getByText('动态数据', { exact: true }).click()
  picker = target.locator('[data-test-part="binding-picker"]')
  await picker.getByRole('button', { name: /订单数据/ }).click()
  await picker.locator('button[title="order.items"]').click()
  await picker.locator('#replace').click()
  const confirmation = picker.locator(
    '[data-test-part="binding-picker__confirmation"]',
  )
  await expect(confirmation.getByRole('alert')).toContainText(
    /切回静态数据时恢复/,
  )
  const confirmationBox = await boundsOf(confirmation)
  const pickerMainBox = await boundsOf(
    picker.locator('[data-component="binding-picker__main"]'),
  )
  expect(confirmationBox.y + confirmationBox.height).toBeLessThanOrEqual(
    pickerMainBox.y,
  )
  await picker.locator('#cancel-replace').click()
  await expect(preview).toContainText('静态商品')
  await picker.locator('#replace').click()
  await picker.locator('#confirm-replace').click()
  await target.getByRole('button', { name: '确认配置' }).click()
  await expect(picker).toHaveCount(0)
  await expect(
    workspace.locator('[data-test-part="table-grid-body"]'),
  ).toHaveCount(0)
  await expect(
    workspace.locator('[data-test-part="table-data-source__binding"]'),
  ).toContainText('订单数据')
  await expect(
    workspace.locator('[data-test-part="table-data-source__binding"]'),
  ).toContainText('order.items')
  const mode = await boundsOf(
    dataSourceContent.locator('[data-part="table-data-source__mode"]'),
  )
  const binding = await boundsOf(
    dataSourceContent.locator('[data-test-part="table-data-source__binding"]'),
  )
  expect(binding.y).toBeCloseTo(mode.y, 0)
  expect(binding.x).toBeGreaterThan(mode.x + mode.width)
  const boundContent = await boundsOf(dataSourceContent)
  expect(boundContent.height).toBeCloseTo(contentBox?.height ?? 0, 0)
  await expect(preview).toContainText('动态商品')
  await expect(preview).not.toContainText('静态商品')
  await workspace
    .getByRole('button', { exact: true, name: '结构与尺寸' })
    .click()
  const samples = workspace.locator('[data-test-part="table-grid-samples"]')
  await expect(samples.locator('tr')).toHaveCount(2)
  await expect(samples.locator('td[aria-readonly="true"]')).toHaveCount(4)
  await expect(samples).toContainText('第二条示例')
  await expect(samples).not.toContainText('第三条不进网格')
  await samples.locator('td').first().dblclick()
  await expect(samples.locator('[contenteditable]')).toHaveCount(0)
  await expect(
    workspace.getByRole('button', { name: '添加数据行' }),
  ).toHaveCount(0)
  await expect(
    workspace.getByRole('button', { name: /第 .* 数据行操作/ }),
  ).toHaveCount(0)
  await expect(
    workspace.locator('[data-header-row="0"] [contenteditable]').first(),
  ).toBeEditable()
  await workspace
    .getByRole('button', { exact: true, name: '基础与布局' })
    .click()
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
  await workspace
    .getByRole('button', { exact: true, name: '结构与尺寸' })
    .click()
  await expect(
    workspace.locator('[data-test-part="table-grid-body"]'),
  ).toBeVisible()
  await expect(
    workspace.locator('[data-test-part="table-data-source__binding"]'),
  ).toHaveCount(0)
  await target.getByRole('button', { exact: true, name: '撤销' }).click()
  await expect(preview).toContainText('动态商品')
  await expect(
    workspace.locator('[data-test-part="table-grid-body"]'),
  ).toHaveCount(0)
  await workspace
    .locator('[data-component="table-structure__column-button"]')
    .first()
    .click()
  await workspace.locator('[data-part="open-column"]').click()
  const selectedColumn = workspace.locator(
    '[data-test-part="field-table__entry"][data-sortable="true"]:visible',
  )
  const configuration = selectedColumn.locator(
    '[data-component="field-table__configuration"]',
  )
  await expect(
    configuration.getByText('第 1 列', { exact: true }),
  ).toBeVisible()
  await expect(
    workspace.getByRole('button', { name: '第 1 列操作' }),
  ).toHaveCount(0)
  await expect(
    configuration.getByRole('button', { name: '更多列设置' }),
  ).toHaveCount(0)
  const controls = configuration.locator(
    '[data-component="field-table__advanced"]',
  )
  await expect(controls.getByText('单元格格式', { exact: true })).toBeVisible()
  const cards = selectedColumn.locator(
    '[data-component="form-block"][data-variant="card"]',
  )
  await expect(
    cards.locator('[data-test-part="form-block__title"]'),
  ).toHaveText([
    '数据与绑定',
    '列宽与布局',
    '单元格显示',
    '表头样式',
    '表体样式',
  ])
  await expect(
    cards.nth(1).getByText('最小宽度', { exact: true }),
  ).toBeVisible()
  await expect(
    cards.nth(1).getByText('最大宽度', { exact: true }),
  ).toBeVisible()
  const formatMenu = target.locator('.t-select-option:visible')
  await controls.locator('[data-part="column-format"] .t-select__wrap').click()
  await expect(formatMenu).toHaveText(['无', '大写', '小写'])
  await workspace.locator('[data-part="subpage-back"]').click()
  await workspace
    .locator('[data-component="table-structure__column-button"]')
    .nth(1)
    .click()
  await workspace.locator('[data-part="open-column"]').click()
  await expect(
    configuration.getByText('第 2 列', { exact: true }),
  ).toBeVisible()
  await controls.locator('[data-part="column-format"] .t-select__wrap').click()
  await expect(formatMenu).toHaveText([
    '无',
    '数字',
    '千分位',
    '金额',
    '会计专用',
    '百分比',
  ])
  await workspace.locator('[data-part="subpage-back"]').click()
  await workspace
    .locator('[data-component="table-structure__column-button"]')
    .first()
    .click()
  await workspace.locator('[data-part="open-column"]').click()
  const bindingField = selectedColumn
    .locator('[data-component="designer-field"]')
    .filter({
      has: target.getByText('绑定字段', { exact: true }),
    })
  const rowNumber = selectedColumn
    .locator('[data-component="designer-field"]')
    .filter({
      has: target.getByText('序号列', { exact: true }),
    })
    .getByRole('switch')
  await expect(bindingField.locator('input')).toHaveValue('name')
  const rowNumberField = selectedColumn
    .locator('[data-component="designer-field"]')
    .filter({
      has: target.getByText('序号列', { exact: true }),
    })
  const numberLabelBox = await rowNumberField
    .locator('.t-form__label')
    .boundingBox()
  const numberInputBox = await rowNumber.boundingBox()
  const bindingLabelBox = await bindingField
    .locator('.t-form__label')
    .boundingBox()
  expect(numberLabelBox).not.toBeNull()
  expect(numberInputBox).not.toBeNull()
  expect(bindingLabelBox).not.toBeNull()
  expect(numberInputBox?.x ?? 0).toBeGreaterThan(numberLabelBox?.x ?? 0)
  expect(
    Math.abs((numberInputBox?.y ?? 0) - (numberLabelBox?.y ?? 0)),
  ).toBeLessThan(12)
  expect(bindingLabelBox?.y ?? 0).toBeGreaterThan(numberLabelBox?.y ?? 0)
  await rowNumber.click()
  await expect(bindingField).toHaveCount(0)
  await expect(preview.locator('tbody td').first()).toHaveText('1')
  await expect(
    workspace.locator('[data-component="table-structure__data"]').first(),
  ).toHaveText('1')
  await rowNumber.click()
  await expect(bindingField.locator('input')).toHaveValue('name')
  await expect(preview.locator('tbody td').first()).toHaveText('动态商品')

  const style = workspace.getByRole('group', { exact: true, name: '表头样式' })
  const bodyStyle = workspace.getByRole('group', {
    exact: true,
    name: '表体样式',
  })
  const inherit = style.getByText('跟随表头样式', { exact: true })
  await expect(
    style.locator('[data-test-part="table-style-editor__grid"]'),
  ).toHaveCount(0)
  await style.getByText('独立设置', { exact: true }).click()
  await expect(
    style.locator(
      '[data-test-part="table-style-editor__grid"] > [data-component="designer-field"]',
    ),
  ).toHaveCount(9)
  await expect(
    bodyStyle.getByRole('radio', { name: '跟随表体样式' }),
  ).toBeChecked()
  await expect(
    bodyStyle.locator('[data-test-part="table-style-editor__grid"]'),
  ).toHaveCount(0)
  const size = style
    .locator('[data-component="designer-field"]')
    .filter({ has: target.getByText('字号', { exact: true }) })
    .getByRole('textbox', { exact: true, name: '字号' })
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
  await bodyStyle.getByText('独立设置', { exact: true }).click()
  await bodyStyle.getByText('边框', { exact: true }).click()
  const outer = bodyStyle.locator('[data-part="field-borders__group"]').first()
  const borderWidth = outer.locator('.t-input-number input')
  await borderWidth.fill('1')
  await borderWidth.blur()
  await expect
    .poll(async () => {
      return preview
        .locator('tbody td')
        .first()
        .evaluate((cell) =>
          Number.parseFloat(getComputedStyle(cell).borderLeftWidth),
        )
    })
    .toBeGreaterThan(2.5)
  await bodyStyle.getByText('跟随表体样式', { exact: true }).click()
  await expect
    .poll(async () => {
      return preview
        .locator('tbody td')
        .first()
        .evaluate((cell) =>
          Number.parseFloat(getComputedStyle(cell).borderLeftWidth),
        )
    })
    .toBeLessThan(2)
  expect(
    events.some((event) => event.startsWith('action:element.update')),
  ).toBe(true)
  expect(events.some((event) => event.startsWith('action:history.undo'))).toBe(
    true,
  )
  expect(errors).toEqual([])
})

test('reflects inherited and independent invoice column body styles', async ({
  page,
}) => {
  const invoice = await loadBuiltinDocument('invoice')
  await page.goto('/tests/standalone.html')
  const target =
    page.frames().find((frame) => frame.url().includes('designer')) ?? page
  await target.waitForFunction(() => Boolean(window.__designer))
  const customBodyStyles = await target.evaluate((document) => {
    const ctx = window.__designer
    ctx.events.on('*', console.log)
    const store = ctx.store()
    store.document.load(document)
    const node = store.document.data.pages
      .flatMap((page) => page.elements)
      .find((entry) => Array.isArray(entry.props.columns))
    if (!node) {
      throw new Error('Missing invoice table')
    }
    store.selection.set([node.id])
    store.ui.openDialog('element')
    const columns = node.props.columns as Array<Record<string, unknown>>
    return columns.map((column) => Boolean(column.bodyStyle))
  }, invoice)
  const workspace = target.locator('[data-component="settings-workspace"]')
  await workspace.getByRole('button', { name: '结构与尺寸' }).click()
  const columns = workspace.locator(
    '[data-component="table-structure__column-button"]',
  )
  const count = await columns.count()
  expect(customBodyStyles).toContain(false)
  expect(customBodyStyles).toContain(true)
  expect(count).toBe(customBodyStyles.length)
  const bodyStyle = workspace.getByRole('group', {
    exact: true,
    name: '表体样式',
  })
  for (let index = 0; index < count; index++) {
    await columns.nth(index).click()
    await workspace.locator('[data-part="open-column"]').click()
    const mode = customBodyStyles[index] ? '独立设置' : '跟随表体样式'
    await expect(bodyStyle.getByRole('radio', { name: mode })).toBeChecked()
    await workspace.locator('[data-part="subpage-back"]').click()
  }
  const inheritedColumnIndex = customBodyStyles.indexOf(false)
  await columns.nth(inheritedColumnIndex).click()
  await workspace.locator('[data-part="open-column"]').click()
  await bodyStyle.getByText('独立设置', { exact: true }).click()
  await expect(bodyStyle.getByRole('radio', { name: '独立设置' })).toBeChecked()
  await bodyStyle.getByText('跟随表体样式', { exact: true }).click()
  await expect(
    bodyStyle.getByRole('radio', { name: '跟随表体样式' }),
  ).toBeChecked()
  const inheritedColumn = await target.evaluate((index) => {
    const store = window.__designer.store()
    const node = store.document.data.pages
      .flatMap((page) => page.elements)
      .find((entry) => Array.isArray(entry.props.columns))
    if (!node) {
      throw new Error('Missing invoice table')
    }
    return (node.props.columns as Array<Record<string, unknown>>)[index]
  }, inheritedColumnIndex)
  expect(inheritedColumn.bodyStyle).toBeUndefined()
})

for (const fixed of [false, true]) {
  test(`keeps cost sheet columns bounded after adding, dragging and manual widths (fixed: ${fixed})`, async ({
    page,
  }) => {
    const costSheet = await loadBuiltinDocument('costSheet')
    const events: string[] = []
    const errors: string[] = []
    page.on('console', (message) => events.push(message.text()))
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto('/tests/standalone.html')
    const target =
      page.frames().find((frame) => frame.url().includes('designer')) ?? page
    await target.waitForFunction(() => Boolean(window.__designer))
    await target.evaluate(
      ({ document, fixed }) => {
        const ctx = window.__designer
        ctx.events.on('*', console.log)
        const store = ctx.store()
        store.document.load(document)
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
    const workspace = target.locator('[data-component="settings-workspace"]')
    await workspace.getByRole('button', { name: '结构与尺寸' }).click()
    const table = workspace.locator('[data-component="table-structure__table"]')
    const viewport = workspace.locator(
      '[data-test-part="table-structure__viewport"]',
    )
    const columns = table.locator('col:not([data-component])')
    const gutter = await table
      .locator('[data-component="table-structure__gutter-col"]')
      .evaluate((element) => element.getBoundingClientRect().width)
    const columnCount = await columns.count()
    for (let added = 1; added <= 3; added++) {
      await workspace
        .getByRole('button', { exact: true, name: '添加列' })
        .click()
      await expect(columns).toHaveCount(columnCount + added)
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
            Math.max(viewportWidth, 160 * (columnCount + added) + gutter)
          )
        })
        .toBeLessThanOrEqual(2)
    }
    await workspace.locator('[data-part="open-column"]').click()
    const widthInput = workspace.locator(
      '[data-test-part="field-table__entry"]:visible [data-test-part="field-table__width"] .t-input-number input',
    )
    await widthInput.fill('0.2')
    await widthInput.press('Tab')
    await workspace.locator('[data-part="subpage-back"]').click()
    const stableWidth = await table.evaluate(
      (element) => element.getBoundingClientRect().width,
    )

    for (const delta of [-2000, 2000, -2000]) {
      const handle = table
        .locator('[data-test-part="table-structure__resize"]')
        .nth(5)
      await handle.scrollIntoViewIfNeeded()
      const bounds = await handle.boundingBox()
      if (!bounds) {
        throw new Error('Missing cost sheet column handle')
      }
      const hit = await handle.evaluate((button) => {
        const { height, width, x, y } = button.getBoundingClientRect()
        const target = document.elementFromPoint(x + width / 2, y + height / 2)
        return {
          correct: button.contains(target),
          target: target?.closest('[data-component="table-structure__column"]')
            ?.textContent,
          type: target?.closest('button')?.outerHTML.slice(0, 250),
        }
      })
      expect(hit.correct, JSON.stringify({ delta, hit })).toBe(true)
      await page.mouse.move(
        bounds.x + bounds.width / 2,
        bounds.y + bounds.height / 2,
      )
      await page.mouse.down()
      await page.mouse.move(bounds.x + delta, bounds.y + bounds.height / 2, {
        steps: 10,
      })
      await expect(
        target
          .getByText('无法继续缩小，请在列设置中手动调整列宽。')
          .filter({ visible: true })
          .first(),
      ).toBeVisible()
      expect(
        await table.evaluate(
          (element) => element.getBoundingClientRect().width,
        ),
      ).toBeCloseTo(stableWidth, 0)
      const widths = await table
        .locator('thead tr')
        .first()
        .locator('[data-component="table-structure__column"]')
        .evaluateAll((cells) =>
          cells.map((cell) => cell.getBoundingClientRect().width),
        )
      expect(widths.every((width) => width > 0 && width <= stableWidth)).toBe(
        true,
      )
      await page.mouse.up()
    }
    await workspace.getByRole('button', { exact: true, name: '添加列' }).click()
    expect(
      await table.evaluate((element) => element.getBoundingClientRect().width),
    ).toBeLessThanOrEqual(stableWidth + 161)
    await page.screenshot({
      path: `test-results/cost-sheet-column-widths-${fixed}.png`,
    })
    expect(events.some((event) => event.startsWith('drag:start'))).toBe(true)
    expect(events.some((event) => event.startsWith('drag:end'))).toBe(true)
    expect(errors).toEqual([])
  })
}

test('adds a visible and resizable column when other columns fill the table', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  const target =
    page.frames().find((frame) => frame.url().includes('designer')) ?? page
  await target.waitForFunction(() => Boolean(window.__designer))
  const id = await target.evaluate(() => {
    const store = window.__designer.store()
    store.document.create()
    const node = store.element.add('table')
    if (!node) {
      throw new Error('Missing table')
    }
    store.element.update(node.id, {
      props: {
        ...node.props,
        columns: [
          { title: 'A', width: 90, widthMode: 'fixed' },
          { title: 'B', width: 25, widthMode: 'percent' },
          { title: 'C', width: 45, widthMode: 'fixed' },
        ],
      },
      width: 180,
    })
    store.selection.set([node.id])
    store.ui.openDialog('element')
    return node.id
  })
  const workspace = target.locator('[data-component="settings-workspace"]')
  await workspace.getByRole('button', { name: '结构与尺寸' }).click()
  await workspace.getByRole('button', { exact: true, name: '添加列' }).click()

  const columns = workspace.locator(
    '[data-component="table-structure__column"]',
  )
  await expect(columns).toHaveCount(4)
  const newColumn = columns.last()
  const initial = await boundsOf(newColumn)
  expect(initial.width).toBeGreaterThan(80)

  const handle = columns
    .nth(2)
    .locator('[data-test-part="table-structure__resize"]')
  await handle.scrollIntoViewIfNeeded()
  const resize = await boundsOf(handle)
  const x = resize.x + resize.width / 2
  const y = resize.y + resize.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - 20, y, { steps: 5 })
  await page.mouse.up()

  const resized = await boundsOf(newColumn)
  expect(resized.width - initial.width).toBeCloseTo(20, 0)
  expect(
    await target.evaluate(
      (id) => window.__designer.store().element.get(id)?.width,
      id,
    ),
  ).toBe(180)
})

test('scrolls a four-column grid and keeps grid widths proportional during resize', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  const target =
    page.frames().find((frame) => frame.url().includes('designer')) ?? page
  await target.waitForFunction(() => Boolean(window.__designer))
  const widths = [49.9, 30, 20, 0.1]
  await target.evaluate((widths) => {
    const store = window.__designer.store()
    store.document.create()
    const node = store.element.add('table')
    if (!node) {
      throw new Error('Missing table')
    }
    store.element.updateProps(node.id, {
      columns: widths.map((width, index) => {
        return { title: `列 ${index + 1}`, width, widthMode: 'fixed' }
      }),
    })
    store.selection.set([node.id])
    store.ui.openDialog('element')
  }, widths)

  const workspace = target.locator('[data-component="settings-workspace"]')
  await workspace.getByRole('button', { name: '结构与尺寸' }).click()
  const viewport = workspace.locator(
    '[data-test-part="table-structure__viewport"]',
  )
  await viewport.evaluate((element: HTMLElement) => {
    element.style.maxWidth = '560px'
  })
  await expect
    .poll(() =>
      viewport.evaluate((element) => {
        return element.scrollWidth - element.clientWidth
      }),
    )
    .toBeGreaterThan(50)

  const columns = viewport.locator('[data-component="table-structure__column"]')
  function measureWidths() {
    return columns.evaluateAll((cells) =>
      cells.map((cell) => cell.getBoundingClientRect().width),
    )
  }
  const before = await measureWidths()
  const total = before.reduce((sum, width) => sum + width, 0)
  for (const [index, width] of widths.entries()) {
    expect(Math.abs(before[index] - (total * width) / 100)).toBeLessThan(2)
  }

  const resize = await boundsOf(
    viewport.locator('[data-test-part="table-structure__resize"]').first(),
  )
  const x = resize.x + resize.width / 2
  const y = resize.y + resize.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 24, y, { steps: 6 })
  const after = await measureWidths()
  expect(after[0] - before[0]).toBeCloseTo(24, 0)
  expect(after[1] - before[1]).toBeCloseTo(-24, 0)
  expect(after[2]).toBeCloseTo(before[2], 0)
  await page.mouse.up()
})

for (const count of [1, 3]) {
  test(`drags the outer table edge with ${count} columns and resizes the element atomically`, async ({
    page,
  }) => {
    await page.goto('/tests/standalone.html')
    await page.waitForFunction(() => Boolean(window.__designer))
    const id = await page.evaluate((count) => {
      const store = window.__designer.store()
      const node = store.element.add('table')
      if (!node) {
        throw new Error('Missing table')
      }
      store.element.update(node.id, { width: 120 })
      store.element.updateProps(node.id, {
        columns: Array.from({ length: count }, (_, index) => {
          return {
            title: `Column ${index + 1}`,
            width: 120 / count,
            widthMode: 'fixed',
          }
        }),
      })
      store.history.reset()
      store.selection.set([node.id])
      store.ui.openDialog('element')
      return node.id
    }, count)
    const workspace = page.locator('[data-component="settings-workspace"]')
    await workspace.getByRole('button', { name: '结构与尺寸' }).click()
    const viewport = workspace.locator(
      '[data-test-part="table-structure__viewport"]',
    )
    await viewport.evaluate((element: HTMLElement) => {
      element.style.maxWidth = '410px'
      element.scrollLeft = element.scrollWidth
    })
    const columns = viewport.locator(
      '[data-component="table-structure__column"]',
    )
    const handles = viewport.locator(
      '[data-test-part="table-structure__resize"]',
    )
    await expect(handles).toHaveCount(count)
    const lastHandle = handles.last()
    await lastHandle.scrollIntoViewIfNeeded()
    const before = await boundsOf(columns.last())
    const first = await boundsOf(columns.first())
    await expect(lastHandle).toHaveAccessibleName('调整末列宽度（mm）')
    expect(
      await lastHandle.evaluate((button) => {
        const { height, width, x, y } = button.getBoundingClientRect()
        return button.contains(
          document.elementFromPoint(x + width / 2, y + height / 2),
        )
      }),
    ).toBe(true)
    const delta = count === 1 ? 24 : -24
    const undo = page.getByRole('button', { exact: true, name: '撤销' })
    async function startDrag() {
      await lastHandle.scrollIntoViewIfNeeded()
      const handle = await boundsOf(lastHandle)
      const x = handle.x + handle.width / 2
      const y = handle.y + handle.height / 2
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + delta, y, { steps: 6 })
      return { x, y }
    }

    const start = await startDrag()
    await page.mouse.move(start.x, start.y, { steps: 6 })
    await page.mouse.up()
    expect((await boundsOf(columns.last())).width).toBeCloseTo(before.width, 0)
    await expect(undo).toBeDisabled()

    await startDrag()
    await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    await page.mouse.up()
    expect((await boundsOf(columns.last())).width).toBeCloseTo(before.width, 0)
    await expect(undo).toBeDisabled()

    await startDrag()
    await page.mouse.up()

    expect((await boundsOf(columns.last())).width - before.width).toBeCloseTo(
      delta,
      0,
    )
    if (count > 1) {
      expect((await boundsOf(columns.first())).width).toBeCloseTo(
        first.width,
        0,
      )
    }
    expect(
      await page.evaluate(
        (id) => window.__designer.store().element.get(id)?.width,
        id,
      ),
    ).toBeCloseTo(120 + (delta * (120 / count)) / before.width, 1)
    await undo.click()
    expect(
      await page.evaluate(
        (id) => window.__designer.store().element.get(id)?.width,
        id,
      ),
    ).toBe(120)
    expect((await boundsOf(columns.last())).width).toBeCloseTo(before.width, 0)
    await expect(undo).toBeDisabled()
  })
}

test('limits column dragging and keeps the full width available for header text', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  const target =
    page.frames().find((frame) => frame.url().includes('designer')) ?? page
  await target.waitForFunction(() => Boolean(window.__designer))
  await target.evaluate(() => {
    const ctx = window.__designer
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
  const workspace = target.locator('[data-component="settings-workspace"]')
  await workspace.getByRole('button', { name: '结构与尺寸' }).click()
  const table = workspace.locator('[data-component="table-structure__table"]')
  const resize = table
    .locator('[data-test-part="table-structure__resize"]')
    .nth(5)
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

  const field = table.locator('[data-component="variable-text"]').first()
  const editor = field.locator('[data-component="variable-text__editor"]')
  await editor.fill('一段很长的表头文字，用于检查输入区域是否被按钮遮挡')
  const actions = field.locator('[data-component="variable-text__actions"]')
  await editor.press('Control+Home')
  await editor.press('ArrowRight')
  await expect(actions).toBeVisible()
  const [fieldBox, editorBox] = await Promise.all([
    boundsOf(field),
    boundsOf(editor),
  ])
  expect(fieldBox.width - editorBox.width).toBeLessThan(3)
  await expect
    .poll(() =>
      actions.evaluate((action) => {
        const caret = document
          .getSelection()
          ?.getRangeAt(0)
          .getBoundingClientRect()
        return caret
          ? Math.abs(caret.left - action.getBoundingClientRect().left)
          : Infinity
      }),
    )
    .toBeLessThan(2)
})

test('previews, resets, cancels and confirms every element settings dialog', async ({
  page,
}) => {
  const errors: string[] = []
  const events: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => events.push(message.text()))
  await page.goto('/tests/standalone.html')
  const target =
    page.frames().find((frame) => frame.url().includes('designer')) ?? page
  await target.waitForFunction(() => Boolean(window.__designer))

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
      const ctx = window.__designer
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
      '[data-dialog-host][data-dialog-active="true"]',
    )
    const name = dialog.getByPlaceholder('在图层面板中显示的名称')
    await name.fill('Preview')
    await expect
      .poll(() =>
        target.evaluate(() => {
          const store = window.__designer.store()
          return {
            committed: store.document.getDocument().pages[0].elements[0].name,
            live: store.document.data.pages[0].elements[0].name,
          }
        }),
      )
      .toEqual({ committed: 'Original', live: 'Preview' })
    await dialog
      .getByRole('button', {
        exact: true,
        name: type === 'table' ? '恢复默认设置' : '复位',
      })
      .click()
    await expect(name).toHaveValue(type === 'table' ? 'Preview' : 'Original')
    await name.fill('Cancelled')
    await dialog.getByRole('button', { exact: true, name: '取消' }).click()
    await target.evaluate(() => {
      const store = window.__designer.store()
      if (store.document.data.pages[0].elements[0].name !== 'Original') {
        throw new Error('Cancel did not restore initial state')
      }
      store.ui.openDialog('element')
    })
    await name.fill('Closed')
    await dialog.locator('[data-component="base-dialog__close"]').click()
    await target.evaluate(() => {
      const store = window.__designer.store()
      if (store.document.data.pages[0].elements[0].name !== 'Original') {
        throw new Error('Close did not restore initial state')
      }
      store.ui.openDialog('element')
    })
    await name.fill('First edit')
    await name.fill('Confirmed')
    await dialog
      .getByRole('button', {
        exact: true,
        name: type === 'table' ? '确认保存' : '确认',
      })
      .click()
    await target.evaluate(() => {
      const store = window.__designer.store()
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
      if (
        store.document.getDocument().pages[0].elements[0].name !== 'Confirmed'
      ) {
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
  await page.goto('/tests/standalone.html')
  const frame = page.frames().find((frame) => frame.url().includes('designer'))
  const target = frame ?? page
  await target.waitForFunction(() => Boolean(window.__designer))
  await target.evaluate(() => {
    const ctx = window.__designer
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
  const workspace = target.locator('[data-component="settings-workspace"]')
  await expect(workspace).toBeVisible()
  await expect
    .poll(async () => {
      const box = await workspace.boundingBox()
      return box?.width ?? 0
    })
    .toBeGreaterThan(1200)
  await workspace.getByRole('button', { name: '外观样式' }).click()
  const fontSize = workspace.locator('[data-inspector-key="headerFontSize"]')
  await expect(fontSize.getByText('当前：9 pt')).toBeVisible()
  await fontSize.getByText('独立设置', { exact: true }).click()
  const input = fontSize.getByRole('textbox', { name: '字号' })
  await expect(input).toHaveValue('9')
  await fontSize.locator('[data-part="number-presets"]').click()
  const options = page.locator('.t-select-option:visible')
  await expect(options.getByText('72 pt', { exact: true })).toHaveCount(0)
  await options.getByText('18 pt', { exact: true }).click()
  await expect(input).toHaveValue('18')
  await fontSize.getByText('跟随表格', { exact: true }).click()
  await expect(fontSize.getByText('当前：9 pt')).toBeVisible()
  const headerAlign = workspace.locator('[data-inspector-key="headerAlign"]')
  const inheritAlignment = headerAlign.getByRole('button', { name: '跟随列' })
  const rightAlign = headerAlign.getByRole('button', { name: '右对齐' })
  await expect(inheritAlignment).toHaveAttribute('aria-pressed', 'true')
  await rightAlign.click()
  await expect(rightAlign).toHaveAttribute('aria-pressed', 'true')
  await inheritAlignment.click()
  await expect(inheritAlignment).toHaveAttribute('aria-pressed', 'true')
  await expect(
    workspace.locator('[data-inspector-key="headerWrap"]').getByRole('switch'),
  ).toHaveAttribute('aria-checked', 'true')
  const headerBorders = workspace.locator(
    '[data-inspector-key="headerBorders"]',
  )
  await expect(headerBorders.locator('fieldset')).toHaveCount(0)
  await expect(workspace.getByText('表头底部边框')).toHaveCount(0)
  const inheritBorders = headerBorders.getByRole('radio', {
    name: '跟随表格',
  })
  const customBorders = headerBorders.getByRole('radio', { name: '独立设置' })
  await expect(inheritBorders).toBeChecked()
  await headerBorders.getByText('独立设置', { exact: true }).click()
  await expect(customBorders).toBeChecked()
  await expect(
    headerBorders.locator('[data-part="field-borders__group"]').first(),
  ).toBeVisible()
  await headerBorders.getByText('跟随表格', { exact: true }).click()
  await expect(inheritBorders).toBeChecked()
  await expect(
    headerBorders.locator('[data-part="field-borders__group"]'),
  ).toHaveCount(0)
  await target.getByRole('searchbox', { name: '搜索设置名称' }).fill('汇总行')
  await expect(workspace.getByText('汇总行边框', { exact: true })).toBeVisible()
  await workspace
    .getByRole('button', { exact: true, name: '结构与尺寸' })
    .click()
  await expect(
    workspace.locator('[data-test-part="settings-workspace__paper"] tfoot'),
  ).toContainText('合计')
  await workspace
    .locator('[data-inspector-key="summary.enabled"]')
    .getByRole('switch')
    .click()
  await expect(
    target.getByRole('button', { exact: true, name: '撤销' }),
  ).toBeEnabled()
  await target.getByRole('button', { exact: true, name: '撤销' }).click()
  await target.getByRole('button', { exact: true, name: '重做' }).click()
  await page.screenshot({
    fullPage: true,
    path: 'test-results/table-settings.png',
  })
  expect(
    events.some((message) => message.startsWith('action:history.undo')),
  ).toBe(true)
  expect(errors).toEqual([])
})

test('keeps neutral switch and radio controls visible in dark theme', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  const target =
    page.frames().find((frame) => frame.url().includes('designer')) ?? page
  await target.waitForFunction(() => Boolean(window.__designer))
  await expect(
    target.getByRole('progressbar', { exact: true, name: 'Print Studio' }),
  ).toBeHidden()
  await target.evaluate(async () => {
    const ctx = window.__designer
    await ctx.commands.execute('view.theme.dark')
    const store = ctx.store()
    const node = store.element.add('table')
    if (!node) {
      throw new Error('Missing table')
    }
    store.selection.set([node.id])
    store.ui.openDialog('element')
  })

  const workspace = target.locator('[data-component="settings-workspace"]')
  await workspace
    .getByRole('button', { exact: true, name: '结构与尺寸' })
    .click()
  const summarySwitch = workspace
    .locator('[data-inspector-key="summary.enabled"]')
    .getByRole('switch')
  await page.mouse.move(0, 0)
  await expect(summarySwitch).toHaveCSS(
    'background-color',
    'rgb(104, 115, 129)',
  )
  await summarySwitch.hover()
  await expect(summarySwitch).toHaveCSS(
    'background-color',
    'rgb(121, 133, 149)',
  )
  await summarySwitch.click()
  await page.mouse.move(0, 0)
  await expect(summarySwitch).toHaveAttribute('aria-checked', 'true')
  await expect(summarySwitch).toHaveCSS('background-color', 'rgb(57, 120, 255)')
  await summarySwitch.click()
  await page.mouse.move(0, 0)

  const previewCheckbox = target
    .locator('.t-checkbox')
    .filter({ hasText: '数据预览' })
    .locator('.t-checkbox__input')
  await expect(previewCheckbox).toHaveCSS(
    'border-top-color',
    'rgb(104, 115, 129)',
  )

  await target.evaluate(() => {
    const style = document.createElement('style')
    style.textContent = `:root {
      --dark-bg-control: #36485a;
      --dark-bg-control-strong: #627388;
      --dark-border-control: #91a2b3;
      --dark-border-focus: #9baddf;
    }`
    document.head.append(style)
  })
  await expect(summarySwitch).toHaveCSS('background-color', 'rgb(98, 115, 136)')
  await expect(previewCheckbox).toHaveCSS(
    'border-top-color',
    'rgb(145, 162, 179)',
  )

  await workspace
    .getByRole('button', { exact: true, name: '基础与布局' })
    .click()
  const dataSource = workspace.locator(
    '[data-test-part="table-data-source"]:visible',
  )
  const radioGroup = dataSource.locator('.t-radio-group')
  await expect(radioGroup).toHaveCSS('background-color', 'rgb(54, 72, 90)')
  await expect(radioGroup).toHaveCSS('box-shadow', 'none')
  await expect(
    dataSource.getByRole('radio', { name: '静态数据' }),
  ).toBeChecked()
  await expect(dataSource.locator('.t-radio-group__bg-block')).toHaveCSS(
    'background-color',
    'rgb(16, 17, 20)',
  )
  await expect(radioGroup.locator('.t-radio-button.t-is-checked')).toHaveCSS(
    'color',
    'rgb(240, 241, 244)',
  )
  await target.evaluate(() => {
    const style = document.createElement('style')
    style.textContent = `:root {
      --dark-selected-background: #3a2b46;
      --dark-selected-text: #f4eaff;
    }`
    document.head.append(style)
  })
  await expect(dataSource.locator('.t-radio-group__bg-block')).toHaveCSS(
    'background-color',
    'rgb(58, 43, 70)',
  )
  await expect(radioGroup.locator('.t-radio-button.t-is-checked')).toHaveCSS(
    'color',
    'rgb(244, 234, 255)',
  )
  const selectedSource = radioGroup.locator('.t-radio-button.t-is-checked')
  await selectedSource.evaluate((element) =>
    element.classList.add('t-is-disabled'),
  )
  await expect(dataSource.locator('.t-radio-group__bg-block')).toHaveCSS(
    'background-color',
    'rgb(48, 70, 111)',
  )
  await selectedSource.evaluate((element) =>
    element.classList.remove('t-is-disabled'),
  )
  await expect(dataSource.locator('.t-radio-group__bg-block')).toHaveCSS(
    'background-color',
    'rgb(58, 43, 70)',
  )

  await workspace.getByRole('button', { name: '外观样式' }).click()
  const headerBorders = workspace.locator(
    '[data-inspector-key="headerBorders"]',
  )
  const borderGroup = headerBorders.locator('.t-radio-group')
  const inheritBorderLabel = borderGroup.locator('.t-radio-button').filter({
    hasText: '跟随表格',
  })
  const customBorderLabel = borderGroup.locator('.t-radio-button').filter({
    hasText: '独立设置',
  })
  const inheritBorder = headerBorders.getByRole('radio', { name: '跟随表格' })
  const customBorder = headerBorders.getByRole('radio', { name: '独立设置' })

  await expect(borderGroup).toHaveCSS('box-shadow', 'none')
  await customBorderLabel.click()
  await expect(customBorder).toBeChecked()
  await expect(customBorderLabel).toHaveCSS('outline-style', 'none')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Shift+Tab')
  await expect(customBorderLabel).toBeFocused()
  await expect(customBorderLabel).toHaveCSS('outline-style', 'solid')
  await expect(customBorderLabel).toHaveCSS(
    'outline-color',
    'rgb(155, 173, 223)',
  )
  await page.keyboard.press('Shift+Tab')
  await expect(inheritBorderLabel).toBeFocused()
  await page.keyboard.press('Space')
  await expect(inheritBorder).toBeChecked()

  await target.evaluate(async () => {
    await window.__designer.commands.execute('view.theme.light')
  })
  await expect(inheritBorderLabel).toHaveCSS('outline-color', 'rgb(0, 82, 217)')
  await expect(borderGroup).toHaveCSS('box-shadow', 'none')
  await customBorderLabel.click()
  await expect(customBorder).toBeChecked()
  await expect(customBorderLabel).toHaveCSS('outline-style', 'none')
  await workspace
    .getByRole('button', { exact: true, name: '基础与布局' })
    .click()
  await expect(radioGroup).toHaveCSS('background-color', 'rgb(216, 224, 235)')
  await expect(radioGroup).toHaveCSS('box-shadow', 'none')
  await expect(dataSource.locator('.t-radio-group__bg-block')).toHaveCSS(
    'background-color',
    'rgb(0, 82, 217)',
  )
})

test('shows summary precision and rounding hints without blocking option selection', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  const target =
    page.frames().find((frame) => frame.url().includes('designer')) ?? page
  await target.waitForFunction(() => Boolean(window.__designer))
  await target.evaluate(() => {
    const ctx = window.__designer
    ctx.events.on('*', console.log)
    const store = ctx.store()
    const node = store.element.add('table')
    if (!node) {
      throw new Error('Missing table')
    }
    store.element.updateProps(node.id, {
      summary: { columns: { '0': { type: 'sum' } }, enabled: true },
    })
    store.selection.set([node.id])
    store.ui.openDialog('element')
  })

  const workspace = target.locator('[data-component="settings-workspace"]')
  await workspace
    .getByRole('button', { exact: true, name: '结构与尺寸' })
    .click()
  const column = workspace
    .locator('[data-test-part="field-table__summary-column"]')
    .first()
  const digitsField = column.locator('[data-part="summary-precision"]')
  const options = target.locator('.t-select-option:visible')
  const autoHint = target.getByText(
    '沿用列的数值格式；未设置时最多保留 4 位小数。',
    { exact: true },
  )

  await digitsField.locator('.t-select').hover()
  await expect(autoHint).toBeVisible()
  await digitsField.locator('.t-select').click()
  await expect(options).toHaveText([
    '自动',
    '0',
    '1',
    '2',
    '3',
    '4',
    '5',
    '6',
    '7',
    '8',
  ])
  await options.getByText('自动', { exact: true }).hover()
  await expect(autoHint).toBeVisible()
  await options.getByText('8', { exact: true }).click()
  await expect(options).toHaveCount(0)

  const roundingField = column.locator('[data-part="summary-rounding"]')
  await roundingField.locator('.t-select').click()
  const truncate = options.filter({ hasText: '截断（向零）' })
  const roundingHint = target.getByText(
    '保留 1 位小数：123456.25 舍入后为 123456.2；-123456.25 舍入后为 -123456.2',
    { exact: true },
  )
  await truncate.hover()
  await expect(roundingHint).toBeVisible()
  await truncate.click()
  await expect(options).toHaveCount(0)
  await expect(roundingField.locator('input')).toHaveValue('截断（向零）')
  await expect(roundingHint).toHaveCount(0)
})

test('returns from continuation layout to the original settings workspace', async ({
  page,
}) => {
  const errors: string[] = []
  const events: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => events.push(message.text()))
  await page.goto('/tests/standalone.html')
  const target =
    page.frames().find((frame) => frame.url().includes('designer')) ?? page
  await target.waitForFunction(() => Boolean(window.__designer))
  await target.evaluate(() => {
    const ctx = window.__designer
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
  const workspace = target.locator(
    '[data-component="settings-workspace"]:visible',
  )
  await workspace.getByRole('button', { name: '打印与分页' }).click()
  const editor = workspace.locator(
    '[data-test-part="settings-workspace__scroll"]',
  )
  await editor.evaluate((element) => {
    element.scrollTop = 80
  })
  const scrollTop = await editor.evaluate((element) => element.scrollTop)
  await workspace.getByRole('button', { exact: true, name: '编辑' }).click()
  await expect(workspace).toHaveCount(0)
  const banner = target.locator('[data-tutorial-control="template-done"]')
  await expect(banner).toBeVisible()
  await target.evaluate(() => {
    const ctx = window.__designer
    ctx.store().element.add('text')
  })
  await banner.click()
  await expect(workspace).toBeVisible()
  await expect(
    workspace.locator(
      '[data-component="settings-workspace__navigation"] [aria-current="page"]',
    ),
  ).toContainText('打印与分页')
  expect(await editor.evaluate((element) => element.scrollTop)).toBe(scrollTop)
  await workspace.getByRole('button', { exact: true, name: '编辑' }).click()
  await expect(workspace).toHaveCount(0)
  await banner.click()
  await expect(workspace).toBeVisible()
  expect(
    events.some((event) => event.startsWith('action:navigation.enterTemplate')),
  ).toBe(true)
  expect(
    events.some((event) => event.startsWith('action:ui.leaveDialogContext')),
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
  await page.goto('/tests/standalone.html')
  const target =
    page.frames().find((frame) => frame.url().includes('designer')) ?? page
  await target.waitForFunction(() =>
    window.__designer?.commands.has('element.openSettings'),
  )
  await target.evaluate(() => {
    const ctx = window.__designer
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
  const dialog = target.locator('[data-dialog-host][data-dialog-active="true"]')
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('[data-inspector-key="text"]')).toHaveCount(0)
  await expect(dialog.locator('[data-inspector-key="autoHeight"]')).toHaveCount(
    0,
  )
  const width = dialog.locator('[data-inspector-key="width"] input')
  await width.fill('80')
  await width.blur()
  await dialog.getByText('字体', { exact: true }).first().click()
  const size = dialog
    .locator('[data-inspector-key="fontSize"]')
    .getByRole('textbox', { exact: true, name: '字号' })
  await expect(size).toHaveValue('')
  await size.fill('32')
  await size.blur()
  await expect(size).toHaveValue('32')
  await dialog.getByRole('button', { exact: true, name: '确认' }).click()
  const values = await target.evaluate(() => {
    const store = window.__designer.store()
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

test('resizes independent and selected columns without passing width to the next column', async ({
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
      columns: ['A', 'B', 'C'].map((title) => {
        return { title, width: 40, widthMode: 'fixed' }
      }),
    })
    store.selection.set([node.id])
    store.history.reset()
    store.ui.openDialog('element')
    return node.id
  })
  const workspace = page.locator('[data-component="settings-workspace"]')
  await workspace.getByRole('button', { name: '结构与尺寸' }).click()
  const columns = workspace.locator('[data-table-column-button]')
  const handles = workspace.locator(
    '[data-test-part="table-structure__resize"]',
  )
  async function drag(handle = handles.first()) {
    const box = await boundsOf(handle)
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x - 24, y, { steps: 5 })
    await page.mouse.up()
  }
  function readWidths() {
    return page.evaluate((id) => {
      const node = window.__designer.store().element.get(id)
      const columns = node?.props.columns as { width: number }[]
      return [...columns.map((column) => column.width), node?.width ?? 0]
    }, id)
  }
  const fit = workspace.getByRole('button', { name: '适应表格宽度' })
  const grid = workspace.locator('[data-table-edit-grid]')
  const initialBox = await boundsOf(grid)
  const total = workspace.locator('[data-part="table-structure__total-width"]')
  await expect(total).toHaveText('120 mm')
  await expect(fit).toBeDisabled()
  await page.keyboard.down('Shift')
  await drag()
  await page.keyboard.up('Shift')
  const independent = await readWidths()
  expect(independent[0]).toBeLessThan(40)
  expect(independent.slice(1, 3)).toEqual([40, 40])
  expect(independent[3]).toBeCloseTo(independent[0] + 80)
  await expect(fit).toBeEnabled()
  await fit.click()
  const fitted = await readWidths()
  expect(fitted[3]).toBe(120)
  expect(fitted[0] / fitted[1]).toBeCloseTo(independent[0] / 40, 6)
  await expect(fit).toBeDisabled()
  const undo = page.getByRole('button', { exact: true, name: '撤销' })
  await undo.click()
  expect(await readWidths()).toEqual(independent)
  await expect(fit).toBeEnabled()
  await undo.click()
  expect(await readWidths()).toEqual([40, 40, 40, 120])
  await workspace.getByText('独立', { exact: true }).click()
  await expect(handles.first()).toHaveAccessibleName('独立调整当前列宽（mm）')
  await drag()
  expect(await readWidths()).toEqual(independent)
  await undo.click()
  await columns.first().click()
  await columns.last().click({ modifiers: ['ControlOrMeta'] })
  await expect(workspace.getByText('已选 2 列')).toBeVisible()
  await handles.last().scrollIntoViewIfNeeded()
  const before = await boundsOf(handles.last())
  await drag(handles.last())
  const after = await boundsOf(handles.last())
  expect(before.x - after.x).toBeCloseTo(24, 0)
  const batch = await readWidths()
  expect(batch[0]).toBeLessThan(40)
  expect(batch[1]).toBe(40)
  expect(batch[2]).toBe(batch[0])
  expect(batch[3]).toBeCloseTo(batch[0] * 2 + 40)
  await columns.last().click({ modifiers: ['Shift'] })
  await expect(workspace.getByText('已选 3 列')).toBeVisible()
  await workspace.getByRole('button', { name: '等分列宽' }).click()
  const equal = await readWidths()
  expect(equal[0]).toBeCloseTo(batch[3] / 3)
  expect(equal[3]).toBeCloseTo(batch[3])
  const input = workspace.locator('input[aria-label="统一列宽"]')
  const uniform = workspace.getByRole('button', { name: '统一列宽' })
  const batchControls = workspace.locator(
    '[data-part="table-structure__batch-width"]',
  )
  const joinedInput = batchControls.locator(
    '[data-component="split-input-frame"]',
  )
  await expect(joinedInput).toHaveAttribute('data-joined', 'true')
  await expect(
    joinedInput.getByRole('button', { name: '统一列宽' }),
  ).toBeVisible()
  await expect(uniform).toBeDisabled()
  await input.fill('0.1')
  await expect(uniform).toBeDisabled()
  await input.fill('20.5')
  await expect(uniform).toBeEnabled()
  await input.clear()
  await expect(uniform).toBeDisabled()
  await input.fill('20')
  await expect(input).toBeFocused()
  await expect(uniform).toBeEnabled()
  expect(await readWidths()).toEqual(equal)
  await uniform.click()
  expect(await readWidths()).toEqual([20, 20, 20, 60])
  await expect(total).toHaveText('60 mm')
  const reducedBox = await boundsOf(grid)
  expect(reducedBox.width).toBeLessThan(initialBox.width - 100)
  await fit.click()
  await expect(fit).toBeDisabled()
  expect(await readWidths()).toEqual([40, 40, 40, 120])
  await expect(total).toHaveText('120 mm')
  const restoredBox = await boundsOf(grid)
  expect(restoredBox.width).toBeCloseTo(initialBox.width, 0)

  await page.setViewportSize({ height: 900, width: 520 })
  const toolbar = workspace.locator('[data-part="table-structure__toolbar"]')
  const selection = toolbar.locator(
    '[data-test-part="table-structure__selection"]',
  )
  const source = toolbar.getByRole('button', { name: '从数据源配置列' })
  await expect(selection).toHaveText('已选 3 列')
  await expect
    .poll(() => toolbar.evaluate((el) => el.scrollWidth - el.clientWidth))
    .toBeGreaterThan(0)
  const controls = [
    selection,
    joinedInput,
    batchControls.getByRole('button', { name: '等分列宽' }),
    fit,
    total,
    source,
  ]
  const [first, ...rest] = await Promise.all(controls.map(boundsOf))
  let right = first.x + first.width
  for (const box of rest) {
    expect(box.y + box.height / 2).toBeCloseTo(first.y + first.height / 2, 0)
    expect(box.x).toBeGreaterThanOrEqual(right)
    right = box.x + box.width
  }
  await source.scrollIntoViewIfNeeded()
  await expect(source).toBeInViewport()
  expect(await toolbar.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0)
})
