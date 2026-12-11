import type { Locator } from '@playwright/test'

import { expect, test } from '@playwright/test'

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
  await expect(
    workspace.getByRole('slider', { name: '不透明度' }),
  ).toHaveAttribute('aria-valuetext', '80%')
  await page.screenshot({ path: testInfo.outputPath('basics.png') })
  const getGeometry = () =>
    page.evaluate((nodeId) => {
      const node = window.__designer.store().element.get(nodeId)
      return node
        ? { height: node.height, opacity: node.opacity, width: node.width }
        : undefined
    }, id)
  const initial = await getGeometry()
  await workspace.getByRole('button', { name: '锁定宽高比' }).click()
  await workspace.getByRole('button', { name: /适应画布宽度/ }).click()
  const fittedGeometry = await getGeometry()
  expect(fittedGeometry?.width).toBe(210)
  if (!initial || !fittedGeometry) {
    throw new Error('Missing table geometry')
  }
  expect(fittedGeometry.width / fittedGeometry.height).toBeCloseTo(
    initial.width / initial.height,
  )
  const opacity = workspace.getByRole('slider', { name: '不透明度' })
  await opacity.focus()
  await opacity.press('Home')
  await expect(opacity).toHaveAttribute('aria-valuetext', '20%')
  await expect(paper).toHaveCSS('opacity', '0.2')
  await opacity.press('End')
  await nav.getByRole('button', { name: '结构与尺寸' }).click()
  await nav.getByRole('button', { name: '基础与布局' }).click()
  await expect(
    workspace.getByRole('button', { name: '锁定宽高比' }),
  ).toHaveAttribute('aria-pressed', 'true')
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
  await expect(
    workspace.getByRole('slider', { name: '首列宽度占比' }),
  ).toHaveAttribute('aria-valuetext', '42% : 58%')
  const regions = workspace.locator('[data-card="regions"]')
  const summaryToggle = regions.locator(
    '[data-inspector-key="summary.enabled"]',
  )
  await expect(summaryToggle.getByRole('switch')).toBeVisible()
  await expect(summaryToggle).toHaveCSS('border-block-start-width', '0px')
  await regions
    .locator('[data-inspector-key="headerVisible"]')
    .getByRole('switch')
    .click()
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
  const lock = surface.getByRole('button', { name: '锁定宽高比' })
  const badge = dialog.locator('[data-part="settings-dialog__symbol"]')
  const tag = dialog.locator('[data-part="settings-dialog__tag"]')
  await lock.click({ trial: true })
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
  const lockBox = await bounds(lock)
  expect(widthBox.x + widthBox.width).toBeLessThanOrEqual(lockBox.x)
  expect(lockBox.x + lockBox.width).toBeLessThanOrEqual(heightBox.x)
  expect(lockBox.y + lockBox.height / 2).toBeCloseTo(
    widthBox.y + widthBox.height / 2,
    -1,
  )
  expect(
    (await bounds(surface.getByRole('button', { name: /适应画布宽度/ }))).x,
  ).toBeGreaterThan(heightBox.x)
  const edge = await surface.evaluate((el) => getComputedStyle(el).borderColor)
  await surface.hover()
  await expect(surface).toHaveCSS('box-shadow', 'none')
  await expect(surface).toHaveCSS('border-color', edge)
  await lock.focus()
  await expect(
    work.locator('[data-component="settings-workspace__canvas"]'),
  ).toHaveAttribute('data-highlight', 'table')
  await page.keyboard.press('Space')
  await expect(lock).toHaveAttribute('aria-pressed', 'true')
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
  await page.screenshot({ path: testInfo.outputPath('narrow-dark.png') })
})
