import type { Locator } from '@playwright/test'

import { expect, test } from '@playwright/test'

test('column workspace fits three header lines and wraps quick settings', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  await page.waitForFunction(() => Boolean(window.__designer))
  await page.evaluate(() => {
    const store = window.__designer.store()
    const node = store.element.add('table', { width: 150 })
    if (!node) {
      throw new Error('Missing table')
    }
    store.element.updateProps(node.id, {
      columns: [
        { title: '标题', width: 40 },
        { title: '备注', width: 60 },
      ],
    })
    store.selection.set([node.id])
    store.ui.openDialog('element')
  })
  const workspace = page.locator('[data-component="settings-workspace"]')
  await workspace
    .getByRole('button', { exact: true, name: '结构与尺寸' })
    .click()
  const columns = workspace.locator('[data-card="columns"]')
  const table = columns.locator('[data-component="table-structure__table"]')
  const editor = table
    .locator('[data-header-row="0"][data-header-col="0"]')
    .getByRole('textbox')
  const field = editor.locator('..')
  const insert = field.getByRole('button', { name: '插入变量' })
  const one = await bounds(editor)
  await editor.fill('标题')
  await editor.press('End')
  await editor.press('Enter')
  await editor.press('A')
  const two = await bounds(editor)
  await editor.press('Enter')
  await editor.press('B')
  const three = await bounds(editor)
  await editor.press('Enter')
  await editor.press('C')
  const four = await bounds(editor)
  expect(two.height).toBeGreaterThan(one.height)
  expect(three.height - two.height).toBeCloseTo(two.height - one.height)
  expect(four.height).toBeCloseTo(three.height)
  await expect
    .poll(() =>
      editor.evaluate((element) => element.scrollHeight - element.clientHeight),
    )
    .toBeGreaterThan(0)
  await editor.evaluate((element) => {
    element.scrollTop = element.scrollHeight
  })
  await expect(insert).toBeVisible()

  const last = table
    .locator('[data-component="table-structure__column"]')
    .last()
  const grip = last.locator('[data-test-part="table-structure__resize"] svg')
  const menu = last.getByRole('button', { name: /第 2 列.*操作/ })
  const [gripBox, menuBox, lastBox] = await Promise.all([
    bounds(grip),
    bounds(menu),
    bounds(last),
  ])
  expect(gripBox.y + gripBox.height / 2).toBeCloseTo(
    menuBox.y + menuBox.height / 2,
    0,
  )
  expect(gripBox.x + gripBox.width).toBeLessThanOrEqual(
    lastBox.x + lastBox.width + 1,
  )
  const viewport = columns.locator(
    '[data-test-part="table-structure__viewport"]',
  )
  await expect
    .poll(() =>
      viewport.evaluate(
        (element) =>
          element.getBoundingClientRect().right -
          (element.querySelector('table')?.getBoundingClientRect().right ?? 0),
      ),
    )
    .toBeLessThan(2)

  const quick = columns.locator('[data-part="table-column-quick"]')
  const title = quick.locator('[data-part="field-table__column-title"]')
  const width = quick.locator('[data-part="field-table__width-field"]')
  const ordinal = quick.getByRole('switch', { name: '序号列' })
  await expect(ordinal).toBeVisible()
  expect((await bounds(title)).y).toBeGreaterThan((await bounds(ordinal)).y)
  await quick
    .locator('[data-component="field-table__configuration"]')
    .evaluate((element) => {
      element.style.width = '260px'
    })
  expect((await bounds(width)).x).toBeCloseTo((await bounds(title)).x)
  expect((await bounds(width)).y).toBeGreaterThan((await bounds(title)).y)
  await quick.getByRole('button', { name: '删除列' }).click()
  await expect(table.locator('[data-table-column-button]')).toHaveCount(1)
})

test('table settings: flat cards, quick edits, preview modes and draft history', async ({
  page,
}, testInfo) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/tests/standalone.html')
  await page.waitForFunction(() => Boolean(window.__designer))
  await expect(page.locator('[data-startup-loading]')).toBeHidden()
  const id = await page.evaluate(() => {
    const store = window.__designer.store()
    const node = store.element.add('table', {
      name: '收据主体',
      opacity: 0.8,
      width: 175,
    })
    if (!node) {
      throw new Error('Missing table')
    }
    store.element.updateProps(node.id, {
      columns: [
        { title: '项目', width: 42 },
        { title: '内容', width: 58 },
      ],
      rows: [
        ['交款单位', '华信机械制造'],
        ['备注', ''],
      ],
    })
    store.selection.set([node.id])
    store.ui.openDialog('element')
    return node.id
  })
  const workspace = page.locator('[data-component="settings-workspace"]')
  const dialog = page.getByRole('dialog').filter({ has: workspace })
  const nav = workspace.getByRole('complementary', { name: '元素设置' })
  const search = dialog.getByRole('searchbox', { name: '搜索设置名称' })
  const canvas = workspace.locator(
    '[data-component="settings-workspace__canvas"]',
  )
  const paper = workspace.locator(
    '[data-test-part="settings-workspace__paper"]',
  )
  await expect(nav.getByRole('button')).toHaveText([
    '基础与布局',
    '结构与尺寸',
    '外观样式',
    '打印与分页',
  ])
  await expect(
    workspace.locator('[data-component="settings-workspace__secondary"]'),
  ).toHaveCount(0)
  await expect(paper).toContainText('华信机械制造')
  await expect(canvas).toHaveAttribute('data-fit', 'true')
  await expect
    .poll(async () => {
      const bounds = await canvas.boundingBox()
      const fitted = await paper.boundingBox()
      return (bounds?.width ?? 0) - (fitted?.width ?? Infinity)
    })
    .toBeGreaterThan(0)
  const opacity = workspace.getByRole('slider', { name: '不透明度' })
  await expect(opacity).toHaveAttribute('aria-valuetext', '80%')
  await expectSliderAlignment(opacity, '80%')
  await page.screenshot({ path: testInfo.outputPath('basics.png') })
  const getGeometry = () =>
    page.evaluate((nodeId) => {
      const node = window.__designer.store().element.get(nodeId)
      return node
        ? { height: node.height, opacity: node.opacity, width: node.width }
        : undefined
    }, id)
  const initial = await getGeometry()
  await workspace.getByRole('button', { name: /适应画布宽度/ }).click()
  const fittedGeometry = await getGeometry()
  expect(fittedGeometry?.width).toBe(210)
  if (!initial || !fittedGeometry) {
    throw new Error('Missing table geometry')
  }
  expect(fittedGeometry.height).toBe(initial.height)
  await opacity.focus()
  await opacity.press('Home')
  await expect(opacity).toHaveAttribute('aria-valuetext', '0%')
  await expect(paper).toHaveCSS('opacity', '0')
  await opacity.press('End')
  await nav.getByRole('button', { name: '结构与尺寸' }).click()
  await nav.getByRole('button', { name: '基础与布局' }).click()
  await expect(
    workspace.getByRole('button', { name: '锁定宽高比' }),
  ).toHaveCount(0)
  await workspace.getByText('显示“无”', { exact: true }).click()
  await expect(paper.locator('[data-settings-empty]')).toHaveText('无')
  await expect(canvas).toHaveAttribute('data-highlight', 'empty')
  await workspace.getByText('结构线框', { exact: true }).click()
  await expect(canvas).toHaveAttribute('data-preview-mode', 'wireframe')
  await expect(paper).not.toContainText('华信机械制造')
  await workspace.getByText('示例数据', { exact: true }).click()

  await search.fill('三线表')
  const threeLine = workspace.getByRole('button', {
    exact: true,
    name: '三线表',
  })
  await threeLine.click()
  await expect(threeLine).toHaveAttribute('aria-pressed', 'true')
  await expect(
    paper.locator('tbody tr').first().locator('td').first(),
  ).toHaveCSS('border-bottom-style', 'none')
  await expect(paper.locator('thead th').first()).toHaveCSS(
    'border-bottom-style',
    'solid',
  )
  await dialog.getByRole('button', { exact: true, name: '撤销' }).click()
  await expect(threeLine).toHaveAttribute('aria-pressed', 'false')
  await dialog.getByRole('button', { exact: true, name: '重做' }).click()
  await expect(threeLine).toHaveAttribute('aria-pressed', 'true')
  await nav.getByRole('button', { name: '外观样式' }).click()
  await page.screenshot({ path: testInfo.outputPath('appearance.png') })
  await nav.getByRole('button', { name: '结构与尺寸' }).click()
  const ratio = workspace.getByRole('slider', { name: '首列宽度占比' })
  await expect(ratio).toHaveAttribute('aria-valuetext', '42% : 58%')
  await expectSliderAlignment(ratio, '42% : 58%')
  const rail = ratio.locator('.t-slider__rail')
  const initialRail = await bounds(rail)
  await ratio.press('Home')
  await expect(ratio).toHaveAttribute('aria-valuetext', '1% : 99%')
  const atMinimum = await bounds(rail)
  expect(atMinimum.x).toBeCloseTo(initialRail.x, 0)
  expect(atMinimum.width).toBeCloseTo(initialRail.width, 0)
  await rail.click()
  await expect(ratio).toHaveAttribute('aria-valuetext', '50% : 50%')
  await dialog.getByRole('button', { exact: true, name: '撤销' }).click()
  await expect(ratio).toHaveAttribute('aria-valuetext', '1% : 99%')
  const columnsHeader = workspace.locator(
    '[data-card="columns"] > [data-component="form-block__header"]',
  )
  await expect(
    columnsHeader.getByRole('switch', { exact: true, name: '汇总行' }),
  ).toBeVisible()
  await columnsHeader.getByRole('switch', { exact: true, name: '表头' }).click()
  await expect(paper.locator('thead')).toHaveCount(0)
  await nav.getByRole('button', { name: '打印与分页' }).click()
  await expect(workspace.getByText(/跨页续排以整行为单位/)).toBeVisible()
  await dialog
    .getByRole('button', { exact: true, name: '恢复默认设置' })
    .click()
  await expect(paper.locator('thead')).toHaveCount(1)
  await expect(paper).toContainText('华信机械制造')
  await dialog.getByRole('button', { exact: true, name: '取消' }).click()
  const saved = await page.evaluate(
    (nodeId) => window.__designer.store().element.get(nodeId),
    id,
  )
  expect(saved?.opacity).toBe(0.8)
  expect(saved?.props.nullText).toBe('')
  expect(errors).toEqual([])
})

async function bounds(locator: Locator) {
  const box = await locator.boundingBox()
  if (!box) {
    throw new Error('Missing control bounds')
  }
  return box
}

async function expectSliderAlignment(
  slider: Locator,
  value: string,
): Promise<void> {
  await expect(slider).toHaveClass(/\bt-slider\b/)
  const row = slider.locator(
    'xpath=ancestor::*[@data-part="settings-workspace__range"]',
  )
  await expect(row.locator('output')).toHaveText(value)
  const alignment = await row.evaluate((element) => {
    const rail = element
      .querySelector('.t-slider__rail')
      ?.getBoundingClientRect()
    const output = element.querySelector('output')?.getBoundingClientRect()
    if (!rail || !output) {
      throw new Error('Missing slider rail or value')
    }
    return {
      gap: output.left - rail.right,
      verticalOffset: rail.y + rail.height / 2 - (output.y + output.height / 2),
    }
  })
  expect(alignment.verticalOffset).toBeCloseTo(0, 0)
  expect(alignment.gap).toBeGreaterThan(0)
}

test('table settings keep flat surfaces, related controls and readable density across widths', async ({
  page,
}, testInfo) => {
  await page.goto('/tests/standalone.html')
  await page.waitForFunction(() => Boolean(window.__designer))
  await expect(page.locator('[data-startup-loading]')).toBeHidden()
  await page.evaluate(() => {
    const store = window.__designer.store()
    const node = store.element.add('table', { name: '收款明细表' })
    if (!node) {
      throw new Error('Missing table')
    }
    store.element.updateProps(node.id, {
      pagination: {
        ...(node.props.pagination as object),
        crossPage: true,
        fixedRows: true,
        rowsPerPage: 12,
      },
    })
    store.selection.set([node.id])
    store.ui.openDialog('element')
  })
  const work = page.locator('[data-component="settings-workspace"]')
  const dialog = page.getByRole('dialog').filter({ has: work })
  const nav = work.getByRole('complementary', { name: '元素设置' })
  const choose = (name: string) =>
    nav.getByRole('button', { exact: true, name }).click()
  const surface = work.locator('[data-card="transform"]')
  const width = surface.locator('[data-inspector-key="width"] input')
  const height = surface.locator('[data-inspector-key="height"] input')
  const badge = dialog.locator('[data-part="settings-dialog__symbol"]')
  const tag = dialog.locator('[data-part="settings-dialog__tag"]')
  await width.click({ trial: true })
  await expect(badge.locator('svg')).toBeVisible()
  const icon = await bounds(badge.locator('svg'))
  const frame = await bounds(badge)
  expect(icon.x + icon.width / 2).toBeCloseTo(frame.x + frame.width / 2, 0)
  expect(icon.y + icon.height / 2).toBeCloseTo(frame.y + frame.height / 2, 0)
  const tagFont = await tag.evaluate((el) => getComputedStyle(el).fontSize)
  const tip = work.locator('[data-part="settings-workspace__tip"]')
  await expect(tip).toHaveCSS('font-size', tagFont)
  expect(parseFloat(tagFont)).toBeGreaterThan(10)
  await expect
    .poll(() =>
      tip.evaluate((el) => {
        const [icon, text] = Array.from(el.children)
        return Math.abs(
          icon.getBoundingClientRect().y - text.getBoundingClientRect().y,
        )
      }),
    )
    .toBeLessThan(1)

  const widthBox = await bounds(width)
  const heightBox = await bounds(height)
  const xBox = await bounds(surface.locator('[data-inspector-key="x"] input'))
  const yBox = await bounds(surface.locator('[data-inspector-key="y"] input'))
  expect(widthBox.x).toBeCloseTo(xBox.x, 0)
  expect(heightBox.x).toBeCloseTo(yBox.x, 0)
  expect(widthBox.width).toBeCloseTo(xBox.width, 0)
  expect(heightBox.width).toBeCloseTo(yBox.width, 0)
  expect(widthBox.y).toBeCloseTo(heightBox.y, 0)
  expect(
    (await bounds(surface.getByRole('button', { name: /适应画布宽度/ }))).x,
  ).toBeGreaterThan(heightBox.x)
  const edge = await surface.evaluate((el) => getComputedStyle(el).borderColor)
  await surface.hover()
  await expect(surface).toHaveCSS('box-shadow', 'none')
  await expect(surface).toHaveCSS('border-color', edge)
  await width.focus()
  await expect(
    work.locator('[data-component="settings-workspace__canvas"]'),
  ).toHaveAttribute('data-highlight', 'table')
  const sourceMode = work
    .locator('[data-part="table-data-source__mode"] .t-radio-button')
    .first()
  const previewMode = work
    .locator('[data-part="settings-workspace__preview-mode"] .t-radio-button')
    .first()
  await expect(previewMode).toHaveCSS(
    'height',
    await sourceMode.evaluate((el) => getComputedStyle(el).height),
  )
  await expect(previewMode).toHaveCSS(
    'font-size',
    await sourceMode.evaluate((el) => getComputedStyle(el).fontSize),
  )

  await choose('结构与尺寸')
  const sizeCard = work.locator('[data-card="size"]')
  await expect(
    sizeCard.locator('[data-inspector-key="heightMode"]'),
  ).toBeVisible()
  await expect(
    sizeCard.locator('[data-inspector-key="minRowHeightMm"]'),
  ).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('structure.png') })
  await choose('打印与分页')
  const printCard = work.locator('[data-card="pagination"]')
  await expect(
    printCard.locator('[data-inspector-key="pagination.fixedRows"]'),
  ).toBeVisible()
  await expect(
    printCard.locator('[data-inspector-key="pagination.rowsPerPage"]'),
  ).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('pagination.png') })

  await choose('外观样式')
  const borderCard = work.locator('[data-settings-section="背景与边框"]')
  const labels = borderCard.locator('.t-form__label:visible')
  await expect(labels).toHaveText([
    '表格背景',
    '快捷边框预设',
    '边线范围',
    '线型',
    '粗细',
    '颜色',
  ])
  const labelStyles = await labels.evaluateAll((labels) => {
    return labels.map((label) => {
      const style = getComputedStyle(label)
      return {
        fontSize: style.fontSize,
        fontWeight: style.fontWeight,
        paddingBottom: style.paddingBottom,
        top: label.classList.contains('t-form__label--top'),
      }
    })
  })
  expect(labelStyles[0]?.top).toBe(true)
  for (const labelStyle of labelStyles) {
    expect(labelStyle).toEqual(labelStyles[0])
  }
  const presets = work.locator('[data-part="field-borders__preset"]')
  expect((await bounds(presets.first())).width).toBeLessThan(
    (await bounds(work.locator('[data-component="field-borders"]').first()))
      .width / 2,
  )
  const more = work.locator('[data-part="field-borders__more-modes"]')
  await expect(more).toContainText('更多线条模式')
  const modeLabel = more.locator('[data-part="field-borders__mode-label"]')
  const modeIcon = more.locator('svg').last()
  const labelBox = await bounds(modeLabel)
  const iconBox = await bounds(modeIcon)
  expect(
    Math.abs(
      labelBox.y + labelBox.height / 2 - (iconBox.y + iconBox.height / 2),
    ),
  ).toBeLessThan(2)
  const scope = work.locator('[data-part="field-borders__group"]').first()
  const scopeBefore = await bounds(scope)
  const controlBefore = await bounds(more)
  const previousPreset = await bounds(presets.last())
  expect(controlBefore.y).toBeCloseTo(previousPreset.y, 0)
  expect(controlBefore.x).toBeGreaterThanOrEqual(
    previousPreset.x + previousPreset.width,
  )
  expect(controlBefore.width).toBeLessThan(labelBox.width + iconBox.width + 40)
  await more.click()
  const vertical = page
    .locator('.t-select-option:visible')
    .getByText('仅竖线', { exact: true })
  await expect(vertical).toBeVisible()
  expect(await bounds(more)).toEqual(controlBefore)
  expect(await bounds(scope)).toEqual(scopeBefore)
  await vertical.click()
  await expect(vertical).toBeHidden()
  await expect(more).toHaveAttribute('title', '仅竖线')
  expect(await bounds(more)).toEqual(controlBefore)
  expect(await bounds(scope)).toEqual(scopeBefore)

  await page.setViewportSize({ height: 900, width: 700 })
  await choose('基础与布局')
  const name = dialog.getByPlaceholder('在图层面板中显示的名称')
  await name.fill('需要在较窄工作区仍能看清类型标签的超长收款明细表名称')
  const tagBox = await bounds(tag)
  const search = dialog.getByRole('searchbox', { name: '搜索设置名称' })
  expect((await bounds(search)).y).toBeGreaterThan(tagBox.y + tagBox.height)
  await expect(tag).toHaveCSS('font-size', tagFont)
  await expect(previewMode).toBeVisible()
  await expect
    .poll(() => work.evaluate((el) => el.scrollWidth - el.clientWidth))
    .toBeLessThanOrEqual(1)
  await page.evaluate(async () => {
    await window.__designer.commands.execute('view.theme.dark')
  })
  await expect(page.locator('html')).toHaveAttribute('theme-mode', 'dark')
  await expect(page.locator('html')).not.toHaveAttribute(
    'data-theme-transition',
    'active',
  )
  await expectSliderAlignment(
    surface.getByRole('slider', { name: '不透明度' }),
    '100%',
  )
  await page.screenshot({ path: testInfo.outputPath('narrow-dark.png') })
})

test('edits uniform, paired and individual padding without restyling the grid', async ({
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
    store.selection.set([node.id])
    store.ui.openDialog('element')
    return node.id
  })
  const readPadding = () =>
    page.evaluate(
      (id) => window.__designer.store().element.get(id)?.props.padding,
      id,
    )
  await page.getByRole('button', { exact: true, name: '结构与尺寸' }).click()
  const field = page.locator(
    '[data-card="size"] [data-inspector-key="padding"]',
  )
  const cell = page.getByRole('gridcell', { exact: true, name: 'A1' })
  const initialCell = await bounds(cell)
  async function setPadding(name: string, value: string): Promise<void> {
    const input = field.getByRole('textbox', { exact: true, name })
    await input.fill(value)
    await input.press('Enter')
  }
  await setPadding('单元格内边距', '2')
  await expect.poll(readPadding).toBe(2)
  await field.getByText('上下 / 左右').click()
  await expect.poll(readPadding).toEqual([2, 2])
  await setPadding('左右', '3')
  await field.getByText('四边').click()
  await expect.poll(readPadding).toEqual([2, 3, 2, 3])
  await setPadding('下', '0')
  await setPadding('左', '4.5')
  await expect.poll(readPadding).toEqual([2, 3, 0, 4.5])
  await expect(
    page
      .locator('[data-test-part="settings-workspace__paper"] tbody td')
      .first(),
  ).toHaveCSS('padding-bottom', '0px')
  const updatedCell = await bounds(cell)
  expect(updatedCell.height).toBeCloseTo(initialCell.height, 1)
  await field.getByText('统一', { exact: true }).click()
  await expect.poll(readPadding).toBe(2)
  await page.getByRole('button', { exact: true, name: '撤销' }).click()
  await expect.poll(readPadding).toEqual([2, 3, 0, 4.5])
  await expect(
    field.getByRole('textbox', { exact: true, name: '左' }),
  ).toHaveValue('4.5')
})

test('cycles columns and edits dynamic merge rules through the visual controls', async ({
  page,
}, testInfo) => {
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
      columns: Array.from({ length: 16 }, (_, index) => ({
        title: `字段 ${index + 1}`,
        width: 1,
      })),
      headerHeightMm: 8,
      headerHeightMode: 'fixed',
    })
    store.selection.set([node.id])
    store.ui.openDialog('element')
  })

  const work = page.locator('[data-component="settings-workspace"]')
  await work.getByRole('button', { exact: true, name: '结构与尺寸' }).click()
  const columns = work.locator('[data-card="columns"]')
  const header = columns.locator(
    ':scope > [data-component="form-block__header"]',
  )
  const size = work.locator('[data-card="size"]')
  const mode = size.locator('[data-inspector-key="headerHeightMode"]')
  const height = size.locator('[data-inspector-key="headerHeightMm"]')
  await expect(size.getByText('行与单元格尺寸')).toBeVisible()
  const heightMode = size.locator('[data-inspector-key="heightMode"]')
  const heightInput = heightMode.getByRole('textbox')
  await expect(heightInput).toHaveValue('自动')
  await heightInput.click()
  await expect(page.locator('.t-select-option:visible')).toHaveText([
    '自动',
    '固定',
  ])
  await size.getByText('行与单元格尺寸').click()
  await expect(mode).toBeVisible()
  await expect(height).toBeVisible()
  await expect(work.locator('[data-card="header-height"]')).toHaveCount(0)
  const headerSwitch = header.getByRole('switch', { exact: true, name: '表头' })
  const summarySwitch = header.getByRole('switch', {
    exact: true,
    name: '汇总行',
  })
  await expect(headerSwitch).toBeChecked()
  await expect(summarySwitch).not.toBeChecked()
  const [headerBox, summaryBox, titleBox, cardBox] = await Promise.all([
    bounds(header.getByText('表头', { exact: true })),
    bounds(header.getByText('汇总行', { exact: true })),
    bounds(header.getByText('行与列', { exact: true })),
    bounds(header),
  ])
  expect(headerBox.x).toBeGreaterThan(titleBox.x + titleBox.width)
  expect(summaryBox.x).toBeGreaterThan(headerBox.x + headerBox.width)
  expect(summaryBox.x + summaryBox.width).toBeLessThan(
    cardBox.x + cardBox.width,
  )
  expect(summaryBox.y).toBeCloseTo(headerBox.y, 0)
  await headerSwitch.click()
  await expect(mode).toHaveCount(0)
  await expect(height).toHaveCount(0)
  await headerSwitch.click()
  await expect(height).toBeVisible()

  const quick = columns.locator('[data-part="table-column-quick"]')
  const first = columns.locator('[data-table-column-button="0"]')
  const last = columns.locator('[data-table-column-button="15"]')
  const viewport = columns.locator(
    '[data-test-part="table-structure__viewport"]',
  )
  await expect(first).toHaveAttribute('aria-pressed', 'true')
  await quick.getByRole('button', { exact: true, name: '上一列' }).click()
  await expect(last).toHaveAttribute('aria-pressed', 'true')
  await expect(quick.getByText('第 16 列 · 字段 16')).toBeVisible()
  await expect
    .poll(() => viewport.evaluate((element) => element.scrollLeft))
    .toBeGreaterThan(0)
  await quick.getByRole('button', { exact: true, name: '下一列' }).click()
  await expect(first).toHaveAttribute('aria-pressed', 'true')
  await expect(quick.getByText('第 1 列 · 字段 1')).toBeVisible()
  await expect
    .poll(() => viewport.evaluate((element) => element.scrollLeft))
    .toBeLessThan(2)

  const merge = work.locator('[data-settings-section="动态合并规则"]')
  const empty = merge.locator('[data-part="merge-rules-empty"]')
  const rules = merge.locator('[data-component="field-table__merge-rules"]')
  const help = page.getByText('仅纵向合并相邻数据行', { exact: false })
  await expect(rules).toHaveCount(0)
  await expect(empty).toBeVisible()
  expect((await bounds(empty)).height).toBeLessThan(50)
  await expect(help).toBeHidden()
  await merge.getByRole('button', { name: '规则说明' }).click()
  await expect(help).toBeVisible()
  await merge.getByRole('button', { name: '规则说明' }).click()
  await empty.getByRole('button', { name: '添加第一条规则' }).click()
  const firstRule = rules
    .locator('[data-test-part="field-table__merge-rule"]')
    .first()
  await expect(
    firstRule.getByRole('button', { name: /规则 1.*字段 1/ }),
  ).toBeVisible()
  const select = firstRule.locator('.t-select').first()
  await select.click()
  await page
    .locator('.t-select-option:visible')
    .getByText('第 2 列 · 字段 2', { exact: true })
    .click()
  await firstRule.getByRole('button', { name: '按指定分组字段' }).click()
  const field = firstRule.getByPlaceholder('字段路径，多个字段用逗号分隔')
  await field.fill('category')
  await field.press('Enter')
  await expect(
    firstRule.locator('[data-part="merge-field-tags"]'),
  ).toContainText('category')
  await expect(
    firstRule.getByRole('button', { name: /规则 1.*字段 2.*按分组：category/ }),
  ).toBeVisible()
  await merge.getByRole('button', { exact: true, name: '添加合并规则' }).click()
  await rules
    .locator('[data-test-part="field-table__merge-rule"]')
    .last()
    .getByRole('button', { name: '上移优先级' })
    .click()
  await expect(
    firstRule.getByRole('button', { name: /规则 1.*字段 3/ }),
  ).toBeVisible()
  await rules
    .locator('[data-test-part="field-table__merge-rule"]')
    .last()
    .getByRole('button', { name: /规则 2.*按分组：category/ })
    .click()
  await merge.screenshot({
    animations: 'disabled',
    path: testInfo.outputPath('merge-rules.png'),
  })
  await firstRule.getByRole('button', { name: '删除合并规则' }).click()
  await firstRule.getByRole('button', { name: '删除合并规则' }).click()
  await expect(rules).toHaveCount(0)
  await expect(empty).toBeVisible()
})

test('lists, filters and locates summary columns; applies and undoes bulk rules', async ({
  page,
}, testInfo) => {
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
    store.dataSource.upsert({
      key: 'summaryItems',
      label: '汇总数据',
      sampleData: [{ amount: 125.25, name: '商品 A', qty: 3 }],
      schema: [
        { name: 'name', type: 'string' },
        { name: 'qty', type: 'number' },
        { name: 'amount', type: 'number' },
      ],
      type: 'array',
    })
    store.element.update(node.id, { bindings: { rows: 'summaryItems' } })
    store.element.updateProps(node.id, {
      columns: [
        { bind: 'name', title: '名称', width: 25 },
        { bind: 'qty', title: '数量', width: 25 },
        { bind: 'amount', title: '金额', width: 25 },
        { rowNumber: true, title: '序号', width: 25 },
      ],
      padding: [1, 2],
      summary: {
        columns: {
          '0': { text: '总计', type: 'text' },
          '2': {
            precision: { digits: 2, rounding: 1 },
            style: { color: '#112233' },
            type: 'sum',
          },
        },
        enabled: false,
        style: { color: '#445566' },
      },
    })
    store.selection.set([node.id])
    store.ui.openDialog('element')
    return node.id
  })

  const work = page.locator('[data-component="settings-workspace"]')
  const dialog = page.getByRole('dialog').filter({ has: work })
  const structure = work.getByRole('button', {
    exact: true,
    name: '结构与尺寸',
  })
  await structure.click()
  const summary = work.locator('[data-card="summary"]')
  await expect(summary).toHaveCount(0)
  const summaryPreview = work.locator('[data-part="table-structure__summary"]')
  await expect(summaryPreview).toHaveCount(0)
  await work.getByRole('switch', { exact: true, name: '汇总行' }).click()
  await expect(summaryPreview.locator('td[aria-readonly="true"]')).toHaveText([
    '总计',
    '',
    '125.25',
    '',
  ])
  const summaryInput = summary
    .locator('[data-part="summary-filters"] .t-input')
    .first()
  const summaryButton = summary
    .locator('[data-part="summary-filters"] .t-button')
    .first()
  await expect(summaryButton).toHaveCSS(
    'height',
    await summaryInput.evaluate((element) => getComputedStyle(element).height),
  )
  const sum = summary.getByRole('button', { exact: true, name: '一键求和' })
  const clear = summary.getByRole('button', { exact: true, name: '清空' })
  const undo = dialog.getByRole('button', { exact: true, name: '撤销' })
  const readSummary = () =>
    page.evaluate((nodeId) => {
      return window.__designer.store().element.get(nodeId)?.props.summary
    }, id)
  const initial = await readSummary()
  const textRow = summary
    .locator('[data-test-part="field-table__summary-column"]')
    .first()
  const title = await bounds(textRow.getByText('名称', { exact: true }))
  const type = await bounds(textRow.locator('.t-select__wrap'))
  expect(type.x).toBeGreaterThan(title.x)
  const table = summary.getByRole('table', { name: '汇总列配置' })
  await expect(table.getByRole('columnheader')).toHaveText([
    '列名称',
    '绑定字段',
    '汇总方式',
    '规则参数',
  ])
  const rows = table.locator(
    'tbody [data-test-part="field-table__summary-column"]',
  )
  const rowHeight = (await bounds(rows.first())).height
  for (const row of await rows.all()) {
    expect((await bounds(row)).height).toBeCloseTo(rowHeight, 0)
  }
  await expect(
    rows.nth(1).locator('[data-component="field-table__summary-fields"]'),
  ).toBeEmpty()
  await expect(textRow.getByRole('textbox', { name: '文本内容' })).toHaveText(
    '总计',
  )
  await expect(textRow.getByText('文本内容', { exact: true })).toHaveCount(0)
  const insert = textRow.getByRole('button', { name: '插入变量' })
  await textRow.getByRole('textbox', { name: '文本内容' }).focus()
  await expect(insert).toBeVisible()
  const insertBox = await bounds(insert)
  expect(insertBox.width).toBeCloseTo(insertBox.height, 1)
  const sumRow = rows.nth(2)
  const digits = sumRow.locator(
    '[data-part="summary-precision"] .t-select__wrap',
  )
  const rounding = sumRow.locator('[data-part="summary-rounding"]')
  const digitsLabel = digits.getByText('小数位数', { exact: true })
  await expect(digitsLabel).toHaveCSS('line-height', '11px')
  await expect(rounding.locator('.t-input__prefix')).toHaveText('舍入方式')
  async function expectInlineParameters(): Promise<void> {
    const [digitsBox, roundingBox] = await Promise.all([
      bounds(digits),
      bounds(rounding),
    ])
    expect(roundingBox.x).toBeGreaterThan(digitsBox.x + digitsBox.width)
    expect(roundingBox.y).toBeCloseTo(digitsBox.y, 0)
  }
  await expectInlineParameters()

  for (const index of [0, 2]) {
    const row = rows.nth(index)
    const [number, name, binding] = await Promise.all([
      bounds(row.locator('[data-part="summary-column-number"]')),
      bounds(row.locator('[data-test-part="field-table__summary-title"]')),
      bounds(row.locator('[data-part="summary-binding"]')),
    ])
    expect(name.height).toBe(number.height)
    expect(binding.height).toBe(number.height)
    expect(name.y).toBeCloseTo(number.y, 0)
    expect(binding.y).toBeCloseTo(number.y, 0)
  }
  const summaryCount = summary.locator('[data-part="summary-count"]')
  await expect(summaryCount).toHaveText('已配置 2 / 4 列')
  await expect(summaryCount).toHaveCSS('font-size', '12px')
  await expect(summaryCount).toHaveCSS('line-height', '18px')
  await summary.getByRole('button', { exact: true, name: '未配置 (2)' }).click()
  await expect(
    rows.locator('[data-test-part="field-table__summary-title"]'),
  ).toHaveText(['数量', '序号'])
  const search = summary.getByPlaceholder('搜索列名或字段')
  await search.fill('qty')
  await expect(
    rows.locator('[data-test-part="field-table__summary-title"]'),
  ).toHaveText('数量')
  await expect(rows.locator('[data-part="summary-binding"]')).toHaveText('qty')
  await search.fill('$rowNumber')
  await expect(rows).toHaveCount(1)
  await expect(rows.locator('[data-part="summary-binding"]')).toHaveText(
    '$rowNumber',
  )
  await rows.getByRole('button', { name: '定位第 4 列：序号' }).click()
  const fourth = work.locator('[data-table-column-button="3"]')
  await expect(fourth).toBeFocused()
  await expect(fourth).toHaveAttribute('aria-pressed', 'true')
  await search.fill('不存在的列')
  await expect(table.getByRole('status')).toHaveText('暂无匹配列')
  await search.clear()
  const onlyConfigured = summary.getByRole('checkbox', { name: '仅看已配置' })
  const onlyConfiguredLabel = summary.getByText('仅看已配置', { exact: true })
  const checkbox = onlyConfigured.locator('..')
  const [searchBox, checkboxBox, markBox, checkboxLabelBox] = await Promise.all(
    [
      bounds(summaryInput),
      bounds(checkbox),
      bounds(checkbox.locator('.t-checkbox__input')),
      bounds(onlyConfiguredLabel),
    ],
  )
  expect(checkboxBox.height).toBe(searchBox.height)
  expect(checkboxBox.x).toBeGreaterThan(searchBox.x + searchBox.width)
  const searchCenter = searchBox.y + searchBox.height / 2
  expect(markBox.y + markBox.height / 2).toBeCloseTo(searchCenter)
  expect(checkboxLabelBox.y + checkboxLabelBox.height / 2).toBeCloseTo(
    searchCenter,
  )
  await onlyConfiguredLabel.click()
  await expect(onlyConfigured).toBeChecked()
  await expect(
    rows.locator('[data-test-part="field-table__summary-title"]'),
  ).toHaveText(['名称', '金额'])
  await onlyConfiguredLabel.click()
  await expect(onlyConfigured).not.toBeChecked()
  await expect(rows).toHaveCount(4)
  await expect(rows.last()).toHaveAttribute('data-selected', 'true')
  await summary.screenshot({
    animations: 'disabled',
    path: testInfo.outputPath('summary-grid.png'),
  })
  await page.setViewportSize({ height: 900, width: 860 })
  const summaryScroll = summary.locator('[data-part="summary-scroll"]')
  await expect
    .poll(() =>
      summaryScroll.evaluate(
        (element) => element.scrollWidth - element.clientWidth,
      ),
    )
    .toBeGreaterThan(0)
  await expect
    .poll(() =>
      summary.evaluate((element) => element.scrollWidth - element.clientWidth),
    )
    .toBeLessThanOrEqual(1)
  await expectInlineParameters()
  await page.setViewportSize({ height: 1000, width: 1440 })

  await sum.click()
  await expect(sum).toBeDisabled()
  const autoPrecisionRow = rows.nth(1)
  await expect(
    autoPrecisionRow.locator('[data-part="summary-precision"] input'),
  ).toHaveValue('自动')
  await expect(
    autoPrecisionRow.locator('[data-part="summary-rounding"]'),
  ).toHaveCount(0)
  expect((await bounds(autoPrecisionRow)).height).toBeCloseTo(rowHeight, 0)
  const withSum = await readSummary()
  expect(withSum).toMatchObject({
    columns: {
      '0': { text: '总计', type: 'text' },
      '1': { type: 'sum' },
      '2': { precision: { digits: 2, rounding: 1 }, type: 'sum' },
    },
  })
  expect(withSum).not.toHaveProperty('columns.3')
  await undo.click()
  await expect.poll(readSummary).toEqual(initial)
  await sum.click()

  await clear.click()
  await expect(clear).toBeDisabled()
  const cleared = await readSummary()
  expect(cleared).toMatchObject({
    columns: { '2': { style: { color: '#112233' }, type: 'none' } },
    enabled: true,
    style: { color: '#445566' },
  })
  expect(cleared).not.toHaveProperty('columns.0')
  expect(cleared).not.toHaveProperty('columns.1')
  expect(cleared).not.toHaveProperty('columns.2.precision')
  await undo.click()
  await expect.poll(readSummary).toEqual(withSum)

  await summary.getByRole('button', { exact: true, name: '汇总行样式' }).click()
  const style = work.locator('[data-card="summary-style"]')
  await expect(
    work.getByRole('button', { exact: true, name: '外观样式' }),
  ).toHaveAttribute('aria-current', 'page')
  await expect(style).toBeFocused()
  await expect(style.getByText('汇总行样式', { exact: true })).toBeInViewport()
  await expect.poll(readSummary).toEqual(withSum)
  const padding = style.locator(
    '[data-inspector-key="summary.style.paddingMm"]',
  )
  await padding.getByText('独立设置', { exact: true }).click()
  await padding.getByText('四边', { exact: true }).click()
  await expect
    .poll(readSummary)
    .toMatchObject({ style: { paddingMm: [1, 2, 1, 2] } })
  await padding.getByText('跟随表格', { exact: true }).click()
  await expect.poll(readSummary).toEqual(withSum)
  await structure.click()
  await expect(sum).toBeDisabled()
})
