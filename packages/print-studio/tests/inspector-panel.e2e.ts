import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'

const panel = '[data-panel-content="control"]'

async function resizeInspector(page: Page, width: number): Promise<void> {
  await page.evaluate((width) => {
    const panel = window.__designer.store().panel
    const inspector = panel.dockedColumns.find((column) =>
      column.groups.some((group) => group.panelIds.includes('control')),
    )
    if (!inspector) {
      throw new Error('Missing inspector column')
    }
    panel.resizeColumn(inspector.id, width, false)
  }, width)
}

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/standalone.html')
  await page.waitForFunction(() => Boolean(window.__designer))
  await expect(
    page.getByRole('progressbar', { exact: true, name: 'Print Studio' }),
  ).toBeHidden()
  await page.evaluate(() => window.__designer.store().document.create())
})

test('keeps the document and properties tabs independent of selection', async ({
  page,
}) => {
  const inspector = page.locator(panel)
  const properties = page.locator('[data-dock-tab="control"]')
  const document = page.locator('[data-dock-tab="document"]')
  const group = page.locator('[data-dock-group]').filter({ has: properties })
  const documentContent = page.locator('[data-panel-content="document"]')
  await expect(group.locator('[data-dock-tab="document"]')).toHaveCount(1)
  await expect(properties).toHaveAttribute('role', 'tab')
  await expect(document).toHaveAttribute('role', 'tab')
  await expect(properties).toHaveAttribute('aria-selected', 'true')
  await expect(inspector.getByText('未选中元素')).toBeVisible()
  await properties.press('ArrowRight')
  await expect(document).toBeFocused()
  await expect(documentContent.getByText('1 页', { exact: true })).toBeVisible()
  await page.evaluate(() => {
    const store = window.__designer.store()
    const node = store.element.add('text', { name: '订单编号' })
    if (!node) {
      throw new Error('Missing text element')
    }
    store.selection.set([node.id])
  })
  await expect(document).toHaveAttribute('aria-selected', 'true')
  await expect(inspector.getByText('订单编号', { exact: true })).toBeHidden()
  await document.press('Home')
  await expect(inspector.getByText('订单编号', { exact: true })).toBeVisible()
  await inspector.getByRole('button', { name: '取消选择' }).click()
  await expect(properties).toHaveAttribute('aria-selected', 'true')
  await expect(inspector.getByText('未选中元素')).toBeVisible()
})

test('centers the empty state and preserves panel rounding across themes', async ({
  page,
}) => {
  const inspector = page.locator(panel)
  const empty = inspector.locator('[data-part="inspector-empty"]')
  const properties = page.getByRole('tab', { exact: true, name: '属性' })
  const group = page.locator('[data-dock-group]').filter({ has: properties })
  await expect(empty.getByText('未选中元素')).toBeVisible()
  await expect(empty.locator('.t-alert, [role="alert"]')).toHaveCount(0)
  const geometry = await empty.evaluate((element) => {
    const { height, width } = element.getBoundingClientRect()
    const panel = element.parentElement?.getBoundingClientRect()
    const children = Array.from(element.children, (child) =>
      child.getBoundingClientRect(),
    )
    const icon = children[0]
    const hint = children.at(-1)
    if (!panel || !icon || !hint) {
      throw new Error('Missing empty-state geometry')
    }
    return {
      fillsPanel: width === panel.width && height === panel.height,
      horizontalOffset: Math.max(
        ...children.map((child) =>
          Math.abs(child.left + child.width / 2 - (panel.left + width / 2)),
        ),
      ),
      iconHeight: icon.height,
      verticalOffset: Math.abs(
        (icon.top + hint.bottom) / 2 - (panel.top + height / 2),
      ),
    }
  })
  expect(geometry.fillsPanel).toBe(true)
  expect(geometry.iconHeight).toBeGreaterThan(24)
  expect(geometry.horizontalOffset).toBeLessThan(1)
  expect(geometry.verticalOffset).toBeLessThan(1)

  await page.evaluate(() =>
    window.__designer.commands.execute('view.theme.dark'),
  )
  await expect(page.locator('html')).toHaveAttribute('theme-mode', 'dark')
  const panelRadius = await group.evaluate(
    (element) => getComputedStyle(element).borderRadius,
  )
  const tabRadius = await properties.evaluate(
    (element) => getComputedStyle(element).borderRadius,
  )
  expect(panelRadius).not.toBe('0px')
  expect(tabRadius).not.toBe('0px')
  await page.evaluate(() =>
    window.__designer.commands.execute('view.theme.light'),
  )
  await expect(page.locator('html')).toHaveAttribute('theme-mode', 'light')
  await expect(group).toHaveCSS('border-radius', panelRadius)
  await expect(properties).toHaveCSS('border-radius', tabRadius)
})

test('edits content, typography and paired transforms in the first view', async ({
  page,
}) => {
  await page.setViewportSize({ height: 900, width: 1440 })
  const id = await page.evaluate(() => {
    const store = window.__designer.store()
    store.dataSource.upsert({ key: 'orderNo', label: '订单号', type: 'string' })
    const node = store.element.add('text', { height: 20, width: 100 })
    if (!node) {
      throw new Error('Missing text element')
    }
    store.selection.set([node.id])
    return node.id
  })
  const inspector = page.locator(panel)
  const titles = inspector.locator(
    '[data-test-part="form-block__title"]:visible',
  )
  await expect(titles.nth(0)).toHaveText('文本内容')
  await expect(titles.nth(1)).toHaveText('文字样式')
  await expect(titles.nth(2)).toHaveText('位置与变换')
  const text = inspector.getByRole('textbox', { exact: true, name: '文本内容' })
  const insert = inspector.getByRole('button', { name: '插入变量' })
  await expect(insert).toBeHidden()
  await text.fill('单号：')
  await expect(insert).toBeVisible()
  await insert.click()
  const picker = page.getByRole('dialog').filter({ hasText: '订单号' })
  await expect(picker).toBeVisible()
  await picker.getByRole('button', { name: /订单号 orderNo 0/ }).click()
  await picker.getByRole('button', { name: /订单号 orderNo 文本/ }).click()
  await picker.getByRole('button', { exact: true, name: '应用' }).click()
  await expect(text).toContainText('单号：')
  await expect(text).toContainText('订单号')
  const bold = inspector.getByRole('button', { name: '加粗' })
  const italic = inspector.getByRole('button', { name: '斜体' })
  await expect(bold.locator('svg')).toBeVisible()
  await expect(italic.locator('svg')).toBeVisible()
  await italic.click()
  await expect(italic).toHaveAttribute('aria-pressed', 'true')
  await bold.click()
  await expect(bold).toHaveAttribute('aria-pressed', 'true')
  async function editNumber(key: string, value: string): Promise<void> {
    const input = inspector.locator(`[data-inspector-key="${key}"] input`)
    await input.fill(value)
    await input.press('Tab')
  }
  await inspector
    .locator('[data-inspector-key="fontSize"] [data-part="number-presets"]')
    .click()
  await page
    .locator('.t-select-option:visible')
    .getByText('16 pt', { exact: true })
    .click()
  await editNumber('lineHeight', '1.8')
  const transform = inspector.locator('[data-part="inspector-transform"]')
  const pairedKeys = await transform.evaluate((element) => {
    const rows = new Map<number, (string | undefined)[]>()
    for (const field of element.querySelectorAll<HTMLElement>(
      '[data-inspector-key]',
    )) {
      const y = Math.round(field.getBoundingClientRect().y)
      rows.set(y, [...(rows.get(y) ?? []), field.dataset.inspectorKey])
    }
    return [...rows.values()]
  })
  expect(pairedKeys).toEqual([
    ['x', 'y'],
    ['width', 'height'],
    ['rotation', 'opacity'],
  ])
  const geometry = await transform.evaluate((element) => {
    return Array.from(
      element.querySelectorAll('[data-inspector-key]'),
      (field) => {
        const { height, width, x, y } = field.getBoundingClientRect()
        return { height, width, x, y }
      },
    )
  })
  const [x, y, width, height] = geometry
  expect(width.x).toBeCloseTo(x.x, 0)
  expect(height.x).toBeCloseTo(y.x, 0)
  expect(width.width).toBeCloseTo(x.width, 0)
  expect(height.width).toBeCloseTo(y.width, 0)
  expect(width.y).toBeCloseTo(height.y, 0)
  const paneBounds = await inspector.boundingBox()
  const transformBounds = await transform.boundingBox()
  if (!paneBounds || !transformBounds) {
    throw new Error('Missing inspector geometry')
  }
  expect(transformBounds.y + transformBounds.height).toBeLessThanOrEqual(
    paneBounds.y + paneBounds.height,
  )
  await expect(
    inspector.getByRole('button', { name: '锁定宽高比' }),
  ).toHaveCount(0)
  await editNumber('width', '125')
  const opacity = transform.getByRole('slider', { name: '不透明度' })
  await opacity.press('Home')
  await expect(opacity).toHaveAttribute('aria-valuetext', '0%')
  for (let step = 0; step < 5; step++) {
    await opacity.press('PageUp')
  }
  const node = await page.evaluate(
    (id) => window.__designer.store().element.get(id),
    id,
  )
  expect(node).toMatchObject({
    height: 20,
    opacity: 0.5,
    props: {
      fontSize: 16,
      fontStyle: 'italic',
      fontWeight: '700',
      lineHeight: 1.8,
      text: '单号：{{ orderNo }}',
    },
    width: 125,
  })
  await expect(inspector.getByRole('button', { name: '更多属性' })).toHaveCount(
    0,
  )
  await expect(
    inspector.locator('[data-inspector-key="fontFamily"]'),
  ).toBeVisible()
})

test('uses point geometry for lines and offers row layout for tables', async ({
  page,
}) => {
  const inspector = page.locator(panel)
  const ids = await page.evaluate(() => {
    const store = window.__designer.store()
    const line = store.element.add('line')
    const table = store.element.add('table')
    if (!line || !table) {
      throw new Error('Missing sample elements')
    }
    store.selection.set([line.id])
    return { table: table.id }
  })
  await expect(
    inspector.locator('[data-inspector-key="strokeWidth"]'),
  ).toBeVisible()
  await expect(inspector.locator('[data-inspector-key="height"]')).toHaveCount(
    0,
  )
  await expect(
    inspector.getByRole('button', { name: '锁定宽高比' }),
  ).toHaveCount(0)
  await page.evaluate(
    (id) => window.__designer.store().selection.set([id]),
    ids.table,
  )
  await expect(
    inspector.locator('[data-inspector-key="heightMode"]'),
  ).toBeVisible()
  await expect(inspector.locator('[data-inspector-key="height"]')).toBeVisible()
})

test('matches distribution spacing controls and layer toolbar control heights', async ({
  page,
}) => {
  await page.evaluate(() => {
    const store = window.__designer.store()
    const first = store.element.add('text')
    const second = store.element.add('rect')
    if (!first || !second) {
      throw new Error('Missing sample elements')
    }
    store.selection.set([first.id, second.id])
  })
  const spacing = page
    .locator(panel)
    .locator('[data-component="form-block"]')
    .filter({
      has: page.getByText('分布间距', { exact: true }),
    })
  const layout = await spacing
    .locator('button, .t-input')
    .evaluateAll((elements) => {
      return elements.map((element) => {
        const { height, y } = element.getBoundingClientRect()
        return { height, y }
      })
    })
  expect(layout).toHaveLength(3)
  for (const bounds of layout) {
    expect(bounds.height).toBeCloseTo(layout[0].height, 0)
    expect(bounds.y).toBeCloseTo(layout[0].y, 0)
  }
  const layers = page.locator('[data-panel-content="layers"]')
  const search = layers.locator(
    '[data-component="layers-panel__search"] .t-input',
  )
  const filter = layers.locator('[data-filter-active]')
  const opacity = layers.locator(
    '[data-joined]:has([data-component="layers-panel__opacity"])',
  )
  const settings = layers
    .locator('[data-component="layers-panel__selection-actions"] > button')
    .last()
  const [searchBox, filterBox, opacityBox, settingsBox] = await Promise.all([
    search.boundingBox(),
    filter.boundingBox(),
    opacity.boundingBox(),
    settings.boundingBox(),
  ])
  if (!searchBox || !filterBox || !opacityBox || !settingsBox) {
    throw new Error('Missing layer controls')
  }
  expect(filterBox.height).toBe(searchBox.height)
  expect(filterBox.y).toBe(searchBox.y)
  expect(settingsBox.height).toBe(opacityBox.height)
  expect(settingsBox.y).toBe(opacityBox.y)
})

test('starts and resets with a collapsed pages column and two equal groups', async ({
  page,
}) => {
  const columns = page.locator('[data-dock-column]')
  const pages = columns.filter({ has: page.locator('[data-dock-tab="pages"]') })
  const main = columns.filter({
    has: page.locator('[data-dock-tab="control"]'),
  })
  async function expectDefaultLayout(): Promise<void> {
    await expect(columns).toHaveCount(2)
    await expect(pages).toHaveAttribute('data-dock-collapsed', 'true')
    await expect(pages.locator('[data-dock-tab]')).toHaveCount(1)
    const groups = main.locator('[data-dock-group]')
    await expect(groups).toHaveCount(2)
    await expect(
      groups.first().locator('[data-dock-tab="document"]'),
    ).toBeVisible()
    await expect(
      groups.last().locator('[data-dock-tab="layers"]'),
    ).toBeVisible()
    const heights = await groups.evaluateAll((elements) =>
      elements.map((element) => element.getBoundingClientRect().height),
    )
    expect(heights[0]).toBeCloseTo(heights[1], 0)
  }
  await expectDefaultLayout()
  await pages.locator('[data-component="panel-column__toggle"]').click()
  await page.reload()
  await expect(pages).toHaveAttribute('data-dock-collapsed', 'false')
  await page.evaluate(() =>
    window.__designer.commands.invoke('view.resetPanels'),
  )
  await expectDefaultLayout()
})

test('keeps typography, colors and transform fields aligned at supported widths', async ({
  page,
}) => {
  await page.evaluate(() => {
    const store = window.__designer.store()
    const node = store.element.add('text')
    if (!node) {
      throw new Error('Missing text element')
    }
    store.selection.set([node.id])
  })
  const inspector = page.locator(panel)
  await expect(inspector.getByText('清除颜色后背景透明')).toHaveCount(0)
  const inputBackground = await inspector
    .locator('[data-inspector-key="fontSize"] [data-joined]')
    .evaluate((frame) => getComputedStyle(frame).backgroundColor)
  await expect(inspector.locator('[data-inspector-key="x"]')).toHaveCSS(
    'background-color',
    inputBackground,
  )
  const controls = inspector.locator(
    '[data-inspector-key="fontSize"] [data-joined], [data-inspector-key="lineHeight"] .t-input, [aria-pressed][aria-label="加粗"], [aria-pressed][aria-label="斜体"]',
  )
  const rows = await controls.evaluateAll((elements) =>
    elements.map((element) => element.getBoundingClientRect().y),
  )
  expect(rows).toHaveLength(4)
  expect(new Set(rows).size).toBe(1)
  for (const width of [320, 240]) {
    await resizeInspector(page, width)
    const colors = inspector.locator('[data-component="field-color"]')
    await expect(colors).toHaveCount(2)
    const geometry = await colors.evaluateAll((fields) =>
      fields.map((field) => {
        const bounds = field.getBoundingClientRect()
        const buttons = [...field.querySelectorAll('button')].map((button) =>
          button.getBoundingClientRect(),
        )
        return {
          aligned: buttons.every(
            (button) =>
              button.y === buttons[0].y && button.right <= bounds.right,
          ),
          count: buttons.length,
          y: bounds.y,
        }
      }),
    )
    for (const group of geometry) {
      expect(group).toMatchObject({ aligned: true, count: 2 })
    }
    expect(geometry[0].y === geometry[1].y).toBe(width === 320)
    const rail = await inspector.locator('.t-slider__rail').boundingBox()
    expect(rail?.width).toBeGreaterThan(40)
  }
  await page.evaluate(() => window.__designer.store().ui.openDialog('element'))
  const dialog = page.getByRole('dialog', { exact: true, name: '文本' })
  const slider = dialog.getByRole('slider', { name: '不透明度' })
  await slider.press('Home')
  await expect(slider).toHaveAttribute('aria-valuetext', '0%')
  await dialog.getByText('对齐与颜色', { exact: true }).click()
  const horizontal = dialog.getByRole('group', { name: '水平对齐' })
  const vertical = dialog.getByRole('group', { name: '垂直对齐' })
  const sidebarRow = inspector.locator('[data-part="inspector-choice-row"]')
  await expect(horizontal).toBeVisible()
  await expect(vertical).toBeVisible()
  const horizontalBox = await horizontal.boundingBox()
  const verticalBox = await vertical.boundingBox()
  if (!horizontalBox || !verticalBox) {
    throw new Error('Missing alignment controls')
  }
  expect(verticalBox.x).toBeCloseTo(horizontalBox.x, 1)
  expect(verticalBox.y).toBeGreaterThan(horizontalBox.y + horizontalBox.height)
  const sidebarBounds = await sidebarRow
    .locator('[role="group"]')
    .evaluateAll((groups) =>
      groups.map((group) => group.getBoundingClientRect().y),
    )
  expect(sidebarBounds).toHaveLength(2)
  expect(sidebarBounds[0]).toBe(sidebarBounds[1])
  const color = dialog.locator('[data-inspector-key="background"] button')
  await expect(color).toHaveCount(2)
  const buttonRows = await color.evaluateAll((buttons) =>
    buttons.map((button) => button.getBoundingClientRect().y),
  )
  expect(new Set(buttonRows).size).toBe(1)
})

test('aligns the table font controls with the color columns and wraps on narrow panels', async ({
  page,
}) => {
  await page.evaluate(() => {
    const store = window.__designer.store()
    const table = store.element.add('table')
    if (!table) {
      throw new Error('Missing table')
    }
    store.selection.set([table.id])
  })
  const inspector = page.locator(panel)
  const font = inspector.locator('[data-inspector-key="fontFamily"] .t-input')
  const size = inspector.locator(
    '[data-inspector-key="fontSize"] [data-joined]',
  )
  const background = inspector.locator('[data-inspector-key="background"]')
  const color = inspector.locator('[data-inspector-key="color"]')
  await expect(
    size.locator('.t-input__suffix:not(.t-input__suffix-icon)'),
  ).toHaveText('pt')
  await expect(
    size.locator('.t-input__suffix:not(.t-input__suffix-icon)'),
  ).toHaveCSS('line-height', '12px')

  for (const width of [320, 240]) {
    await resizeInspector(page, width)
    const [fontBox, sizeBox, backgroundBox, colorBox] = await Promise.all(
      [font, size, background, color].map((control) => control.boundingBox()),
    )
    if (!fontBox || !sizeBox || !backgroundBox || !colorBox) {
      throw new Error('Missing table style controls')
    }
    expect(fontBox.x).toBeCloseTo(backgroundBox.x, 1)
    expect(sizeBox.x).toBeCloseTo(colorBox.x, 1)
    if (width === 320) {
      expect(sizeBox.y).toBeCloseTo(fontBox.y, 1)
    } else {
      expect(sizeBox.y).toBeGreaterThan(fontBox.y + fontBox.height)
    }
  }
})

test('uses matching pt input widths and floats the variable button at the caret', async ({
  page,
}) => {
  await page.evaluate(() => {
    const store = window.__designer.store()
    const node = store.element.add('text')
    if (!node) {
      throw new Error('Missing text element')
    }
    store.selection.set([node.id])
    store.ui.openDialog('element')
  })
  const dialog = page.getByRole('dialog')
  const tabs = dialog.locator('[data-dialog-tab]')
  await tabs.getByText('文本', { exact: true }).click()
  const field = dialog.locator('[data-component="variable-text"]:visible')
  const editor = field.getByRole('textbox')
  const insert = field.getByRole('button', { name: '插入变量' })
  await editor.fill('abcde')
  await editor.press('Home')
  await expect(insert).toBeVisible()
  await expect
    .poll(async () => {
      const frame = await field.boundingBox()
      const input = await editor.boundingBox()
      return (frame?.width ?? 0) - (input?.width ?? 0)
    })
    .toBeLessThan(3)
  const start = await insert.boundingBox()
  await editor.press('End')
  await expect
    .poll(async () => (await insert.boundingBox())?.x ?? 0)
    .toBeGreaterThan((start?.x ?? Infinity) + 10)
  await editor.press('ArrowLeft')
  await editor.press('ArrowLeft')
  await editor.press('Tab')
  await expect(insert).toBeFocused()
  await insert.press('Shift+Tab')
  await expect(editor).toBeFocused()
  await editor.press('Tab')
  await expect(insert).toBeFocused()
  await insert.press('Enter')
  const picker = page.locator('[data-test-part="binding-picker"]')
  await expect(picker).toBeVisible()
  await picker.getByRole('button', { name: '当前页码' }).click()
  await picker.getByRole('button', { name: '应用' }).click()
  await expect(editor).toHaveText('abc当前页码de')
  await tabs.getByText('字体', { exact: true }).click()
  const widths = await dialog
    .locator(
      '[data-inspector-key="fontSize"] [data-joined]:visible, [data-inspector-key="letterSpacing"] .t-input-number:visible',
    )
    .evaluateAll((inputs) =>
      inputs.map((input) => input.getBoundingClientRect().width),
    )
  expect(widths).toHaveLength(2)
  expect(widths[0]).toBeCloseTo(widths[1], 1)
})

test('keeps an image source and its binding action inside one input frame', async ({
  page,
}) => {
  await page.evaluate(() => {
    const store = window.__designer.store()
    const image = store.element.add('image')
    if (!image) {
      throw new Error('Missing image element')
    }
    store.selection.set([image.id])
  })
  const source = page.locator('[data-inspector-key="src"]:visible')
  const frame = source.locator(
    '[data-component="split-input-frame"][data-joined]',
  )
  const input = frame.getByRole('textbox')
  const trigger = frame.getByRole('button', { name: '绑定数据字段' })
  const append = frame.locator('[data-component="split-input-frame__append"]')
  await expect(input).toBeVisible()
  await expect(frame).toHaveCSS('border-left-width', '1px')
  await expect(frame.locator('.t-input')).toHaveCSS('border-right-width', '0px')
  await expect(append).toHaveCSS('border-left-width', '1px')
  const geometry = await frame.evaluate((element) => {
    const left = element.querySelector('.t-input')?.getBoundingClientRect()
    const right = element
      .querySelector('[data-component="split-input-frame__append"]')
      ?.getBoundingClientRect()
    if (!left || !right) {
      throw new Error('Missing split input segments')
    }
    return {
      gap: right.left - left.right,
      verticalOffset:
        Math.abs(left.top - right.top) + Math.abs(left.bottom - right.bottom),
    }
  })
  expect(geometry.gap).toBeCloseTo(0)
  expect(geometry.verticalOffset).toBeCloseTo(0)
  await input.focus()
  await input.press('Tab')
  await expect(trigger).toBeFocused()
  await trigger.press('Enter')
  await expect(page.locator('[data-test-part="binding-picker"]')).toBeVisible()
})

test('keeps both split number fields framed on hover, focus and open', async ({
  page,
}) => {
  await page.evaluate(async () => {
    const ctx = window.__designer
    const store = ctx.store()
    const node = store.element.add('text')
    if (!node) {
      throw new Error('Missing text element')
    }
    store.selection.set([node.id])
    await ctx.commands.execute('view.theme.dark')
  })
  const fontSize = page.locator('[data-tool-option="fontSize"] [data-joined]')
  const opacity = page.locator('[data-panel-content="layers"] [data-joined]')
  const presets = fontSize.getByRole('textbox', { name: '预设值' })
  const sliderButton = opacity.getByRole('button', { name: '调节不透明度' })
  const options = page.locator('.t-select-option:visible')
  const slider = page.locator('[data-component="layers-panel__opacity-popup"]')

  async function measureFrame(frame: Locator) {
    const trigger = frame.locator(
      '[data-component="split-input-frame__append"]',
    )
    await expect(frame).toHaveCSS('border', /^1px solid rgb/)
    await expect(trigger).toHaveCSS('border-inline-start', /^1px solid rgb/)
    const value = frame.locator('.t-input-number .t-input')
    await expect(value).toHaveCSS('border-width', '0px')
    await expect(value).toHaveCSS('box-shadow', 'none')
    return await frame.evaluate((element) => {
      const bounds = element.getBoundingClientRect()
      const trigger = element
        .querySelector('[data-component="split-input-frame__append"]')
        ?.getBoundingClientRect()
      if (!trigger) {
        throw new Error('Missing split number trigger')
      }
      return {
        height: bounds.height,
        inset: [
          trigger.y - bounds.y,
          bounds.right - trigger.right,
          bounds.bottom - trigger.bottom,
        ],
        radius: getComputedStyle(element).borderRadius,
        triggerWidth: trigger.width,
      }
    })
  }

  const initial = await measureFrame(fontSize)
  expect(initial.inset).toEqual([1, 1, 1])
  expect(await measureFrame(opacity)).toEqual(initial)
  for (const { frame, key, popup, trigger } of [
    {
      frame: fontSize,
      key: 'ArrowDown',
      popup: options.first(),
      trigger: presets,
    },
    { frame: opacity, key: 'Enter', popup: slider, trigger: sliderButton },
  ]) {
    await frame.locator('[data-component="split-input-frame__append"]').hover()
    expect(await measureFrame(frame)).toEqual(initial)
    await trigger.focus()
    expect(await measureFrame(frame)).toEqual(initial)
    await trigger.press(key)
    await expect(popup).toBeVisible()
    await expect(frame).toHaveAttribute('data-expanded', 'true')
    expect(await measureFrame(frame)).toEqual(initial)
    await trigger.press('Escape')
    await expect(popup).toBeHidden()
    await expect(frame).not.toHaveAttribute('data-expanded', 'true')
  }
})

test('shows recognizable tool option values with tooltips and keeps labels for mixed values', async ({
  page,
}) => {
  const ids = await page.evaluate(() => {
    const store = window.__designer.store()
    const a = store.element.add('text')
    const b = store.element.add('text', {
      props: { fontFamily: 'Arial', fontWeight: '700' },
    })
    if (!a || !b) {
      throw new Error('Missing text elements')
    }
    store.selection.set([a.id])
    return [a.id, b.id]
  })
  const bar = page.locator('[data-test-part="options-bar"]')
  for (const [key, label, value] of [
    ['fontFamily', '字体', '微软雅黑'],
    ['fontWeight', '字重', '常规 400'],
  ]) {
    const control = bar.locator(`[data-tool-option="${key}"]`)
    const input = control.getByRole('textbox', { name: label })
    await expect(input).toHaveValue(value)
    await expect(control.getByText(label, { exact: true })).toHaveCount(0)
    await input.hover()
    const tip = page.locator('.t-tooltip').getByText(label, { exact: true })
    await expect(tip).toBeVisible()
  }
  const fontSize = bar.locator('[data-tool-option="fontSize"]')
  const input = fontSize.getByRole('textbox', { name: '字号' })
  await expect(fontSize.getByText('字号', { exact: true })).toHaveCount(0)
  const presets = fontSize.locator('[data-part="number-presets"]')
  const arrowFits = await presets.evaluate((element) => {
    const trigger = element.getBoundingClientRect()
    const arrow = element.querySelector('svg')?.getBoundingClientRect()
    return Boolean(
      arrow &&
      arrow.width > 0 &&
      arrow.left >= trigger.left &&
      arrow.right <= trigger.right,
    )
  })
  expect(arrowFits).toBe(true)
  await presets.getByRole('textbox', { name: '预设值' }).press('ArrowDown')
  const presetOptions = page.locator('.t-select-option:visible > span')
  await expect(presetOptions.getByText('120 pt', { exact: true })).toBeVisible()
  const presetMenu = page.locator(
    '.t-select__dropdown:visible .t-popup__content',
  )
  const controlWidth = await fontSize
    .locator('[data-joined]')
    .evaluate((control) => control.getBoundingClientRect().width)
  await expect
    .poll(() =>
      presetMenu.evaluate((menu) => menu.getBoundingClientRect().width),
    )
    .toBeGreaterThanOrEqual(controlWidth)
  await expect
    .poll(
      () => {
        return presetOptions.evaluateAll((options) => {
          return options
            .filter((option) => option.scrollWidth > option.clientWidth)
            .map((option) => option.textContent)
        })
      },
      { timeout: 2000 },
    )
    .toEqual([])
  await presetOptions.getByText('18 pt', { exact: true }).click()
  await expect(input).toHaveValue('18')
  await input.fill('17.5')
  await input.press('Enter')
  await expect(input).toHaveValue('17.5')
  await input.fill('301')
  await input.blur()
  await expect(input).toHaveValue('17.5')
  await expect(fontSize.getByRole('alert')).toBeVisible()
  const storedFontSize = await page.evaluate((id) => {
    return window.__designer.store().element.get(id)?.props.fontSize
  }, ids[0])
  expect(storedFontSize).toBe(17.5)

  await page.evaluate((ids) => {
    window.__designer.store().selection.set(ids)
  }, ids)
  await expect(
    bar.locator('[data-tool-option="fontFamily"]').getByText('字体'),
  ).toBeVisible()
  await expect(
    bar.locator('[data-tool-option="fontWeight"]').getByText('字重'),
  ).toBeVisible()
})
