import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'

async function expandPagesColumn(page: Page): Promise<void> {
  const column = page.locator('[data-dock-column]').filter({
    has: page.locator('[data-dock-tab="pages"]'),
  })
  await column.locator('[data-component="panel-column__toggle"]').click()
}

async function readText(page: Page, id: string) {
  return page.evaluate((id) => {
    const context = window.__designer
    return context.store().element.get(id)?.props.text
  }, id)
}

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/standalone.html')
  await page.waitForFunction(() => Boolean(window.__designer))
  await expect(
    page.getByRole('progressbar', { exact: true, name: 'Print Studio' }),
  ).toBeHidden()
  await page.evaluate(() => {
    const ctx = window.__designer
    ctx.events.on('*', console.log)
    ctx.store().document.create()
  })
})

test('keeps large follow member lists scrollable without widening dialogs', async ({
  page,
}) => {
  await page.setViewportSize({ height: 640, width: 390 })
  const { lastMemberId } = await page.evaluate(async () => {
    const { commands, store: getStore } = window.__designer
    const store = getStore()
    const nameSuffix = 'W'.repeat(100)
    const target = store.element.add('rect', { name: `目标 ${nameSuffix}` })
    const members = Array.from({ length: 24 }, (_, index) => {
      const member = store.element.add('text', {
        name: `成员 ${index} ${nameSuffix}`,
      })
      if (!member) {
        throw new Error('Unable to create a follow member')
      }
      return member.id
    })
    if (!target) {
      throw new Error('Unable to create a follow target')
    }
    store.followBlock.create(store.page.activeId, members, {
      id: target.id,
      kind: 'element',
    })
    const otherMember = store.element.add('text', { name: '成员 23（第二组）' })
    if (!otherMember) {
      throw new Error('Unable to create another follow block')
    }
    store.followBlock.create(store.page.activeId, [otherMember.id], {
      id: target.id,
      kind: 'element',
    })
    for (let index = 0; index < 24; index++) {
      store.element.add('text', { name: `候选 ${index} ${nameSuffix}` })
    }
    await commands.execute('data.manageFollowBlocks')
    return { lastMemberId: members.at(-1) }
  })

  const manager = page.getByRole('dialog', { name: '跟随管理' })
  const managerList = manager.getByRole('region', { name: '跟随元素' })
  const search = manager.getByRole('textbox', {
    name: '搜索名称、成员或跟随目标',
  })
  const memberToggle = page.getByRole('button', {
    name: '跟随元素 24 个元素',
  })
  await search.fill('成员 23')
  const cards = manager.locator('[data-part="follow-manager__card"]')
  await expect(cards).toHaveCount(2)
  const firstCard = cards.filter({ has: memberToggle })
  function readCardLayout() {
    return cards.evaluateAll((elements: HTMLElement[]) => {
      return elements.map((element) => [
        element.offsetTop,
        element.offsetHeight,
      ])
    })
  }
  const cardLayout = await readCardLayout()
  await expect(memberToggle).toHaveAttribute('aria-expanded', 'false')
  await expect(managerList).toHaveCount(0)
  await memberToggle.press('Enter')
  await expect(memberToggle).toHaveAttribute('aria-expanded', 'true')
  await expectScrollableMemberList(managerList)
  await expect(managerList).toBeFocused()
  expect(await readCardLayout()).toEqual(cardLayout)
  await managerList.press('Escape')
  await expect(managerList).toBeHidden()
  await expect(memberToggle).toBeFocused()
  await memberToggle.click()
  await expect(managerList).toBeVisible()
  await search.click()
  await expect(managerList).toBeHidden()
  await memberToggle.click()
  await managerList.getByRole('button', { name: /^成员 23 / }).click()
  await expect
    .poll(() => page.evaluate(() => window.__designer.store().selection.ids))
    .toEqual([lastMemberId])
  await expect(manager).toBeHidden()
  await page.evaluate(async () => {
    await window.__designer.commands.execute('data.manageFollowBlocks')
  })

  await firstCard.getByRole('button', { name: '编辑跟随关系' }).click()
  const edit = page.getByRole('dialog', { name: '编辑跟随关系' })
  const editList = edit.getByRole('region', { name: '跟随元素' })
  await expectScrollableMemberList(editList)
  const memberField = edit
    .locator('[data-component="designer-field"]')
    .filter({ has: page.getByRole('region', { name: '跟随元素' }) })
  const label = memberField.getByText('跟随元素', { exact: true })
  await expect
    .poll(async () => {
      const [labelBounds, listBounds] = await Promise.all([
        label.boundingBox(),
        editList.boundingBox(),
      ])
      return (
        !!labelBounds &&
        !!listBounds &&
        labelBounds.x + labelBounds.width <= listBounds.x &&
        Math.abs(labelBounds.y - listBounds.y) < 16
      )
    })
    .toBe(true)
  await expect(edit.getByText('跟随间距')).toBeInViewport()
  await edit.getByRole('button', { name: '取消' }).click()

  await page.evaluate(() => {
    const store = window.__designer.store()
    const candidates = store.page.active.elements.filter((element) =>
      element.name.startsWith('候选 '),
    )
    store.selection.set(candidates.slice(0, 20).map((element) => element.id))
  })
  await manager.getByRole('button', { name: '新建跟随' }).click()
  const create = page.getByRole('dialog', { name: '新建跟随' })
  const createList = create.getByRole('region', { name: '跟随元素' })
  await expectScrollableMemberList(createList)
  await expect(create.getByRole('status')).toHaveText('已选 20 个元素')
  const memberSearch = create.getByRole('textbox', { name: '搜索元素名称' })
  const gapInput = create.getByRole('textbox', {
    exact: true,
    name: '跟随间距',
  })
  await expect(gapInput).toHaveValue('')
  await gapInput.fill('12')
  await gapInput.press('Tab')
  await memberSearch.fill('候选 23')
  await expect(createList.getByRole('checkbox')).toHaveCount(1)
  await createList.getByRole('checkbox', { name: /^候选 23 / }).check()
  await memberSearch.clear()
  await create.getByText('仅看已选', { exact: true }).click()
  await expect(create.getByRole('status')).toHaveText('已选 21 个元素')
  await expect(createList.getByRole('checkbox')).toHaveCount(21)
  await expect(
    createList.getByRole('checkbox', { name: /^候选 23 / }),
  ).toBeChecked()
  await expect(gapInput).toHaveValue('12')
  await expect(create.getByText('跟随目标')).toBeInViewport()
})

async function expectScrollableMemberList(list: Locator): Promise<void> {
  await expect(list).toBeVisible()
  const bounds = await list.evaluate((element) => {
    return {
      hasHorizontalOverflow: element.scrollWidth > element.clientWidth,
      hasVerticalOverflow: element.scrollHeight > element.clientHeight,
      height: element.clientHeight,
    }
  })
  expect(bounds.height).toBeLessThanOrEqual(144)
  expect(bounds.hasVerticalOverflow).toBe(true)
  expect(bounds.hasHorizontalOverflow).toBe(false)
}

test('filters the template library with compact TDesign selects', async ({
  page,
}) => {
  await page.setViewportSize({ height: 900, width: 1000 })
  await page.evaluate(() => {
    window.__designer.commands.invoke('file.templateLibrary')
  })

  const library = page.getByRole('dialog', { name: '模板库' })
  const filters = library.locator(
    '[data-component="template-library__compact-filters"]',
  )
  await expect(filters.locator('.t-select')).toHaveCount(2)
  const category = filters.getByRole('textbox', { name: '分类' })
  await category.click()
  await page.getByText('基础 (1)', { exact: true }).click()
  await expect(library.getByText('找到 1 个模板')).toBeVisible()
  await expect(library.getByText('欢迎模板（横向 A4）')).toBeVisible()
  await category.click()
  await page.getByText('全部分类', { exact: true }).click()
  await expect(library.getByText('找到 4 个模板')).toBeVisible()
})

test('keeps selection and keyboard focus outlines visible in template list view', async ({
  page,
}) => {
  await page.evaluate(() => {
    window.__designer.commands.invoke('file.templateLibrary')
  })

  const library = page.getByRole('dialog', { name: '模板库' })
  await library.getByRole('button', { exact: true, name: '列表' }).click()
  const row = library
    .locator('[data-view="list"] [data-component="template-library__card"]')
    .first()
  await page.keyboard.press('Tab')
  await expect(row).toBeFocused()
  await expect(row).toHaveCSS('outline-style', 'solid')
  await page.keyboard.press('Space')
  await expect(row).toHaveAttribute('aria-pressed', 'true')

  const sideSpace = await row.evaluate((element) => {
    const scrollport = element.closest<HTMLElement>(
      '[data-component="template-library__items"]',
    )
    if (!scrollport) {
      throw new Error('Missing template library scrollport')
    }
    const rowBounds = element.getBoundingClientRect()
    const scrollportLeft =
      scrollport.getBoundingClientRect().left + scrollport.clientLeft
    return Math.round(
      Math.min(
        rowBounds.left - scrollportLeft,
        scrollportLeft + scrollport.clientWidth - rowBounds.right,
      ),
    )
  })
  expect(sideSpace).toBeGreaterThanOrEqual(4)
})

test('keeps ruler shadows off the scales and the corner noninteractive', async ({
  page,
}) => {
  const horizontal = page.locator(
    '[data-component="ruler"][data-orientation="horizontal"]',
  )
  const vertical = page.locator(
    '[data-component="ruler"][data-orientation="vertical"]',
  )
  const corner = page.locator('[data-component="ruler-corner"]')
  const shadow = page.locator('[data-component="ruler-shadow"]')
  const canvas = page.locator('[data-tutorial-control="canvas-background"]')
  await expect(horizontal).toHaveCSS('box-shadow', 'none')
  await expect(vertical).toHaveCSS('box-shadow', 'none')
  await expect(shadow).toHaveCSS('background-image', /linear-gradient/)
  await expect(shadow).toHaveCSS('pointer-events', 'none')

  const cornerBox = await corner.boundingBox()
  const horizontalBox = await horizontal.boundingBox()
  const verticalBox = await vertical.boundingBox()
  const shadowBox = await shadow.boundingBox()
  if (!cornerBox || !horizontalBox || !verticalBox || !shadowBox) {
    throw new Error('Missing ruler geometry')
  }
  expect(shadowBox.x).toBe(verticalBox.x + verticalBox.width)
  expect(shadowBox.y).toBe(horizontalBox.y + horizontalBox.height)
  expect(cornerBox).toEqual({
    height: horizontalBox.height,
    width: verticalBox.width,
    x: verticalBox.x,
    y: horizontalBox.y,
  })
  await expect(canvas).toHaveCSS('padding-top', `${horizontalBox.height}px`)
  await expect(canvas).toHaveCSS('padding-left', `${verticalBox.width}px`)

  await page.mouse.move(
    cornerBox.x + cornerBox.width / 2,
    cornerBox.y + cornerBox.height / 2,
  )
  await page.mouse.down()
  const cornerGuideCount = await page.evaluate(() => {
    return window.__designer.store().page.active.guides.length
  })
  await page.mouse.up()
  expect(cornerGuideCount).toBe(0)

  await page.evaluate(() =>
    window.__designer.commands.invoke('view.zoomActual'),
  )
  const paper = canvas.locator('[data-page-surface]').first()
  await expect(paper).toBeInViewport()
  const paperBox = await paper.boundingBox()
  if (!paperBox) {
    throw new Error('Missing canvas page')
  }
  const targetX = paperBox.x + paperBox.width / 2
  const targetY = paperBox.y + paperBox.height / 2
  await page.mouse.move(
    horizontalBox.x + horizontalBox.width / 5,
    horizontalBox.y + horizontalBox.height / 2,
  )
  await page.mouse.down()
  await page.mouse.move(targetX, targetY, { steps: 5 })
  await page.mouse.up()
  await page.mouse.move(verticalBox.x + verticalBox.width / 2, targetY)
  await page.mouse.down()
  await page.mouse.move(targetX, targetY, { steps: 5 })
  await page.mouse.up()
  await expect
    .poll(() => {
      return page.evaluate(() => {
        const { guides } = window.__designer.store().page.active
        return guides.map((guide) => guide.orientation)
      })
    })
    .toEqual(['horizontal', 'vertical'])

  await page.evaluate(() =>
    window.__designer.commands.invoke('view.toggleRulers'),
  )
  await expect(corner).toBeHidden()
  await expect(shadow).toBeHidden()
  await expect(canvas).toHaveCSS('padding-top', '0px')
  await expect(canvas).toHaveCSS('padding-left', '0px')
})

test('uses theme error colors for invalid inspector values', async ({
  page,
}) => {
  const original = await page.evaluate(() => {
    const store = window.__designer.store()
    const node = store.element.add('text')
    if (!node) {
      throw new Error('Missing text element')
    }
    store.selection.set([node.id])
    return node.width
  })
  const field = page.locator('[data-inspector-key="width"]')
  const input = field.locator('input')
  const tip = field.locator('.t-tips.t-is-error')
  for (const theme of ['light', 'dark'] as const) {
    await page.evaluate((mode) => {
      window.__designer.commands.invoke(`view.theme.${mode}`)
    }, theme)
    await input.fill('0')
    await input.blur()
    await expect(input).toHaveValue(String(original))
    await expect(tip).toContainText('大于或等于 1')
    const colors = await tip.evaluate((element) => {
      const probe = document.createElement('span')
      probe.style.color = 'var(--td-error-color)'
      element.appendChild(probe)
      const actual = getComputedStyle(element).color
      const expected = getComputedStyle(probe).color
      probe.remove()
      return { actual, expected }
    })
    expect(colors.actual).toBe(colors.expected)
  }
})

test('keeps page title text fixed when zooming and hides it before overlap', async ({
  page,
}) => {
  const { bottomId, topId } = await page.evaluate(() => {
    const store = window.__designer.store()
    const top = store.page.active
    const bottom = store.page.add(100, 50, 'Lower page')
    store.page.move(top.id, { x: 500, y: 500 })
    store.page.move(bottom.id, { x: 500, y: 500 + top.height + 15 })
    return { bottomId: bottom.id, topId: top.id }
  })

  const topSurface = page.locator(`[data-page-surface="${topId}"]`)
  const bottomSurface = page.locator(`[data-page-surface="${bottomId}"]`)
  const title = bottomSurface.locator('..').locator('[title="Lower page"]')

  for (const zoom of [1, 0.5, 0.25, 2]) {
    await page.evaluate(
      (zoom) => window.__designer.store().view.setZoom(zoom),
      zoom,
    )
    if (zoom === 0.25) {
      await expect(title).toBeHidden()
      continue
    }

    await expect(title).toHaveCSS('font-size', '14px')
    const titleBox = await title.boundingBox()
    const topBox = await topSurface.boundingBox()
    const bottomBox = await bottomSurface.boundingBox()
    if (!titleBox || !topBox || !bottomBox) {
      throw new Error('Expected the page title and both pages to be rendered')
    }
    expect(titleBox.y).toBeGreaterThan(topBox.y + topBox.height)
    expect(titleBox.y + titleBox.height).toBeLessThan(bottomBox.y)
  }
})

test('opens settings for the double-clicked page title', async ({ page }) => {
  const targetId = await page.evaluate(() => {
    const store = window.__designer.store()
    const target = store.page.add(100, 50, 'Settings target')
    store.page.add(100, 50, 'Active page')
    store.view.setZoom(1)
    return target.id
  })
  const surface = page.locator(`[data-page-surface="${targetId}"]`)
  const title = surface.locator('..').locator('[title="Settings target"]')
  const command = page.waitForEvent('console', {
    predicate: (message) =>
      message.text().startsWith('command:after ') &&
      message.text().includes('file.pageSetup'),
  })
  await title.dblclick()
  await command
  const dialog = page.getByRole('dialog', { name: '页面设置' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('textbox').first()).toHaveValue(
    'Settings target',
  )
})

test('swaps custom paper dimensions without retyping them', async ({
  page,
}) => {
  await page.evaluate(() => {
    const ctx = window.__designer
    const store = ctx.store()
    store.template.applyToPages([store.page.activeId], 'template-none')
    store.page.update(store.page.activeId, { height: 180, width: 110 })
    ctx.commands.invoke('file.pageSetup')
  })
  const dialog = page.getByRole('dialog', { name: '页面设置' })
  const width = dialog.locator('[data-sform-field="width"] input')
  const height = dialog.locator('[data-sform-field="height"] input')
  await width.fill('125.5')
  await dialog.getByRole('button', { name: '横向' }).click()
  await expect(width).toHaveValue('180')
  await expect(height).toHaveValue('125.5')
  await expect(dialog.getByRole('button', { name: '横向' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await dialog.getByRole('button', { name: '应用' }).click()
  const dimensions = await page.evaluate(() => {
    const { height, width } = window.__designer.store().page.active
    return { height, width }
  })
  expect(dimensions).toEqual({ height: 125.5, width: 180 })
})

test('restores the page settings draft after editing its template', async ({
  page,
}) => {
  const sessionId = await page.evaluate(async () => {
    const ctx = window.__designer
    await ctx.commands.execute('file.pageSetup', ctx.store().page.activeId)
    return ctx.store().ui.dialogSessionId
  })
  const dialog = page.getByRole('dialog', { name: '页面设置' })
  const editTemplate = dialog.getByRole('button', { name: '修改模板设置' })
  await expect(dialog.getByRole('button', { name: '横向' })).toBeDisabled()
  await dialog.getByRole('textbox').first().fill('页面草稿')
  await editTemplate.click()

  const done = page.locator('[data-tutorial-control="template-done"]')
  await expect(done).toBeVisible()
  await expect(dialog).toHaveCount(1)
  await expect(editTemplate).toBeHidden()
  await expect(dialog.getByRole('button', { name: '横向' })).toBeEnabled()
  await dialog.getByRole('button', { exact: true, name: '应用' }).click()
  await expect(dialog).toBeHidden()
  await done.click()

  await expect(dialog.getByRole('textbox').first()).toHaveValue('页面草稿')
  expect(
    await page.evaluate(() => window.__designer.store().ui.dialogSessionId),
  ).toBe(sessionId)

  await dialog.locator('.t-select').first().click()
  await page.getByText('不使用模板', { exact: true }).click()
  await expect(dialog.locator('.t-input-number input').first()).toBeEnabled()
  await dialog.getByRole('button', { exact: true, name: '应用' }).click()
  await expect(dialog).toBeHidden()
  expect(
    await page.evaluate(() => window.__designer.store().page.active.templateId),
  ).toBe('template-none')
})

test('pastes at the right-click position and emits the clipboard event', async ({
  page,
}) => {
  const pageId = await page.evaluate(() => {
    const ctx = window.__designer
    const store = ctx.store()
    const node = store.element.add('rect', {
      height: 10,
      width: 10,
      x: 25,
      y: 25,
    })
    if (!node) {
      throw new Error('Could not create the test element')
    }
    store.selection.set([node.id])
    ctx.commands.invoke('edit.copy')
    return store.page.activeId
  })
  const surface = page.locator(`[data-page-surface="${pageId}"]`)
  await surface.scrollIntoViewIfNeeded()
  const scale = await page.evaluate(() => {
    const ctx = window.__designer
    return ctx.store().view.pxPerMm
  })
  const pastedEvent = page.waitForEvent('console', {
    predicate: (message) => message.text().startsWith('clipboard:pasted '),
  })
  await surface.click({
    button: 'right',
    position: { x: 60 * scale, y: 75 * scale },
  })
  await expect(
    page.locator('[data-context-menu] [data-command="edit.selectAll"]'),
  ).toBeVisible()
  await page
    .locator('[data-context-menu]')
    .getByRole('button', { name: /粘贴到光标位置/ })
    .click()
  await pastedEvent
  const position = await page.evaluate(() => {
    const ctx = window.__designer
    const node = ctx.store().selection.primary
    if (!node) {
      throw new Error('Expected a pasted element')
    }
    return { x: node.x, y: node.y }
  })
  expect(Math.abs(position.x - 55)).toBeLessThan(1)
  expect(Math.abs(position.y - 70)).toBeLessThan(1)
})

test('keeps canvas background settings separate from page editing', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.evaluate(async () => {
    const ctx = window.__designer
    await ctx.commands.execute('view.theme.dark')
    await ctx.commands.execute('canvas.setBackground', 'default')
  })

  const canvas = page.locator('[data-tutorial-control="canvas-background"]')
  const background = canvas.locator('..')
  const surface = page.locator('[data-page-surface]').first()
  await expect(background).toHaveCSS('background-color', 'rgb(34, 37, 43)')
  const paperColor = await surface.evaluate((element) => {
    return getComputedStyle(element).backgroundColor
  })
  const selectedId = await page.evaluate(() => {
    const ctx = window.__designer
    const store = ctx.store()
    const node = store.element.add('rect', {
      height: 10,
      width: 10,
      x: 25,
      y: 25,
    })
    if (!node) {
      throw new Error('Could not create the test element')
    }
    store.selection.set([node.id])
    ctx.commands.invoke('edit.copy')
    return node.id
  })

  await canvas.click({ button: 'right', position: { x: 50, y: 50 } })
  const menu = page.locator('[data-context-menu]')
  await expect(menu.locator('[data-command]')).toHaveCount(6)
  await expect(
    menu.locator('[data-command^="canvas.background."]'),
  ).toHaveCount(6)
  const changedEvent = page.waitForEvent('console', {
    predicate: (message) =>
      message.text().startsWith('canvas:background-changed '),
  })
  await menu.locator('[data-command="canvas.background.medium-gray"]').click()
  await changedEvent
  await expect(background).toHaveCSS('background-color', 'rgb(94, 94, 94)')

  await canvas.click({ button: 'right', position: { x: 50, y: 50 } })
  await menu.locator('[data-command="canvas.background.default"]').click()
  await expect(background).toHaveCSS('background-color', 'rgb(34, 37, 43)')
  expect(
    await page.evaluate((id) => {
      const ctx = window.__designer
      return ctx.store().selection.has(id)
    }, selectedId),
  ).toBe(true)
  await page.evaluate(async () => {
    const ctx = window.__designer
    await ctx.commands.execute('view.theme.light')
  })
  await expect(background).toHaveCSS('background-color', 'rgb(221, 227, 236)')
  await expect(surface).toHaveCSS('background-color', paperColor)
})

test('uses themed surfaces and selection colors across the designer', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const nodeId = await page.evaluate(async () => {
    const ctx = window.__designer
    await ctx.commands.execute('view.theme.dark')
    const store = ctx.store()
    const node = store.element.add('text')
    if (!node) {
      throw new Error('Missing text element')
    }
    store.selection.set([node.id])
    return node.id
  })

  const selectedLayer = page.locator(`[data-layer-id="${nodeId}"]`)
  await expandPagesColumn(page)
  const selectedTab = page.locator(
    '[data-component="pages-panel__tab"][aria-selected="true"]',
  )
  const selectedPage = page.locator(
    '[data-page-row]:has([aria-current="page"])',
  )
  const properties = page.locator('[data-panel-content="control"]')
  const heading = properties
    .locator('[data-component="form-block__header"]')
    .first()
  const menu = page.locator('[data-menu-label="排版"]')
  await page.mouse.move(0, 0)
  for (const selection of [selectedLayer, selectedPage]) {
    await expect(selection).toHaveCSS('background-color', 'rgb(16, 17, 20)')
    await expect(selection).toHaveCSS('color', 'rgb(240, 241, 244)')
  }
  await expect(selectedTab).toHaveCSS('background-color', 'rgb(40, 100, 232)')
  await expect(selectedTab).toHaveCSS('color', 'rgb(255, 255, 255)')
  await expect(selectedTab).toHaveCSS('border-color', 'rgb(57, 120, 255)')
  await expect(selectedTab).toHaveCSS('box-shadow', 'none')
  await selectedTab.hover()
  await expect(selectedTab).toHaveCSS('background-color', 'rgb(44, 104, 233)')
  await page.mouse.down()
  await expect(selectedTab).toHaveCSS('background-color', 'rgb(32, 84, 201)')
  await page.mouse.up()
  await expect(heading).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(properties.locator('[data-inspector-key="x"]')).toHaveCSS(
    'background-color',
    'rgb(20, 21, 25)',
  )
  await menu.click()
  await expect(menu).toHaveCSS('background-color', 'rgb(40, 100, 232)')
  await expect(menu).toHaveCSS('color', 'rgb(255, 255, 255)')
  await menu.click()

  await page.evaluate(() => {
    const store = window.__designer.store()
    const table = store.element.add('table')
    if (!table) {
      throw new Error('Missing table element')
    }
    store.selection.set([table.id])
    store.ui.openDialog('element')
  })
  const settings = page.locator('[data-component="settings-workspace"]')
  const selectedSetting = settings.locator(
    '[data-component="settings-workspace__navigation"] [aria-current="page"]',
  )
  await expect(
    settings.locator('[data-component="settings-workspace__secondary"]'),
  ).toHaveCount(0)
  const inactiveSetting = settings
    .locator(
      '[data-component="settings-workspace__navigation"] [data-active="false"]',
    )
    .first()
  await page.mouse.move(0, 0)
  await expect(selectedSetting).toHaveCSS('background-color', 'rgb(34, 37, 43)')
  await expect(selectedSetting).toHaveCSS('color', 'rgb(240, 241, 244)')
  await expect(selectedSetting).toHaveCSS('box-shadow', 'none')
  await page.mouse.move(0, 0)
  await expect(inactiveSetting).toHaveCSS('color', 'rgb(192, 197, 208)')
  await inactiveSetting.hover()
  await expect(inactiveSetting).toHaveCSS('background-color', 'rgb(41, 45, 54)')
  await expect(inactiveSetting).toHaveCSS('color', 'rgb(255, 255, 255)')

  await page.evaluate(async () => {
    await window.__designer.commands.execute('view.theme.light')
  })
  await expect(selectedSetting).toHaveCSS(
    'background-color',
    'rgb(220, 232, 255)',
  )
  await expect(selectedSetting).toHaveCSS('color', 'rgb(0, 62, 179)')
  await expect(selectedTab).toHaveCSS('box-shadow', 'none')
})

test('themes horizontal tabs in element and data-source dialogs', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.evaluate(async () => {
    const context = window.__designer
    await context.commands.execute('view.theme.dark')
    const store = context.store()
    const node = store.element.add('text')
    if (!node) {
      throw new Error('Missing text element')
    }
    store.selection.set([node.id])
    store.ui.openDialog('element')
  })

  const element = page.getByRole('dialog', { exact: true, name: '文本' })
  const tabs = element.locator('.t-tabs__nav-item')
  const firstTab = tabs.nth(0)
  const secondTab = tabs.nth(1)
  const indicator = element.locator('.t-tabs__bar')
  await page.mouse.move(0, 0)
  await expect(firstTab).toHaveClass(/t-is-active/)
  await expect(firstTab).toHaveCSS('background-color', 'rgb(40, 100, 232)')
  await expect(firstTab).toHaveCSS('color', 'rgb(255, 255, 255)')
  await expect(indicator).toBeHidden()
  await expect(secondTab).toHaveCSS('color', 'rgb(192, 197, 208)')
  await secondTab.hover()
  await expect(secondTab).toHaveCSS('background-color', 'rgb(41, 45, 54)')
  await expect(secondTab).toHaveCSS('color', 'rgb(255, 255, 255)')
  await firstTab.hover()
  await expect(firstTab).toHaveCSS('background-color', 'rgb(44, 104, 233)')
  await page.mouse.down()
  await expect(firstTab).toHaveCSS('background-color', 'rgb(32, 84, 201)')
  await page.mouse.up()
  await secondTab.click()
  await page.mouse.move(0, 0)
  await expect(secondTab).toHaveClass(/t-is-active/)
  await expect(secondTab).toHaveCSS('background-color', 'rgb(40, 100, 232)')
  await expect(firstTab).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')

  const customPalette = await page.addStyleTag({
    content: `:root {
      --dark-primary-solid: #3a2b46;
      --dark-primary-solid-hover: #54405a;
      --dark-primary-solid-active: #2c2034;
      --dark-text-on-primary: #f4eaff;
    }`,
  })
  await expect(secondTab).toHaveCSS('background-color', 'rgb(58, 43, 70)')
  await expect(secondTab).toHaveCSS('color', 'rgb(244, 234, 255)')
  await secondTab.hover()
  await expect(secondTab).toHaveCSS('background-color', 'rgb(84, 64, 90)')
  await page.mouse.down()
  await expect(secondTab).toHaveCSS('background-color', 'rgb(44, 32, 52)')
  await page.mouse.up()
  await page.mouse.move(0, 0)
  await customPalette.evaluate((element) => {
    element.parentNode?.removeChild(element)
  })

  await page.evaluate(async () => {
    await window.__designer.commands.execute('view.theme.light')
  })
  await expect(secondTab).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(secondTab).toHaveCSS('color', 'rgb(0, 82, 217)')
  await expect(indicator).toHaveCSS('background-color', 'rgb(0, 82, 217)')

  await element.locator('[data-dialog-close]').click()
  await page.evaluate(async () => {
    await window.__designer.commands.execute('view.theme.dark')
    await window.__designer.commands.execute('data.manage')
  })
  const dataSource = page.getByRole('dialog', { name: '数据源管理' })
  await dataSource.getByRole('button', { exact: true, name: '新建' }).click()
  await page.mouse.move(0, 0)
  await expect(dataSource.locator('.t-tabs__nav-item.t-is-active')).toHaveCSS(
    'background-color',
    'rgb(40, 100, 232)',
  )
  await expect(dataSource.locator('.t-tabs__bar')).toBeHidden()
})

test('themes docked and collapsed panel tabs', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const location = await page.evaluate(async () => {
    await window.__designer.commands.execute('view.theme.dark')
    const panel = window.__designer.store().panel
    const column = panel.dockedColumns.find((entry) =>
      entry.groups.some((group) => group.panelIds.includes('control')),
    )
    if (!column) {
      throw new Error('Missing Inspector column')
    }
    const source = column.groups.find((group) =>
      group.panelIds.includes('layers'),
    )
    const target = column.groups.find((group) =>
      group.panelIds.includes('control'),
    )
    if (!source || !target) {
      throw new Error('Missing panel groups')
    }
    panel.movePanels(
      { columnId: column.id, groupId: source.id },
      { columnId: column.id, groupId: target.id, placement: 'tab' },
    )
    return { columnId: column.id, groupId: target.id }
  })
  const group = page.locator(`[data-dock-group="${location.groupId}"]`)
  const selectedTab = group.locator(
    '[data-component="panel-group__tab"][aria-selected="true"]',
  )
  const inactiveTab = group.locator(
    '[data-component="panel-group__tab"][aria-selected="false"]',
  )
  await page.mouse.move(0, 0)
  await expect(selectedTab).toHaveCSS('background-color', 'rgb(40, 100, 232)')
  await expect(selectedTab.locator('svg')).toHaveCSS(
    'color',
    'rgb(255, 255, 255)',
  )
  await expect(selectedTab).toHaveCSS('border-color', 'rgb(57, 120, 255)')
  await expect(inactiveTab.first()).toHaveCSS('color', 'rgb(192, 197, 208)')
  await inactiveTab.first().hover()
  await expect(inactiveTab.first()).toHaveCSS(
    'background-color',
    'rgb(41, 45, 54)',
  )
  await expect(inactiveTab.first().locator('svg')).toHaveCSS(
    'color',
    'rgb(255, 255, 255)',
  )
  await selectedTab.hover()
  await expect(selectedTab).toHaveCSS('background-color', 'rgb(44, 104, 233)')
  await page.mouse.down()
  await expect(selectedTab).toHaveCSS('background-color', 'rgb(32, 84, 201)')
  await page.mouse.up()

  await page.evaluate(({ columnId, groupId }) => {
    const panel = window.__designer.store().panel
    panel.toggleColumn(columnId)
    panel.activate(groupId, 'layers', true)
  }, location)
  const selectedRailTab = group.locator(
    '[data-component="panel-group__rail-tab"][aria-selected="true"]',
  )
  await page.mouse.move(0, 0)
  await expect(selectedRailTab).toHaveCSS(
    'background-color',
    'rgb(40, 100, 232)',
  )
  await expect(selectedRailTab).toHaveCSS('color', 'rgb(255, 255, 255)')
  await expect(selectedRailTab).toHaveCSS(
    'border-left-color',
    'rgb(57, 120, 255)',
  )
  await selectedRailTab.hover()
  await expect(selectedRailTab).toHaveCSS(
    'background-color',
    'rgb(44, 104, 233)',
  )
  await page.mouse.down()
  await expect(selectedRailTab).toHaveCSS(
    'background-color',
    'rgb(32, 84, 201)',
  )
  await page.mouse.up()
})

test('uses customized palette values in the designer and preview', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.evaluate(async () => {
    await window.__designer.commands.execute('view.theme.dark')
    const style = document.createElement('style')
    style.textContent = `:root {
      --dark-bg-base: #26384a;
      --dark-bg-elevated: #24394b;
      --dark-bg-surface: #2f465c;
      --dark-bg-floating: #36485a;
      --dark-bg-deep: #16283a;
      --dark-bg-surface-hover: #425668;
      --dark-text-secondary: #dce3ed;
      --dark-navigation-hover-text: #fdf5ea;
      --dark-selected-background: #3a2b46;
      --dark-selected-hover: #54405a;
      --dark-selected-active: #2c2034;
      --dark-selected-text: #f4eaff;
      --dark-primary-solid: #566990;
      --dark-text-on-primary: #f2f5fc;
    }`
    document.head.append(style)
  })

  await expect(page.locator('body')).toHaveCSS(
    'background-color',
    'rgb(38, 56, 74)',
  )
  await expandPagesColumn(page)
  const selectedTab = page.locator(
    '[data-component="pages-panel__tab"][aria-selected="true"]',
  )
  await expect(selectedTab).toHaveCSS('background-color', 'rgb(86, 105, 144)')
  await expect(selectedTab).toHaveCSS('color', 'rgb(242, 245, 252)')
  await expect(selectedTab).toHaveCSS('box-shadow', 'none')

  await page.evaluate(async () => {
    await window.__designer.commands.execute('data.manage')
  })
  const dataSource = page.getByRole('dialog', { name: '数据源管理' })
  await expect(dataSource.locator('[data-dialog-panel]')).toHaveCSS(
    'background-color',
    'rgb(54, 72, 90)',
  )
  await expect(dataSource.locator('.t-dialog__body')).toHaveCSS(
    'background-color',
    'rgb(36, 57, 75)',
  )
  await expect(dataSource.locator('.bg-panel-2').first()).toHaveCSS(
    'background-color',
    'rgb(47, 70, 92)',
  )
  await dataSource.locator('[data-dialog-close]').click()
  await expect(dataSource).toBeHidden()

  await page.evaluate(() => {
    const store = window.__designer.store()
    const node = store.element.add('text')
    if (!node) {
      throw new Error('Missing text element')
    }
    store.selection.set([node.id])
    store.ui.openDialog('element')
  })
  const element = page.getByRole('dialog', { exact: true, name: '文本' })
  await expect(element.locator('.t-tabs')).toHaveCSS(
    'background-color',
    'rgb(36, 57, 75)',
  )
  const selectedDialogTab = element.locator('.t-tabs__nav-item.t-is-active')
  await expect(selectedDialogTab).toHaveCSS(
    'background-color',
    'rgb(86, 105, 144)',
  )
  await expect(selectedDialogTab).toHaveCSS('color', 'rgb(242, 245, 252)')
  await expect(element.locator('.t-tabs__bar')).toBeHidden()
  await expect(
    element.locator('[data-component="form-block__header"]').first(),
  ).toHaveCSS('background-color', 'rgb(47, 70, 92)')
  await element.locator('[data-dialog-close]').click()
  await expect(element).toBeHidden()

  await page.evaluate(() => {
    const store = window.__designer.store()
    const table = store.element.add('table')
    if (!table) {
      throw new Error('Missing table element')
    }
    store.selection.set([table.id])
    store.ui.openDialog('element')
  })
  const workspace = page.locator('[data-component="settings-workspace"]')
  const selectedSetting = workspace.locator(
    '[data-component="settings-workspace__navigation"] [aria-current="page"]',
  )
  const inactiveSetting = workspace
    .locator(
      '[data-component="settings-workspace__navigation"] [data-active="false"]',
    )
    .first()
  await page.mouse.move(0, 0)
  await expect(selectedSetting).toHaveText('基础与布局')
  await expect(selectedSetting).toHaveCSS('box-shadow', 'none')
  await page.mouse.move(0, 0)
  await expect(inactiveSetting).toHaveCSS('color', 'rgb(220, 227, 237)')
  await inactiveSetting.hover()
  await expect(inactiveSetting).toHaveCSS(
    'background-color',
    'rgb(66, 86, 104)',
  )
  await expect(inactiveSetting).toHaveCSS('color', 'rgb(253, 245, 234)')
  await workspace
    .locator('xpath=ancestor::*[@role="dialog"][1]')
    .locator('[data-dialog-close]')
    .click()
  await expect(workspace).toBeHidden()

  await page.evaluate(async () => {
    await window.__designer.commands.execute('data.manageFollowBlocks')
  })
  const follow = page.getByRole('dialog', { name: '跟随管理' })
  await expect(follow.locator('.t-dialog__body')).toHaveCSS(
    'background-color',
    'rgb(36, 57, 75)',
  )
  await expect(
    follow.locator('[data-part="follow-manager__filters"]'),
  ).toHaveCSS('background-color', 'rgb(47, 70, 92)')
  await follow.locator('.t-select').click()
  await expect(
    page.locator('.t-select__dropdown:visible .t-popup__content'),
  ).toHaveCSS('background-color', 'rgb(54, 72, 90)')
  await follow.locator('[data-dialog-close]').click()
  await expect(follow).toBeHidden()

  await page.evaluate(async () => {
    await window.__designer.commands.execute('export.preview')
  })
  const preview = page.getByRole('dialog', { name: '打印预览' })
  await expect(preview.locator('[data-dialog-panel]')).toHaveCSS(
    'background-color',
    'rgb(54, 72, 90)',
  )
  await expect(
    page.locator('[data-component="preview-dialog__toolbar"]'),
  ).toHaveCSS('background-color', 'rgb(36, 57, 75)')
  await expect(
    page.locator('[data-component="preview-dialog__navigation"]'),
  ).toHaveCSS('background-color', 'rgb(36, 57, 75)')
  const frame = page.locator('iframe[data-test-part="preview-dialog__frame"]')
  await expect(frame).toBeVisible()
  await expect
    .poll(() =>
      frame.evaluate((element: HTMLIFrameElement) => {
        const root = element.contentDocument?.documentElement
        return root ? getComputedStyle(root).backgroundColor : undefined
      }),
    )
    .toBe('rgb(22, 40, 58)')

  await page.evaluate(async () => {
    await window.__designer.commands.execute('view.theme.light')
  })
  await expect(preview.locator('[data-dialog-panel]')).toHaveCSS(
    'background-color',
    'rgb(255, 255, 255)',
  )
  await expect(preview.locator('.t-dialog__body')).toHaveCSS(
    'background-color',
    'rgb(255, 255, 255)',
  )
})

test('applies the dark palette and control states', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.evaluate(async () => {
    const ctx = window.__designer
    await ctx.commands.execute('view.theme.dark')
    await ctx.commands.execute('data.manage')
  })

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.locator('body')).toHaveCSS(
    'background-color',
    'rgb(20, 21, 25)',
  )
  await page.getByRole('button', { exact: true, name: '新建' }).click()
  const dialog = page.locator('[data-dialog-panel]:visible')
  await expect(dialog).toHaveCSS('background-color', 'rgb(34, 37, 43)')
  await expect(dialog).toHaveCSS('border-radius', '6px')
  const input = page.getByPlaceholder('例如：data 或 items')
  const field = input.locator(
    'xpath=ancestor::*[contains(concat(" ", normalize-space(@class), " "), " t-input ")][1]',
  )
  await expect(field).toHaveCSS('background-color', 'rgb(20, 21, 25)')
  await expect(field).toHaveCSS('border-radius', '3px')
  expect(
    await input.evaluate(
      (element) => getComputedStyle(element, '::placeholder').color,
    ),
  ).toBe('rgb(138, 144, 156)')
  await field.hover()
  await expect(field).toHaveCSS('background-color', 'rgb(34, 37, 43)')
  await input.focus()
  await expect(field).toHaveCSS('border-top-color', 'rgb(128, 168, 255)')
  await expect(field).toHaveCSS(
    'box-shadow',
    'rgba(57, 120, 255, 0.18) 0px 0px 0px 3px',
  )
  await input.fill('demo')

  const primary = page.getByRole('button', { exact: true, name: '创建' })
  await expect(primary).toHaveCSS('border-radius', '3px')
  await expectSolidButton(primary, [
    '40, 100, 232',
    '44, 104, 233',
    '32, 84, 201',
  ])

  await page.getByRole('button', { name: /删除.*demo/ }).click()
  const danger = page.getByRole('button', { exact: true, name: '删除' })
  await expectSolidButton(danger, ['197, 37, 53', '211, 41, 57', '169, 29, 44'])

  async function expectSolidButton(
    button: Locator,
    [normal, hover, active]: [string, string, string],
  ) {
    async function expectColors(background: string) {
      await expect(button).toHaveCSS('background-color', `rgb(${background})`)
      await expect(button).toHaveCSS('border-top-color', `rgb(${background})`)
      await expect(button).toHaveCSS('color', 'rgb(255, 255, 255)')
    }

    await page.mouse.move(0, 0)
    await button.evaluate((element) => element.blur())
    await expectColors(normal)
    await page.keyboard.press('Shift')
    await button.focus()
    await expect(button).toBeFocused()
    await expectColors(hover)
    await button.evaluate((element) => element.blur())
    await button.hover()
    await expectColors(hover)
    await page.mouse.down()
    try {
      await expectColors(active)
    } finally {
      await page.mouse.up()
    }
  }
})

for (const mode of ['light', 'dark'] as const) {
  test(`uses themed data-source alerts in ${mode} mode`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.evaluate(async (mode) => {
      const ctx = window.__designer
      await ctx.commands.execute(`view.theme.${mode}`)
      await ctx.commands.execute('data.manage')
    }, mode)
    await expect(page.locator('html')).toHaveAttribute('theme-mode', mode)

    await page.getByRole('button', { exact: true, name: '新建' }).click()
    const alert = page
      .locator('.t-alert')
      .filter({ has: page.getByRole('status') })
    const status = alert.getByRole('status')
    async function expectTone(
      tone: 'info' | 'success' | 'warning',
      message: string,
    ) {
      await expect(alert).toHaveClass(new RegExp(`t-alert--${tone}`))
      await expect(status).toHaveText(message)
      const icon = alert.locator('.t-alert__icon')
      const colors = await alert.evaluate((element) => {
        const style = getComputedStyle(element)
        return {
          accent: style.borderInlineStartColor,
          background: style.backgroundColor,
          width: style.borderInlineStartWidth,
        }
      })
      expect(colors.width).toBe('2px')
      expect(colors.background).not.toBe('rgba(0, 0, 0, 0)')
      await expect(icon).toHaveCSS('color', colors.accent)
      const alertBox = await alert.boundingBox()
      const iconBox = await icon.boundingBox()
      const statusBox = await status.boundingBox()
      if (!alertBox || !iconBox || !statusBox) {
        throw new Error(
          'Expected the alert, icon and status to have visible bounds',
        )
      }
      function center(box: { height: number; y: number }): number {
        return box.y + box.height / 2
      }
      expect(Math.abs(center(iconBox) - center(alertBox))).toBeLessThanOrEqual(
        1,
      )
      expect(
        Math.abs(center(statusBox) - center(alertBox)),
      ).toBeLessThanOrEqual(1)
      return colors
    }

    const info = await expectTone('info', '正在新建数据源，保存后生效')
    await page.getByPlaceholder('例如：data 或 items').fill('demo')
    await page.getByRole('button', { exact: true, name: '创建' }).click()
    const success = await expectTone('success', '数据源已保存')
    await page.getByPlaceholder('显示名称').fill('更新名称')
    const warning = await expectTone('warning', '有未保存的修改')
    expect(new Set([info.accent, success.accent, warning.accent]).size).toBe(3)
    expect(
      new Set([info.background, success.background, warning.background]).size,
    ).toBe(3)

    const dismiss = alert.getByRole('button', { name: '关闭状态提示' })
    await dismiss.focus()
    await dismiss.press('Enter')
    await expect(alert).toBeHidden()
  })
}

test('keeps the active thumbnail visible when scrolling the print preview', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const count = 12
  await page.evaluate(async (count) => {
    const ctx = window.__designer
    for (let index = 1; index < count; index++) {
      ctx.store().page.add(210, index === count - 1 ? 50 : 297)
    }
    await ctx.commands.execute('export.preview')
  }, count)

  const list = page.locator('[data-component="preview-dialog__page-list"]')
  const thumbnail = (index: number) =>
    list.locator(`[data-preview-page-index="${index}"]`)
  const first = thumbnail(0)
  const last = thumbnail(count - 1)
  const frame = page.locator('iframe[data-test-part="preview-dialog__frame"]')
  await expect(list).toHaveAttribute('data-preview-page-count', String(count))
  await expect(first).toHaveAttribute('aria-current', 'page')
  await expect(last).toHaveCount(0)
  await first.click({ trial: true })
  const pageNumber = page.getByRole('textbox', { name: '跳转到页面' })
  await pageNumber.fill(String(count + 1))
  await pageNumber.press('Tab')
  await expect(pageNumber).toHaveValue('1')
  await expect(page.getByRole('alert')).toContainText(`小于或等于 ${count}`)

  await frame.evaluate((frame: HTMLIFrameElement) => {
    frame.contentWindow?.scrollTo(
      0,
      frame.contentDocument?.body.scrollHeight ?? 0,
    )
  })
  await expect(last).toHaveAttribute('aria-current', 'page')
  await expect
    .poll(() =>
      list.evaluate((element) => {
        return element.scrollTop > 0
      }),
    )
    .toBe(true)
  await expect(last).toBeInViewport({ ratio: 0.9 })

  await frame.evaluate((frame: HTMLIFrameElement) => {
    frame.contentWindow?.scrollTo(0, 0)
  })
  await expect(first).toHaveAttribute('aria-current', 'page')
  await expect(first).toBeInViewport({ ratio: 0.9 })
})

test('updates the print preview workspace when switching themes', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.evaluate(async () => {
    const ctx = window.__designer
    await ctx.commands.execute('view.theme.dark')
    await ctx.commands.execute('export.preview')
  })

  const frame = page.locator('iframe[data-test-part="preview-dialog__frame"]')
  await expect(frame).toBeVisible()
  async function previewColors() {
    return frame.evaluate((frame: HTMLIFrameElement) => {
      const document = frame.contentDocument
      const paper = document?.querySelector<HTMLElement>('[data-print-page]')
      if (!document || !paper) {
        return undefined
      }
      return {
        background: getComputedStyle(document.documentElement).backgroundColor,
        paper: getComputedStyle(paper).backgroundColor,
        scrollbar: document.documentElement.style.getPropertyValue(
          '--color-preview-scrollbar',
        ),
      }
    })
  }

  async function previewBackground() {
    const colors = await previewColors()
    return colors?.background
  }

  await expect.poll(previewBackground).toBe('rgb(16, 17, 20)')
  const dark = await previewColors()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.evaluate(async () => {
    const ctx = window.__designer
    await ctx.commands.execute('view.theme.light')
  })
  await expect.poll(previewBackground).toBe('rgb(221, 227, 236)')
  const light = await previewColors()
  await expect(page.locator('html')).toHaveAttribute(
    'data-theme',
    'daylight-blue',
  )
  expect(dark?.scrollbar).not.toBe(light?.scrollbar)
  expect(dark?.paper).toBe(light?.paper)

  await page.evaluate(async () => {
    const ctx = window.__designer
    await ctx.commands.execute('view.theme.dark')
  })
  await expect.poll(previewBackground).toBe('rgb(16, 17, 20)')
})

test('follows the system color scheme by default', async ({ page }) => {
  expect(
    await page.evaluate(() => window.__designer.store().ui.themeMode),
  ).toBe('system')
  for (const colorScheme of ['dark', 'light'] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    await expect(page.locator('html')).toHaveAttribute(
      'theme-mode',
      colorScheme,
    )
  }
})

test('switches themes by keyboard through the command registry', async ({
  page,
}) => {
  const events: string[] = []
  page.on('console', (message) => {
    if (message.text().startsWith('command:')) {
      events.push(message.text())
    }
  })
  const trigger = page.getByRole('button', { name: /^主题/ })
  const dark = page.locator('[data-command="view.theme.dark"]')
  await trigger.press('ArrowDown')
  await expect(page.locator('[data-command="view.theme.light"]')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(dark).toBeFocused()
  await page.keyboard.press('Space')
  await expect(page.locator('html')).toHaveAttribute('theme-mode', 'dark')
  await expect(trigger).toBeFocused()
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')

  await trigger.press('ArrowUp')
  await expect(page.locator('[data-command="view.theme.system"]')).toBeFocused()
  await expect(dark).toHaveAttribute('aria-checked', 'true')
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
  await expect
    .poll(() => events)
    .toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^command:before .*view\.theme\.dark/),
        expect.stringMatching(/^command:after .*view\.theme\.dark/),
      ]),
    )
})

test('opens submenus for hover and keyboard focus without retaining mouse focus', async ({
  page,
}) => {
  const menuButton = page.locator('[data-menu-label="排版"]')
  await menuButton.click()
  const trigger = menuButton
    .locator('..')
    .getByRole('button', { exact: true, name: '图层' })
  const submenuItem = page.locator('[data-command="element.bringForward"]')

  await trigger.hover()
  await expect(submenuItem).toBeVisible()
  await trigger.click()
  await page.mouse.move(0, 999)
  await expect(submenuItem).toBeHidden()

  await page.keyboard.press('Tab')
  await trigger.focus()
  await expect(submenuItem).toBeVisible()
})

test('lets clicks pass through locked elements and restores them after unlocking', async ({
  page,
}) => {
  const ids = await page.evaluate(() => {
    const store = window.__designer.store()
    const bounds = { height: 35, width: 60, x: 20, y: 20 }
    const lower = store.element.add('rect', bounds)
    const upper = store.element.add('line', {
      points: [
        { x: 20, y: 37.5 },
        { x: 80, y: 37.5 },
      ],
    })
    if (!lower || !upper) {
      throw new Error('Missing overlapping element fixtures')
    }
    store.element.update(upper.id, { locked: true })
    store.selection.clear()
    return { lower: lower.id, upper: upper.id }
  })
  const lower = page.locator(`[data-element-id="${ids.lower}"]`)
  const upper = page.locator(`[data-element-id="${ids.upper}"]`)
  const lowerBounds = await lower.boundingBox()
  const lineBounds = await upper.locator('div').last().boundingBox()
  if (!lowerBounds || !lineBounds) {
    throw new Error('Missing overlapping element bounds')
  }
  expect(lowerBounds.x + lowerBounds.width / 2).toBeCloseTo(
    lineBounds.x + lineBounds.width / 2,
    0,
  )
  expect(lowerBounds.y + lowerBounds.height / 2).toBeCloseTo(
    lineBounds.y + lineBounds.height / 2,
    0,
  )

  await lower.click()
  await expect
    .poll(() => page.evaluate(() => window.__designer.store().selection.ids))
    .toEqual([ids.lower])

  await page.evaluate((id) => {
    const store = window.__designer.store()
    store.selection.clear()
    store.element.toggleFlag(id, 'locked')
  }, ids.upper)
  await upper.locator('div').last().click()
  await expect
    .poll(() => page.evaluate(() => window.__designer.store().selection.ids))
    .toEqual([ids.upper])
})

test('toggles a canvas element with Shift without emitting drag events', async ({
  page,
}) => {
  const ids = await page.evaluate(() => {
    const store = window.__designer.store()
    const first = store.element.add('rect', {
      height: 20,
      width: 35,
      x: 20,
      y: 20,
    })
    const second = store.element.add('rect', {
      height: 20,
      width: 35,
      x: 65,
      y: 20,
    })
    if (!first || !second) {
      throw new Error('Missing selection fixtures')
    }
    store.selection.clear()
    return { first: first.id, second: second.id }
  })
  const interactionEvents: string[] = []
  page.on('console', (message) => {
    const event = message.text().split(' ')[0]
    if (['drag:end', 'drag:start', 'selection:changed'].includes(event)) {
      interactionEvents.push(event)
    }
  })
  const first = page.locator(`[data-element-id="${ids.first}"]`)
  const second = page.locator(`[data-element-id="${ids.second}"]`)
  await first.click()
  await second.click({ modifiers: ['Shift'] })
  await expect
    .poll(() => page.evaluate(() => window.__designer.store().selection.ids))
    .toEqual([ids.first, ids.second])
  await second.click({ modifiers: ['Shift'] })
  await expect
    .poll(() => page.evaluate(() => window.__designer.store().selection.ids))
    .toEqual([ids.first])
  expect(interactionEvents).toEqual(Array<string>(3).fill('selection:changed'))
})

test('inserts a variable when a higher layer overlaps the inline text toolbar', async ({
  page,
}) => {
  const ids = await page.evaluate(() => {
    const store = window.__designer.store()
    const text = store.element.add('text', {
      height: 24,
      width: 85,
      x: 20,
      y: 55,
    })
    const upper = store.element.add('rect', {
      height: 25,
      width: 25,
      x: 90,
      y: 40,
    })
    if (!text || !upper) {
      throw new Error('Missing overlapping element fixtures')
    }
    store.element.updateProps(text.id, { text: 'Original' })
    store.view.setZoom(1)
    return { text: text.id, upper: upper.id }
  })
  const text = page.locator(`[data-element-id="${ids.text}"]`)
  const editor = text.locator('[contenteditable="true"]')
  await text.dblclick()
  await text.getByRole('button', { name: '插入变量' }).click({ timeout: 5000 })

  const picker = page.locator('[data-test-part="binding-picker"]')
  await picker.getByRole('button', { name: '当前页码' }).click()
  await picker.getByRole('button', { name: '应用' }).click()
  await editor.press('Control+Enter')
  await expect
    .poll(() => readText(page, ids.text))
    .toContain('{{ $document.pageNumber }}')

  const upper = page.locator(`[data-element-id="${ids.upper}"]`)
  await upper.click({ position: { x: 8, y: 75 } })
  await expect
    .poll(() => page.evaluate(() => window.__designer.store().selection.ids))
    .toEqual([ids.upper])
})

test('saves inline text on selection changes and keeps cancel and undo working', async ({
  page,
}) => {
  const ids = await page.evaluate(() => {
    const store = window.__designer.store()
    const text = store.element.add('text', { x: 20, y: 20 })
    const other = store.element.add('rect', { x: 20, y: 50 })
    if (!text || !other) {
      throw new Error('Missing editing fixtures')
    }
    store.element.updateProps(text.id, { text: 'Original' })
    store.selection.set([text.id])
    return { other: other.id, text: text.id }
  })
  const text = page.locator(`[data-element-id="${ids.text}"]`)
  await text.dblclick()
  const editor = text.locator('[contenteditable="true"]')
  await editor.fill('修改后的文本')
  await page.locator(`[data-element-id="${ids.other}"]`).click()
  await expect.poll(() => readText(page, ids.text)).toBe('修改后的文本')
  await page.evaluate(() => {
    const store = window.__designer.store()
    store.history.undo()
  })
  expect(await readText(page, ids.text)).toBe('Original')
  await page.evaluate(() => {
    window.__designer.store().history.redo()
  })
  await text.dblclick()
  await editor.fill('Cancelled')
  await editor.press('Escape')
  expect(await readText(page, ids.text)).toBe('修改后的文本')
  await text.dblclick()
  await editor.fill('Keyboard commit')
  await editor.press('Control+Enter')
  await expect.poll(() => readText(page, ids.text)).toBe('Keyboard commit')
})

test.describe('inline text deletion and line breaks', () => {
  async function openEditor(page: Page, source: string) {
    const id = await page.evaluate((text) => {
      const store = window.__designer.store()
      const node = store.element.add('text', {
        height: 24,
        width: 80,
        x: 20,
        y: 20,
      })
      if (!node) {
        throw new Error('Missing text fixture')
      }
      store.element.updateProps(node.id, { text })
      store.view.setZoom(1)
      return node.id
    }, source)
    const element = page.locator(`[data-element-id="${id}"]`)
    const editor = element.getByRole('textbox')
    await element.dblclick()
    await expect(editor).toBeFocused()
    return { editor, element, id }
  }

  async function expectSavedText(
    page: Page,
    { editor, element, id }: Awaited<ReturnType<typeof openEditor>>,
    expected: string,
  ) {
    const bounds = await element.boundingBox()
    if (!bounds) {
      throw new Error('Missing text geometry')
    }
    await page.mouse.click(bounds.x - 15, bounds.y - 15)
    await expect(editor).toHaveCount(0)
    await expect.poll(() => readText(page, id)).toBe(expected)

    await element.dblclick()
    await expect(editor).toBeFocused()
    await page.keyboard.type('X')
    await editor.press('Control+Enter')
    await expect.poll(() => readText(page, id)).toBe(`${expected}X`)
  }

  for (const { expected, keys, name, retype, source } of [
    {
      expected: 'Hello',
      keys: ['Control+a', 'Backspace'],
      name: 'clears with Backspace and retypes on the same line',
      retype: 'Hello',
      source: 'Original',
    },
    {
      expected: 'Hello',
      keys: ['Control+a', 'Delete'],
      name: 'clears with Delete and retypes on the same line',
      retype: 'Hello',
      source: 'Original',
    },
    {
      expected: 'Hello',
      keys: ['Backspace', 'Backspace', 'Backspace'],
      name: 'retypes after erasing text one character at a time',
      retype: 'Hello',
      source: 'ABC',
    },
    {
      expected: '',
      keys: ['Control+a', 'Backspace'],
      name: 'saves cleared text as an empty string',
      source: 'Original',
    },
    {
      expected: 'Hello',
      keys: ['Control+a', 'Backspace'],
      name: 'clears text, a variable chip, and a trailing line break together',
      retype: 'Hello',
      source: 'Original {{ $document.pageNumber }}\n',
    },
    {
      expected: 'Hello\n',
      keys: ['Backspace'],
      name: 'preserves the newline when deleting the last character on its line',
      source: 'Hello\nA',
    },
    {
      expected: 'Hello\n',
      keys: ['Backspace'],
      name: 'deletes exactly one of two consecutive trailing newlines',
      source: 'Hello\n\n',
    },
    {
      expected: 'Hello',
      keys: ['Backspace', 'Backspace'],
      name: 'allows deleting the last character and then its preceding newline',
      source: 'Hello\nA',
    },
    {
      expected: '',
      keys: ['Control+a', 'Backspace', 'Control+z', 'Control+y'],
      name: 'saves an empty string after undoing and redoing a full deletion',
      source: 'Original',
    },
    {
      expected: 'Hello\n',
      keys: ['Backspace', 'Control+z', 'Control+y'],
      name: 'preserves exactly one trailing newline after redoing a deletion',
      source: 'Hello\nA',
    },
  ]) {
    test(name, async ({ page }) => {
      const fixture = await openEditor(page, source)
      for (const key of keys) {
        await fixture.editor.press(key)
      }
      if (retype) {
        await page.keyboard.type(retype)
      }
      await expectSavedText(page, fixture, expected)
    })
  }

  test('keeps explicit blank lines and a trailing newline after clearing', async ({
    page,
  }) => {
    const fixture = await openEditor(page, 'Original')
    await fixture.editor.press('Control+a')
    await fixture.editor.press('Backspace')
    await page.keyboard.type('Hello')
    await fixture.editor.press('Enter')
    await fixture.editor.press('Shift+Enter')
    await page.keyboard.type('World')
    await fixture.editor.press('Enter')
    await expectSavedText(page, fixture, 'Hello\n\nWorld\n')
  })

  test('keeps pasted trailing newlines after clearing', async ({ page }) => {
    const fixture = await openEditor(page, 'Original')
    await fixture.editor.press('Control+a')
    await fixture.editor.press('Delete')
    await fixture.editor.evaluate((element) => {
      const clipboardData = new DataTransfer()
      clipboardData.setData('text/plain', 'Hello\n\n')
      element.dispatchEvent(
        new ClipboardEvent('paste', {
          bubbles: true,
          cancelable: true,
          clipboardData,
        }),
      )
    })
    await expectSavedText(page, fixture, 'Hello\n\n')
  })
})

test('keeps inline text editing active when clicking empty space inside its bounds', async ({
  page,
}) => {
  const id = await page.evaluate(() => {
    const store = window.__designer.store()
    const node = store.element.add('text', {
      height: 50,
      width: 80,
      x: 20,
      y: 20,
    })
    if (!node) {
      throw new Error('Missing text fixture')
    }
    store.element.updateProps(node.id, { padding: 2, text: 'Original' })
    store.selection.set([node.id])
    store.view.setTool('element:text')
    return node.id
  })
  const text = page.locator(`[data-element-id="${id}"]`)
  const editor = text.locator('[contenteditable="true"]')

  for (const verticalAlign of ['top', 'middle', 'bottom']) {
    await page.evaluate(
      ({ id, verticalAlign }) => {
        const store = window.__designer.store()
        store.element.updateProps(id, { verticalAlign })
      },
      { id, verticalAlign },
    )
    await text.dblclick()
    const bounds = await text.boundingBox()
    if (!bounds) {
      throw new Error('Missing text geometry')
    }
    const position = {
      x: bounds.x + bounds.width / 2,
      y: bounds.y + bounds.height * (verticalAlign === 'bottom' ? 0.2 : 0.8),
    }
    expect(
      await editor.evaluate((element, { x, y }) => {
        const hit = document.elementFromPoint(x, y)
        return hit === element && getComputedStyle(element).cursor === 'text'
      }, position),
    ).toBe(true)
    await page.mouse.click(position.x, position.y)
    await expect(editor).toBeFocused()
    await expect
      .poll(() =>
        page.evaluate(() => {
          return window.__designer.store().selection.editingId
        }),
      )
      .toBe(id)
    await editor.fill(`Edited ${verticalAlign}`)
    await page.mouse.click(bounds.x - 15, bounds.y - 15)
    await expect.poll(() => readText(page, id)).toBe(`Edited ${verticalAlign}`)
  }
})

test('keeps inline text and variables inside the element while zooming', async ({
  page,
}) => {
  const source = 'Page {{ $document.pageNumber }}'
  const id = await page.evaluate((text) => {
    const store = window.__designer.store()
    store.view.setZoom(1)
    const node = store.element.add('text', {
      height: 12,
      width: 80,
      x: 20,
      y: 20,
    })
    if (!node) {
      throw new Error('Missing text fixture')
    }
    store.element.updateProps(node.id, {
      padding: 1,
      text,
      verticalAlign: 'middle',
    })
    return node.id
  }, source)
  const text = page.locator(`[data-element-id="${id}"]`)
  const editor = text.getByRole('textbox')
  await text.dblclick()

  for (const zoom of [0.25, 0.5, 1.5, 1]) {
    await page.evaluate((zoom) => {
      window.__designer.store().view.setZoom(zoom)
    }, zoom)
    await expect(editor).toBeFocused()
    const elementBounds = await text.boundingBox()
    const editorBounds = await editor.boundingBox()
    if (!elementBounds || !editorBounds) {
      throw new Error('Missing inline text geometry')
    }
    expect(editorBounds.y).toBeGreaterThanOrEqual(elementBounds.y)
    expect(editorBounds.y + editorBounds.height).toBeLessThanOrEqual(
      elementBounds.y + elementBounds.height,
    )
    expect(editorBounds.height).toBeGreaterThanOrEqual(elementBounds.height - 2)
    const contentBounds = await editor.evaluate((element) => {
      const range = document.createRange()
      range.selectNodeContents(element)
      const { bottom, top } = range.getBoundingClientRect()
      return { bottom, top }
    })
    expect(contentBounds.top).toBeGreaterThanOrEqual(elementBounds.y)
    expect(contentBounds.bottom).toBeLessThanOrEqual(
      elementBounds.y + elementBounds.height,
    )
  }

  await page.keyboard.insertText('!')
  await editor.press('Control+Enter')
  await expect.poll(() => readText(page, id)).toBe(source + '!')
})

test('shows the data source of a variable in a repeat group', async ({
  page,
}) => {
  const id = await page.evaluate(() => {
    const store = window.__designer.store()
    store.view.setZoom(1)
    store.dataSource.upsert({
      key: 'batches',
      label: '交货批次',
      schema: [{ label: '交货批次号', name: 'batchNo', type: 'string' }],
      type: 'array',
    })
    store.dataSource.upsert({ key: 'orderNo', label: '订单号', type: 'string' })
    const node = store.element.add('text', {
      height: 30,
      width: 90,
      x: 25,
      y: 25,
    })
    if (!node) {
      throw new Error('Missing text element')
    }
    store.element.updateProps(node.id, { text: '{{ batchNo }} {{ orderNo }}' })
    store.repeatGroup.create(store.page.activeId, [node.id], {
      collection: 'batches',
    })
    return node.id
  })
  const text = page.locator(`[data-element-id="${id}"]`)
  await text.dblclick()
  const editor = text.getByRole('textbox')
  await editor.getByText('交货批次号', { exact: true }).click()
  const formatter = page.getByRole('dialog').filter({ hasText: '字段路径' })
  const source = formatter.locator(
    '[data-component="variable-formatter__source"]',
  )
  const sourceValue = source.getByTitle('交货批次 (batches)')
  await expect(source.getByText('来源', { exact: true })).toBeVisible()
  await expect(sourceValue).toBeVisible()
  await expect(formatter.locator('dl')).toHaveCSS('border-top-width', '1px')
  await expect
    .poll(async () => {
      const [pathBounds, sourceBounds, formatBounds] = await Promise.all([
        formatter.locator('code').boundingBox(),
        sourceValue.boundingBox(),
        formatter.getByText('格式化', { exact: true }).boundingBox(),
      ])
      if (!pathBounds || !sourceBounds || !formatBounds) {
        throw new Error('Missing variable formatter layout')
      }
      return {
        aligned: Math.abs(pathBounds.x - sourceBounds.x) <= 1,
        sameHeight: Math.abs(pathBounds.height - sourceBounds.height) <= 1,
        separate: formatBounds.y - (sourceBounds.y + sourceBounds.height) >= 12,
      }
    })
    .toEqual({ aligned: true, sameHeight: true, separate: true })
  await editor.getByText('订单号', { exact: true }).click()
  await expect(source.getByTitle('订单号 (orderNo)')).toBeVisible()
})

test('keeps the variable formatter anchored and focused during canvas zoom', async ({
  page,
}) => {
  const id = await page.evaluate(() => {
    const store = window.__designer.store()
    store.view.setZoom(1)
    const node = store.element.add('text', {
      height: 18,
      width: 100,
      x: 25,
      y: 25,
    })
    if (!node) {
      throw new Error('Missing text element')
    }
    store.element.updateProps(node.id, {
      text: '数量：{{ quantity | number:2 }}',
    })
    return node.id
  })
  const text = page.locator(`[data-element-id="${id}"]`)
  await text.dblclick()
  const chip = text.getByRole('textbox').getByText('quantity · 小数位与分组')
  await chip.click()
  const formatter = page.getByRole('dialog').filter({ hasText: '字段路径' })
  const digits = formatter.getByRole('textbox', { name: '小数位数' })
  await digits.fill('4')
  const popup = page.locator('[data-td-popup]').filter({ has: formatter })

  for (const deltaY of [180, -350]) {
    const before = await chip.boundingBox()
    if (!before) {
      throw new Error('Missing variable chip geometry')
    }
    const zoom = await page.evaluate(() => window.__designer.store().view.zoom)
    await chip.dispatchEvent('wheel', {
      clientX: before.x + before.width / 2,
      clientY: before.y + before.height / 2,
      ctrlKey: true,
      deltaY,
    })
    await expect
      .poll(() => page.evaluate(() => window.__designer.store().view.zoom))
      .not.toBe(zoom)
    await expect(chip).toBeInViewport()
    await expect(popup).toBeVisible()
    await expect(digits).toBeFocused()
    await expect(digits).toHaveValue('4')
    await expect
      .poll(async () => {
        const [chipBounds, popupBounds] = await Promise.all([
          chip.boundingBox(),
          popup.boundingBox(),
        ])
        if (!chipBounds || !popupBounds) {
          throw new Error('Missing variable popup geometry')
        }
        const verticalGap = Math.min(
          Math.abs(popupBounds.y - (chipBounds.y + chipBounds.height)),
          Math.abs(chipBounds.y - (popupBounds.y + popupBounds.height)),
        )
        return {
          horizontallyAligned: Math.abs(popupBounds.x - chipBounds.x) <= 2,
          verticallyAdjacent: verticalGap <= 12,
        }
      })
      .toEqual({ horizontallyAligned: true, verticallyAdjacent: true })
  }

  await formatter.getByRole('button', { name: '完成' }).click()
  await expect(popup).toBeHidden()
  await expect
    .poll(() => readText(page, id))
    .toBe('数量：{{ quantity | number:4 }}')
})

test('rejects invalid variable formatter drafts and restores the last integer', async ({
  page,
}) => {
  const id = await page.evaluate(() => {
    const store = window.__designer.store()
    const node = store.element.add('text', {
      height: 30,
      width: 80,
      x: 25,
      y: 25,
    })
    if (!node) {
      throw new Error('Missing text fixture')
    }
    store.element.updateProps(node.id, {
      text: '{{ $document.pageNumber | number:2 }}',
    })
    return node.id
  })
  const text = page.locator(`[data-element-id="${id}"]`)
  await text.dblclick()
  await text.locator('[data-expression]').click()
  const formatter = page
    .locator('[role="dialog"]')
    .filter({ hasText: '$document.pageNumber' })
  const digits = formatter.getByRole('textbox', { name: '小数位数' })
  await expect(digits).toHaveValue('2')
  for (const [value, message] of [
    ['99', '小于或等于 20'],
    ['-1', '大于或等于 0'],
    ['1.5', '请输入整数'],
    ['', '请输入有效数字'],
    ['abc', '请输入有效数字'],
  ]) {
    await digits.fill(value)
    await digits.press('Tab')
    await expect(formatter.getByRole('alert')).toContainText(message)
    await expect(digits).toHaveValue('2')
  }
  await digits.fill('4')
  await digits.press('Enter')
  await expect(formatter.getByRole('alert')).toHaveCount(0)
  await expect(digits).toHaveValue('4')
  const decimals = formatter.locator(
    '[data-component="decimal-display-fields"]',
  )
  await decimals.locator('.t-select').click()
  await page
    .locator('.t-select-option:visible')
    .getByText('最多', { exact: true })
    .click()
  await expect(digits).toHaveValue('4')
  const grouping = formatter.getByRole('switch', { name: '千分位' })
  await grouping.press('Space')
  await expect(grouping).toHaveAttribute('aria-checked', 'true')
  await formatter.getByRole('button', { name: /完成/ }).click()
  await expect
    .poll(() => readText(page, id))
    .toBe('{{ $document.pageNumber | number:4:0:true }}')
})

test('keeps the compact currency editor and its actions inside a short viewport', async ({
  page,
}) => {
  const id = await page.evaluate(() => {
    const store = window.__designer.store()
    store.view.setZoom(1)
    const node = store.element.add('text', {
      height: 24,
      width: 90,
      x: 25,
      y: 25,
    })
    if (!node) {
      throw new Error('Missing text fixture')
    }
    store.element.updateProps(node.id, { text: '{{ amount | currency:¥:2 }}' })
    return node.id
  })
  const text = page.locator(`[data-element-id="${id}"]`)
  await text.dblclick()
  await text.locator('[data-expression]').click()
  const formatter = page.getByRole('dialog').filter({ hasText: '字段路径' })
  const decimals = formatter.locator(
    '[data-component="decimal-display-fields"]',
  )
  const done = formatter.getByRole('button', { name: '完成' })
  await expect(decimals.locator('.t-input-number input')).toHaveCount(1)
  await expect(formatter.getByText('¥1,234.50', { exact: true })).toBeVisible()
  await decimals.locator('.t-select').click()
  await page
    .locator('.t-select-option:visible')
    .getByText('范围', { exact: true })
    .click()
  await expect(decimals.locator('.t-input-number input')).toHaveCount(2)
  await expect(
    formatter.getByText('¥1,234.5679', { exact: true }),
  ).toBeVisible()
  await page.setViewportSize({ height: 400, width: 720 })
  await expect(done).toBeInViewport({ ratio: 1 })
  await done.click()
  await expect
    .poll(() => readText(page, id))
    .toBe('{{ amount | currency:¥:4:2 }}')
})

test('edits an Excel variable format code without saving invalid drafts', async ({
  page,
}) => {
  const id = await page.evaluate(() => {
    const store = window.__designer.store()
    const node = store.element.add('text', {
      height: 30,
      width: 80,
      x: 25,
      y: 25,
    })
    if (!node) {
      throw new Error('Missing text fixture')
    }
    store.element.updateProps(node.id, { text: '{{ $document.pageNumber }}' })
    return node.id
  })
  const text = page.locator(`[data-element-id="${id}"]`)
  await text.dblclick()
  await text.locator('[data-expression]').click()
  const formatter = page
    .getByRole('dialog')
    .filter({ hasText: '$document.pageNumber' })
  await formatter.locator('.t-select').click()
  await page.getByText('自定义（Excel）', { exact: true }).click()

  const code = formatter.getByRole('textbox', { name: 'Excel 格式码' })
  await expect(code).toHaveValue('General')
  await code.fill('[broken]')
  await code.press('Tab')
  await expect(formatter.getByRole('alert')).toContainText('格式码无效')
  await expect(formatter.getByRole('button', { name: '完成' })).toBeDisabled()
  await expect(text.locator('[data-expression]')).toHaveAttribute(
    'data-expression',
    '{{ $document.pageNumber | excel:General }}',
  )

  const pattern = '00000" a:b|c"'
  await code.fill(pattern)
  await formatter.getByRole('button', { name: '完成' }).click()
  await expect(formatter).toBeHidden()
  await expect
    .poll(() => readText(page, id))
    .toBe(`{{ $document.pageNumber | excel:${pattern} }}`)
})

test('keeps the panned canvas stationary when entering text editing at 318%', async ({
  page,
}) => {
  const id = await page.evaluate(() => {
    const store = window.__designer.store()
    store.view.setZoom(3.18)
    const node = store.element.add('text', {
      height: 45,
      width: 176,
      x: 16,
      y: 15,
    })
    if (!node) {
      throw new Error('Missing text fixture')
    }
    store.element.updateProps(node.id, {
      padding: 2,
      text: 'Editable text',
      textAlign: 'right',
      verticalAlign: 'middle',
    })
    return node.id
  })
  const canvas = page.locator('[data-tutorial-control="canvas-background"]')
  const text = page.locator(`[data-element-id="${id}"]`)
  const point = await text.evaluate((element) => {
    const canvas = element.closest<HTMLElement>(
      '[data-tutorial-control="canvas-background"]',
    )
    if (!canvas) {
      throw new Error('Missing canvas viewport')
    }
    const viewport = canvas.getBoundingClientRect()
    const bounds = element.getBoundingClientRect()
    canvas.scrollLeft += bounds.right - viewport.right + 80
    canvas.scrollTop += bounds.top - viewport.top - 100
    const panned = element.getBoundingClientRect()
    return { x: panned.right - 8, y: panned.top + panned.height / 2 }
  })
  const scroll = () =>
    canvas.evaluate(({ scrollLeft, scrollTop }) => {
      return { scrollLeft, scrollTop }
    })
  const before = await scroll()
  expect(before.scrollLeft).toBeGreaterThan(0)
  await page.mouse.dblclick(point.x, point.y)
  const editor = text.getByRole('textbox')
  await expect(editor).toBeFocused()
  expect(await scroll()).toEqual(before)
  expect(
    await editor.evaluate((element) => {
      const selection = document.getSelection()
      if (!selection?.isCollapsed || !selection.rangeCount) {
        return false
      }
      const { height, left, top } = selection
        .getRangeAt(0)
        .getBoundingClientRect()
      return (
        height > 0 &&
        element.contains(document.elementFromPoint(left - 1, top + height / 2))
      )
    }),
  ).toBe(true)
  await page.keyboard.insertText('!')
  expect(await scroll()).toEqual(before)
  await editor.press('Control+Enter')
  await expect.poll(() => readText(page, id)).toBe('Editable text!')
})

test('opens inline text editing at the visible end of overflowing content', async ({
  page,
}) => {
  const source = 'Line of text\n'.repeat(25) + '{{ $document.pageNumber }}\n'
  const id = await page.evaluate((text) => {
    const ctx = window.__designer
    const store = ctx.store()
    const node = store.element.add('text', {
      height: 18,
      width: 80,
      x: 20,
      y: 20,
    })
    if (!node) {
      throw new Error('Missing text fixture')
    }
    store.element.updateProps(node.id, { text, verticalAlign: 'bottom' })
    return node.id
  }, source)
  const text = page.locator(`[data-element-id="${id}"]`)
  await text.dblclick()
  const editor = text.locator('[contenteditable="true"]')
  await expect(editor).toBeFocused()
  expect(
    await editor.evaluate((element) => {
      const end = element.scrollHeight - element.clientHeight
      return end > 0 && Math.abs(element.scrollTop - end) <= 1
    }),
  ).toBe(true)
  await page.keyboard.insertText('Appended')
  await editor.press('Control+Enter')
  await expect.poll(() => readText(page, id)).toBe(source + 'Appended')
})

test('keeps a snug single line free of scrollbars across zoom levels', async ({
  page,
}) => {
  const id = await page.evaluate(() => {
    const store = window.__designer.store()
    const node = store.element.add('text', {
      height: 7.93,
      width: 27.2,
      x: 20,
      y: 20,
    })
    if (!node) {
      throw new Error('Missing text fixture')
    }
    store.element.updateProps(node.id, {
      fontFamily: 'Arial',
      fontSize: 12,
      lineHeight: 1.4,
      padding: 1,
      text: '1234567890',
    })
    store.view.setZoom(1)
    return node.id
  })
  const text = page.locator(`[data-element-id="${id}"]`)
  await text.dblclick()
  const editor = text.getByRole('textbox')
  await expect(editor).toBeFocused()
  for (const zoom of [1, 0.75, 1.1, 1.25, 1.5, 2, 3.18, 4]) {
    await page.evaluate(
      (scale) => window.__designer.store().view.setZoom(scale),
      zoom,
    )
    await expect
      .poll(
        () =>
          editor.evaluate((element) => {
            return element.scrollHeight - element.clientHeight
          }),
        { message: `vertical overflow at zoom ${zoom}` },
      )
      .toBe(0)
  }
})

test('fills the inline editor width and keeps the scrollbar thickness across zoom levels', async ({
  page,
}) => {
  const id = await page.evaluate(() => {
    const store = window.__designer.store()
    const node = store.element.add('text', {
      height: 18,
      width: 80,
      x: 20,
      y: 20,
    })
    if (!node) {
      throw new Error('Missing text fixture')
    }
    store.element.updateProps(node.id, { text: 'Line of text\n'.repeat(25) })
    return node.id
  })
  const text = page.locator(`[data-element-id="${id}"]`)
  await text.dblclick()
  const field = text.locator('[data-part="variable-text-canvas-editor"]')
  const editor = field.getByRole('textbox')
  await expect(editor).toBeFocused()
  for (const zoom of [0.5, 1, 1.5]) {
    await page.evaluate((zoom) => {
      window.__designer.store().view.setZoom(zoom)
    }, zoom)
    await expect
      .poll(() => {
        return editor.evaluate((element) => {
          const field = element.parentElement
          return (
            element instanceof HTMLElement &&
            element.offsetWidth === field?.clientWidth &&
            element.scrollHeight > element.clientHeight
          )
        })
      })
      .toBe(true)
    await expect
      .poll(async () => {
        const width = await editor.evaluate((element) => {
          return getComputedStyle(element, '::-webkit-scrollbar').width
        })
        return Number.parseFloat(width) * zoom
      })
      .toBeCloseTo(10)
  }
})

test('keeps a fixed-size canvas variable button at the caret across zoom levels and after a chip', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
  await page.evaluate(async () => {
    const ctx = window.__designer
    await ctx.commands.execute('view.theme.dark')
  })
  const id = await page.evaluate(() => {
    const store = window.__designer.store()
    store.page.update(store.page.activeId, {
      height: 30,
      templateId: 'template-none',
      width: 50,
    })
    const node = store.element.add('text', {
      height: 12,
      width: 40,
      x: 5,
      y: 9,
    })
    if (!node) {
      throw new Error('Missing text fixture')
    }
    store.element.updateProps(node.id, {
      background: '#ff0000',
      text: 'Original',
    })
    store.selection.set([node.id])
    store.view.setZoom(1)
    return node.id
  })
  const text = page.locator(`[data-element-id="${id}"]`)
  await text.dblclick()
  const field = text.locator('[data-part="variable-text-canvas-editor"]')
  const editor = field.locator('[data-component="variable-text__editor"]')
  const actions = field.locator('[data-component="variable-text__actions"]')
  await expect(field).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(editor).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await editor.press('End')
  await page.evaluate(() => window.__designer.store().view.setZoom(1))
  await editor.evaluate((element) =>
    element.scrollIntoView({ block: 'center', inline: 'center' }),
  )
  await expect(actions).toBeVisible()
  const initial = await actions.boundingBox()
  const initialIcon = await actions.locator('svg').boundingBox()
  expect(initialIcon?.height).toBeGreaterThan(0)
  expect(initial?.height).toBeGreaterThan(20)
  expect(initial?.height).toBeLessThan(28)
  for (const zoom of [0.25, 0.5, 1.5, 2, 3, 4, 8, 1]) {
    await page.evaluate((zoom) => {
      const ctx = window.__designer
      ctx.store().view.setZoom(zoom)
    }, zoom)
    await editor.evaluate((element) =>
      element.scrollIntoView({ block: 'center', inline: 'center' }),
    )
    await expect(actions).toBeVisible()
    await expect
      .poll(() =>
        actions.evaluate((button) => {
          const caret = document
            .getSelection()
            ?.getRangeAt(0)
            .getBoundingClientRect()
          const rect = button.getBoundingClientRect()
          return caret ? Math.abs(caret.left - rect.left) : Infinity
        }),
      )
      .toBeLessThan(2)
    const bounds = await actions.boundingBox()
    const icon = await actions.locator('svg').boundingBox()
    expect(icon?.height).toBe(initialIcon?.height)
    expect(bounds?.height).toBe(initial?.height)
    expect(bounds?.width).toBe(initial?.width)
  }
  const end = await actions.boundingBox()
  await editor.press('Home')
  await expect
    .poll(async () => {
      const start = await actions.boundingBox()
      return start && end ? end.x - start.x : 0
    })
    .toBeGreaterThan(10)
  await editor.press('End')
  await expect
    .poll(async () => {
      const restored = await actions.boundingBox()
      return restored && end ? Math.abs(restored.x - end.x) : Infinity
    })
    .toBeLessThan(2)
  await field.getByRole('button', { name: '插入变量' }).click()
  const picker = page.locator('[data-test-part="binding-picker"]')
  await expect(picker).toBeVisible()
  await picker.getByRole('button', { name: '当前页码' }).click()
  await picker.getByRole('button', { name: '应用' }).click()
  await expect(editor).toBeFocused()
  const chip = editor.locator('[data-component="variable-text__chip"]')
  await expect(chip).toHaveText('当前页码')
  await expect
    .poll(async () => {
      const caretAction = await actions.boundingBox()
      const variable = await chip.boundingBox()
      if (!caretAction || !variable) {
        return Infinity
      }
      return Math.abs(caretAction.x - variable.x - variable.width)
    })
    .toBeLessThan(2)
  await expect(chip).toHaveCSS('background-color', 'rgb(226, 238, 255)')
  await expect(chip).toHaveCSS('color', 'rgb(23, 74, 139)')
  await editor.press('Control+Enter')
  await expect
    .poll(() => readText(page, id))
    .toBe('Original{{ $document.pageNumber }}')
  const previewChip = text.locator(
    '[data-test-part="variable-text-preview"] [data-component="variable-text__chip"]',
  )
  await expect(previewChip).toHaveCSS('background-color', 'rgb(226, 238, 255)')
  await expect(previewChip).toHaveCSS('color', 'rgb(23, 74, 139)')
})

test('keeps table settings flat and separates alignment from inheritance', async ({
  page,
}) => {
  await page.evaluate(async () => {
    const ctx = window.__designer
    await ctx.commands.execute('view.theme.light')
    const store = ctx.store()
    const table = store.element.add('table')
    if (!table) {
      throw new Error('Missing table element')
    }
    store.element.updateProps(table.id, {
      overflow: { enabled: true },
      summary: { columns: {}, enabled: true },
    })
    store.selection.set([table.id])
    store.ui.openDialog('element')
  })

  const workspace = page.locator('[data-component="settings-workspace"]')
  const search = page.getByRole('searchbox', { name: '搜索设置名称' })
  const section = workspace.locator('[data-part="settings-workspace__section"]')

  await search.fill('表体文字样式')
  await expect(section).toHaveCSS('border-left-width', '1px')
  const horizontal = section.getByRole('group', {
    exact: true,
    name: '水平对齐',
  })
  const vertical = section.getByRole('group', { exact: true, name: '垂直对齐' })
  await expect(horizontal.getByRole('button')).toHaveCount(3)
  await expect(vertical.getByRole('button')).toHaveCount(3)
  await expect(
    horizontal.getByRole('button', { name: '左对齐' }),
  ).toHaveAttribute('aria-pressed', 'true')
  await expect(
    vertical.getByRole('button', { name: '垂直居中' }),
  ).toHaveAttribute('aria-pressed', 'true')
  const right = horizontal.getByRole('button', { name: '右对齐' })
  const top = vertical.getByRole('button', { name: '顶对齐' })
  await expect(right).toHaveCSS('border-top-style', 'solid')
  await expect(top).toHaveCSS('border-top-style', 'solid')
  await right.click()

  await search.fill('对齐与间距')
  const header = section.getByRole('group', { exact: true, name: '水平对齐' })
  const followColumn = section.getByRole('button', { name: '水平对齐：跟随列' })
  await expect(header.getByRole('button')).toHaveCount(3)
  await expect(followColumn).toHaveAttribute('aria-pressed', 'true')
  await expect(header.locator('[aria-pressed="true"]')).toHaveCount(0)
  await header.getByRole('button', { name: '左对齐' }).click()
  await expect(followColumn).toHaveAttribute('aria-pressed', 'false')
  await followColumn.click()
  await expect(header.locator('[aria-pressed="true"]')).toHaveCount(0)

  await search.fill('汇总行样式')
  const summary = section.getByRole('group', { exact: true, name: '水平对齐' })
  const followBody = section.getByRole('button', {
    exact: true,
    name: '水平对齐：跟随表体',
  })
  const summaryRight = summary.getByRole('button', { name: '右对齐' })
  await expect(followBody).toHaveAttribute('aria-pressed', 'true')
  await expect(summaryRight).toHaveAttribute('aria-pressed', 'true')
  await summaryRight.click()
  await expect(followBody).toHaveAttribute('aria-pressed', 'false')
  await summary.getByRole('button', { name: '左对齐' }).click()
  await followBody.click()
  await expect(followBody).toHaveAttribute('aria-pressed', 'true')
  await expect(summaryRight).toHaveAttribute('aria-pressed', 'true')

  await search.fill('提示水平对齐')
  await expect(
    section.getByRole('button', { name: '提示水平对齐：跟随表体' }),
  ).toHaveAttribute('aria-pressed', 'true')
  await expect(
    section
      .getByRole('group', { name: '提示水平对齐' })
      .getByRole('button', { name: '右对齐' }),
  ).toHaveAttribute('aria-pressed', 'true')
})

test('applies text alignment directly with icon buttons', async ({ page }) => {
  const id = await page.evaluate(() => {
    const store = window.__designer.store()
    const node = store.element.add('text')
    if (!node) {
      throw new Error('Missing text fixture')
    }
    store.selection.set([node.id])
    store.ui.openDialog('element')
    return node.id
  })
  const dialog = page.locator('[data-dialog-host][data-dialog-active="true"]')
  await dialog
    .locator('[data-dialog-tab]')
    .getByText('对齐与颜色', { exact: true })
    .click()
  const horizontal = dialog.getByRole('group', {
    exact: true,
    name: '水平对齐',
  })
  const vertical = dialog.getByRole('group', { exact: true, name: '垂直对齐' })
  const alignmentLayout = await dialog.evaluate((element) => {
    return ['textAlign', 'verticalAlign', 'color'].map((key) => {
      const field = element.querySelector(`[data-inspector-key="${key}"]`)
      const input = field?.querySelector(
        '[data-component="designer-field__control"]',
      )
      return {
        horizontal: Boolean(field?.querySelector('.t-form__label--right')),
        x: input?.getBoundingClientRect().x,
        y: input?.getBoundingClientRect().y ?? 0,
      }
    })
  })
  const [horizontalRow, verticalRow, colorRow] = alignmentLayout
  expect(
    alignmentLayout.every((row) => row.horizontal && row.x === colorRow.x),
  ).toBe(true)
  expect(verticalRow.y).toBeGreaterThan(horizontalRow.y)
  expect(colorRow.y).toBeGreaterThan(verticalRow.y)
  await expect(
    horizontal.getByRole('button', { name: '左对齐' }),
  ).toHaveAttribute('aria-pressed', 'true')
  const justify = horizontal.getByRole('button', { name: '两端对齐' })
  const bottom = vertical.getByRole('button', { name: '底对齐' })
  for (const button of [justify, bottom]) {
    await expect(button).toHaveCSS('border-top-width', '1px')
    await expect(button).toHaveCSS('border-top-style', 'solid')
    await expect(button).not.toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)')
  }
  await justify.focus()
  await justify.press('Space')
  await bottom.click()
  await expect(justify).toHaveAttribute('aria-pressed', 'true')
  await expect(bottom).toHaveAttribute('aria-pressed', 'true')
  const props = await page.evaluate(
    (id) => window.__designer.store().element.get(id)?.props,
    id,
  )
  expect(props).toMatchObject({ textAlign: 'justify', verticalAlign: 'bottom' })
})

test('keeps continuous and composed text input in element settings', async ({
  page,
}) => {
  const id = await page.evaluate(() => {
    const store = window.__designer.store()
    const node = store.element.add('text')
    if (!node) {
      throw new Error('Missing text fixture')
    }
    store.element.updateProps(node.id, { text: 'Original' })
    store.selection.set([node.id])
    store.ui.openDialog('element')
    return node.id
  })
  const dialog = page.locator('[data-dialog-host][data-dialog-active="true"]')
  await dialog.getByText('文本', { exact: true }).last().click()
  const editor = dialog.locator(
    '[data-inspector-key="text"] [contenteditable="true"]',
  )
  const field = editor.locator('..')
  const actions = field.locator('[data-component="variable-text__actions"]')
  await editor.focus()
  await expect(actions).toBeVisible()
  const actionsBounds = await actions.boundingBox()
  expect(actionsBounds?.height).toBeLessThanOrEqual(32)
  await editor.fill('')
  await editor.pressSequentially('abcdefghijklmnopqrstuvwxyz0123456789')
  await page.keyboard.insertText('连续中文输入')
  await expect(editor).toHaveText(
    'abcdefghijklmnopqrstuvwxyz0123456789连续中文输入',
  )
  await editor.evaluate((element) => {
    element.dispatchEvent(
      new CompositionEvent('compositionstart', { bubbles: true }),
    )
    element.textContent += '组合输入'
    element.dispatchEvent(
      new InputEvent('input', {
        bubbles: true,
        data: '组合输入',
        inputType: 'insertCompositionText',
        isComposing: true,
      }),
    )
    element.dispatchEvent(
      new CompositionEvent('compositionend', {
        bubbles: true,
        data: '组合输入',
      }),
    )
  })
  const expected = 'abcdefghijklmnopqrstuvwxyz0123456789连续中文输入组合输入'
  await expect(editor).toHaveText(expected)
  await expect.poll(() => readText(page, id)).toBe(expected)
  await dialog.getByRole('button', { exact: true, name: '确认' }).click()
  expect(await readText(page, id)).toBe(expected)
  await page.evaluate(() => {
    window.__designer.store().history.undo()
  })
  expect(await readText(page, id)).toBe('Original')
})

test('holds an element on one axis until Shift is released', async ({
  page,
}) => {
  const id = await page.evaluate(() => {
    const store = window.__designer.store()
    store.view.setZoom(1)
    store.view.updateSettings({
      gridSize: 10,
      snapToElements: false,
      snapToGrid: true,
      snapToGuides: false,
      snapToMargins: false,
    })
    const node = store.element.add('rect', {
      height: 20,
      width: 20,
      x: 23,
      y: 27,
    })
    if (!node) {
      throw new Error('Missing rectangle fixture')
    }
    store.selection.set([node.id])
    return node.id
  })
  const element = page.locator(`[data-element-id="${id}"]`)
  await element.scrollIntoViewIfNeeded()
  const bounds = await element.boundingBox()
  if (!bounds) {
    throw new Error('Missing rectangle bounds')
  }
  const startX = bounds.x + bounds.width / 2
  const startY = bounds.y + bounds.height / 2
  const position = () =>
    page.evaluate((nodeId) => {
      const node = window.__designer.store().element.get(nodeId)
      return { x: node?.x, y: node?.y }
    }, id)

  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.keyboard.down('Shift')
  await page.mouse.move(startX + 75, startY + 15, { steps: 6 })
  await expect.poll(position).toEqual({ x: 40, y: 27 })
  await page.mouse.move(startX + 75, startY + 110, { steps: 6 })
  await expect.poll(position).toEqual({ x: 40, y: 27 })
  await page.keyboard.up('Shift')
  await expect.poll(position).not.toMatchObject({ y: 27 })
  await page.mouse.up()
})

test('keeps rotated elements aligned with their controls while dragging at different zooms', async ({
  page,
}) => {
  const id = await page.evaluate(() => {
    const store = window.__designer.store()
    const node = store.element.add('rect', {
      height: 16,
      rotation: 27,
      width: 30,
      x: 25,
      y: 25,
    })
    if (!node) {
      throw new Error('Missing drag fixture')
    }
    store.view.updateSettings({
      snapToElements: false,
      snapToGrid: false,
      snapToGuides: false,
      snapToMargins: false,
    })
    store.selection.set([node.id])
    return node.id
  })
  for (const zoom of [0.75, 1.25]) {
    await page.evaluate(
      ({ id, zoom }) => {
        const store = window.__designer.store()
        store.selection.set([id])
        store.view.setZoom(zoom)
      },
      { id, zoom },
    )
    const element = page.locator(`[data-element-id="${id}"]`)
    await element.scrollIntoViewIfNeeded()
    const selection = page.locator('.z-canvas-selection').first()
    const start = await element.boundingBox()
    expect(start).toBeTruthy()
    if (!start) {
      throw new Error('Missing element geometry')
    }
    await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2)
    await page.mouse.down()
    await page.mouse.move(
      start.x + start.width / 2 + 48,
      start.y + start.height / 2 + 32,
      { steps: 12 },
    )
    await page.mouse.up()
    const moved = await element.boundingBox()
    const controls = await selection.boundingBox()
    if (!moved || !controls) {
      throw new Error('Missing moved element or selection geometry')
    }
    expect(moved?.x).toBeCloseTo(start.x + 48, 0)
    expect(moved?.y).toBeCloseTo(start.y + 32, 0)
    expect(controls.x).toBeCloseTo(moved.x, 0)
    expect(controls.y).toBeCloseTo(moved.y, 0)
    expect(controls.width).toBeCloseTo(moved.width, 0)
    expect(controls.height).toBeCloseTo(moved.height, 0)
    await page.evaluate(() => {
      window.__designer.store().history.undo()
    })
    const restored = await element.boundingBox()
    expect(restored?.x).toBeCloseTo(start.x, 0)
    expect(restored?.y).toBeCloseTo(start.y, 0)
  }
})

test('uses the default panel layout on startup and reset while restoring a saved layout', async ({
  page,
}) => {
  const columns = page.locator(
    '[data-panel-workspace] [data-test-part="panel-column"]',
  )
  const pages = columns.nth(0)
  const inspector = columns.nth(1)
  async function expectDefaultLayout(): Promise<void> {
    await expect(columns).toHaveCount(2)
    await expect(pages).toHaveAttribute('data-dock-collapsed', 'true')
    await expect(pages.locator('[data-dock-tab]')).toHaveAttribute(
      'data-dock-tab',
      'pages',
    )
    await expect(inspector).toHaveAttribute('data-dock-collapsed', 'false')
    await expect(inspector.locator('[data-dock-tab]')).toHaveText([
      '属性',
      '文档',
      '图层',
    ])
  }

  await expectDefaultLayout()
  await expandPagesColumn(page)
  await expect(pages.locator('[data-panel-content="pages"]')).toBeVisible()
  await page.reload()
  await expect(pages).toHaveAttribute('data-dock-collapsed', 'false')
  await expect(pages.locator('[data-panel-content="pages"]')).toBeVisible()

  await page.locator('[data-menu-label="视图"]').click()
  await page.getByRole('button', { exact: true, name: '重置面板布局' }).click()
  await expectDefaultLayout()
  await page.reload()
  await expectDefaultLayout()
})

test('locates a page on the canvas when its row is clicked', async ({
  page,
}) => {
  const { firstId, secondId } = await page.evaluate(() => {
    const store = window.__designer.store()
    const firstId = store.page.activeId
    const second = store.page.add(100, 50, 'Lower page')
    store.page.move(second.id, { x: 0, y: 500 })
    store.page.setActive(firstId)
    store.view.setZoom(1)
    return { firstId, secondId: second.id }
  })

  const firstPage = page.locator(`[data-page-surface="${firstId}"]`)
  const secondPage = page.locator(`[data-page-surface="${secondId}"]`)
  await expandPagesColumn(page)
  const firstRow = page.locator(`[data-page-row="${firstId}"]`)
  const secondRow = page.locator(`[data-page-row="${secondId}"]`)
  await expect(secondPage).not.toBeInViewport()
  await secondRow.getByRole('button', { name: /Lower page/ }).click()
  await expect(secondRow).toHaveAttribute('data-active', 'true')
  await expect(secondPage).toBeInViewport({ ratio: 0.5 })

  await firstRow.locator('[data-component="pages-panel__primary"]').click()
  await expect(firstRow).toHaveAttribute('data-active', 'true')
  await expect(firstPage).toBeInViewport({ ratio: 0.4 })
})

test('switches Inspector tabs by keyboard and persists section collapse', async ({
  page,
}) => {
  const controlTab = page.locator('[data-dock-tab="control"]')
  const documentTab = page.locator('[data-dock-tab="document"]')
  const group = page.locator('[data-dock-group]').filter({ has: controlTab })
  const collapse = group.getByRole('button', { name: '折叠面板' })
  const expand = group.getByRole('button', { name: '展开面板' })
  const control = page.locator('[data-panel-content="control"]')
  const document = page.locator('[data-panel-content="document"]')
  await expandPagesColumn(page)
  const pages = page.locator('[data-panel-content="pages"]')
  const layers = page.locator('[data-panel-content="layers"]')
  await expect(controlTab).toHaveText('属性')
  await expect(control.getByText('未选中元素')).toBeVisible()
  await documentTab.click()
  await expect(document.getByText('1 页', { exact: true })).toBeVisible()
  await expect(pages.locator('[aria-current="page"]')).toHaveCount(1)

  const before = await layers.evaluate((element) => element.clientHeight)
  await collapse.click()
  await expect(expand).toHaveAttribute('aria-expanded', 'false')
  await expect(document).toBeHidden()
  expect(
    await layers.evaluate((element) => element.clientHeight),
  ).toBeGreaterThan(before)

  const pageTab = pages.getByRole('tab', { exact: true, name: '页面' })
  const templateTab = pages.getByRole('tab', { exact: true, name: '模板' })
  await pageTab.focus()
  await pageTab.press('ArrowRight')
  await expect(templateTab).toBeFocused()
  await expect(templateTab).toHaveAttribute('aria-selected', 'true')
  await expect(pages.locator('[data-page-row]')).toBeHidden()
  const addedTemplate = page.waitForEvent('console', {
    predicate: (message) => message.text().startsWith('template:added '),
  })
  await pages.getByRole('button', { exact: true, name: '新建模板' }).click()
  await addedTemplate
  await expect(pages.locator('[data-template-id]')).toHaveCount(2)

  await page.reload()
  await expect(expand).toHaveAttribute('aria-expanded', 'false')
  await expand.click()
  await expect(document).toBeVisible()
})

test('previews only the dragged Inspector section in its current state', async ({
  page,
}) => {
  const header = page.locator('[data-dock-tab="control"]')
  const section = page.locator('[data-dock-group]').filter({ has: header })
  const gripHandle = section.locator('[data-test-part="panel-group__grip"]')
  const preview = page.locator(
    '[data-part="panel-dock__floating"][data-dragging="true"]',
  )
  for (const expanded of [true, false]) {
    if (!expanded) {
      await section.getByRole('button', { name: '折叠面板' }).click()
    }
    const bounds = await section.boundingBox()
    const grip = await gripHandle.boundingBox()
    if (!bounds || !grip) {
      throw new Error('Missing Inspector section bounds')
    }
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2)
    await page.mouse.down()
    await page.mouse.move(grip.x - 260, grip.y + 50, { steps: 5 })
    await expect(preview).toBeVisible()
    await expect(
      preview.locator('[data-test-part="panel-column__bar"]'),
    ).toHaveCount(0)
    await expect(preview.locator('[data-dock-tab="control"]')).toHaveAttribute(
      'aria-selected',
      'true',
    )
    await expect(preview.locator('[data-dock-tab="document"]')).toHaveAttribute(
      'aria-selected',
      'false',
    )
    await expect(preview.locator('[aria-expanded]')).toHaveAttribute(
      'aria-expanded',
      String(expanded),
    )
    const previewContent = preview.locator('[data-panel-content="control"]')
    if (expanded) {
      await expect(previewContent).toBeVisible()
    } else {
      await expect(previewContent).toBeHidden()
    }
    const previewBounds = await preview.boundingBox()
    expect(previewBounds?.height).toBeCloseTo(bounds.height, 0)
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await expect(preview).toHaveCount(0)
  }
})

test('paints the dragged Inspector above an overlapping drop target', async ({
  page,
}) => {
  const documentTab = page.locator('[data-dock-tab="control"]')
  const layersTab = page.locator('[data-dock-tab="layers"]')
  const target = page.locator('[data-dock-group]').filter({ has: layersTab })
  const dragged = page.locator(
    '[data-part="panel-dock__floating"][data-dragging="true"]',
  )
  const placeholder = page.locator('[data-component="panel-dock__preview"]')
  const grip = await documentTab.boundingBox()
  if (!grip) {
    throw new Error('Missing document panel header')
  }

  await page.mouse.move(grip.x + 50, grip.y + grip.height / 2)
  await page.mouse.down()
  await page.mouse.move(grip.x - 240, grip.y + 50, { steps: 5 })
  await expect(dragged).toBeVisible()
  const bounds = await target.boundingBox()
  if (!bounds) {
    throw new Error('Missing layers drop target')
  }

  const position = { x: bounds.x + bounds.width / 2, y: bounds.y + 90 }
  await page.mouse.move(position.x, position.y, { steps: 5 })
  await expect(placeholder).toBeVisible()
  await expect(placeholder).not.toHaveClass(/--insertion/)
  await expect(dragged.locator('[data-dock-tab="control"]')).toHaveText('属性')
  await expect(placeholder).toHaveCSS('pointer-events', 'none')
  await expect(dragged).toHaveCSS('pointer-events', 'none')
  await expect(dragged).toHaveCSS('opacity', '0.6')

  const paintOrder = await page.evaluate(({ x, y }) => {
    const draggedPanel = document.querySelector<HTMLElement>(
      '[data-part="panel-dock__floating"][data-dragging="true"]',
    )
    const dropTarget = document.querySelector<HTMLElement>(
      '[data-component="panel-dock__preview"]',
    )
    if (!draggedPanel || !dropTarget) {
      throw new Error('Missing overlapping drag feedback')
    }
    draggedPanel.style.pointerEvents = 'auto'
    dropTarget.style.pointerEvents = 'auto'
    try {
      return document
        .elementsFromPoint(x, y)
        .filter((element) => {
          return element === draggedPanel || element === dropTarget
        })
        .map((element) => (element === draggedPanel ? 'panel' : 'target'))
    } finally {
      draggedPanel.style.removeProperty('pointer-events')
      dropTarget.style.removeProperty('pointer-events')
    }
  }, position)
  expect(paintOrder).toEqual(['panel', 'target'])

  await page.mouse.up()
  await expect(placeholder).toHaveCount(0)
  await expect(target.locator('[data-dock-tab="control"]')).toBeVisible()
})

test('fills a single section in docked and resizable floating panels', async ({
  page,
}) => {
  await page.evaluate(() => {
    const panel = window.__designer.store().panel
    const column = panel.dockedColumns.find((entry) =>
      entry.groups.some((group) => group.panelIds.includes('control')),
    )
    if (!column) {
      throw new Error('Missing Inspector column')
    }
    const group = column.groups.find((entry) =>
      entry.panelIds.includes('control'),
    )
    if (!group) {
      throw new Error('Missing document panel group')
    }
    panel.resizeGroups(column.id, { [group.id]: 120 })
    panel.movePanels(
      { columnId: column.id, groupId: group.id },
      { placement: 'float', x: 100, y: 100 },
    )
  })
  const floating = page.locator('[data-part="panel-dock__floating"]')
  const group = floating.locator('[data-dock-group]')
  const groups = floating.locator('[data-component="panel-column__groups"]')
  await expect(floating).toBeVisible()
  await expect(
    floating.locator('[data-test-part="panel-column__row-resize"]'),
  ).toHaveCount(0)

  async function expectFilled(): Promise<number> {
    const container = await groups.boundingBox()
    const section = await group.boundingBox()
    if (!container || !section) {
      throw new Error('Missing panel geometry')
    }
    expect(section.height).toBeCloseTo(container.height - 12, 0)
    return section.height
  }

  const initialHeight = await expectFilled()
  const corner = await floating
    .locator('[data-test-part="panel-column__corner"]')
    .boundingBox()
  if (!corner) {
    throw new Error('Missing floating resize handle')
  }
  await page.mouse.move(
    corner.x + corner.width / 2,
    corner.y + corner.height / 2,
  )
  await page.mouse.down()
  await page.mouse.move(corner.x + corner.width / 2, corner.y + 90, {
    steps: 5,
  })
  await page.mouse.up()
  expect(await expectFilled()).toBeGreaterThan(initialHeight + 70)

  await group.getByRole('button', { name: '停靠到面板栏' }).click()
  const docked = page.locator('[data-test-part="panel-column"]').filter({
    has: page.locator('[data-dock-tab="control"]'),
  })
  const dockedContainer = await docked
    .locator('[data-component="panel-column__groups"]')
    .boundingBox()
  const dockedGroup = await docked.locator('[data-dock-group]').boundingBox()
  if (!dockedContainer || !dockedGroup) {
    throw new Error('Missing docked panel geometry')
  }
  expect(dockedGroup.height).toBeCloseTo(dockedContainer.height - 12, 0)
})

test('resizes the properties and layers sections, preserves the minimum, and resets height', async ({
  page,
}) => {
  const handles = page.locator('[data-test-part="panel-column__row-resize"]')
  await expect(handles).toHaveCount(2)
  const section = page
    .locator('[data-dock-group]')
    .filter({ has: page.locator('[data-dock-tab="control"]') })
  const layers = page
    .locator('[data-dock-group]')
    .filter({ has: page.locator('[data-dock-tab="layers"]') })
  const first = handles.first()
  const before = await section.boundingBox()
  const beforeLayers = await layers.boundingBox()
  const start = await first.boundingBox()
  if (!before || !beforeLayers || !start) {
    throw new Error('Missing row resize geometry')
  }
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2)
  await page.mouse.down()
  await page.mouse.move(
    start.x + start.width / 2,
    start.y + start.height / 2 - before.height + 90,
    { steps: 5 },
  )
  await page.mouse.up()
  await expect(section).toHaveCSS('height', '120px')
  const layersPreference = await page.evaluate(() => {
    const { panel } = window.__designer.store()
    return panel.dockedColumns
      .flatMap((column) => column.groups)
      .find((group) => group.panelIds.includes('layers'))?.height
  })
  expect(layersPreference).toBeGreaterThan(120)
  const grownLayers = await layers.boundingBox()
  if (!grownLayers) {
    throw new Error('Missing resized layers geometry')
  }
  expect(grownLayers.height).toBeGreaterThan(beforeLayers.height)
  await page.reload()
  await expect(section).toHaveCSS('height', '120px')
  const restoredLayers = await layers.boundingBox()
  expect(restoredLayers?.height).toBeCloseTo(grownLayers.height, 0)
  await first.dblclick()
  const resetSection = await section.boundingBox()
  expect(resetSection?.height).toBeCloseTo(before.height, 0)

  const layerHeight = await layers.boundingBox()
  expect(layerHeight?.height).toBeCloseTo(beforeLayers.height, 0)
  const last = await handles.last().boundingBox()
  if (!last || !layerHeight) {
    throw new Error('Missing layers resize geometry')
  }
  await page.mouse.move(last.x + last.width / 2, last.y + last.height / 2)
  await page.mouse.down()
  await page.mouse.move(
    last.x + last.width / 2,
    last.y + last.height / 2 - 60,
    { steps: 5 },
  )
  await page.mouse.up()
  const resizedLayers = await layers.boundingBox()
  expect(resizedLayers?.height).toBeCloseTo(layerHeight.height - 60, 0)

  const resizedHandle = await handles.last().boundingBox()
  if (!resizedHandle) {
    throw new Error('Missing resized layers handle')
  }
  const x = resizedHandle.x + resizedHandle.width / 2
  const y = resizedHandle.y + resizedHandle.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x, y + 500, { steps: 5 })
  await page.mouse.up()
  const groupsContainer = page
    .locator('[data-component="panel-column__groups"]')
    .filter({ has: section })
  const containerMetrics = await groupsContainer.evaluate((element) => {
    return {
      clientHeight: element.clientHeight,
      scrollHeight: element.scrollHeight,
    }
  })
  expect(containerMetrics.scrollHeight).toBe(containerMetrics.clientHeight)
})

test('keeps multiple sections within a shrinking floating panel', async ({
  page,
}) => {
  await page.evaluate(() => {
    const panel = window.__designer.store().panel
    const column = panel.dockedColumns.find((entry) =>
      entry.groups.some((group) => group.panelIds.includes('control')),
    )
    if (!column) {
      throw new Error('Missing Inspector column')
    }
    const heights: Record<string, number> = {}
    for (const group of column.groups) {
      heights[group.id] = 400
    }
    panel.resizeGroups(column.id, heights)
    panel.movePanels(
      { columnId: column.id },
      { placement: 'float', x: 100, y: 100 },
    )
  })
  const floating = page.locator('[data-part="panel-dock__floating"]')
  const groups = floating.locator('[data-component="panel-column__groups"]')
  const corner = await floating
    .locator('[data-test-part="panel-column__corner"]')
    .boundingBox()
  if (!corner) {
    throw new Error('Missing floating resize handle')
  }
  await page.mouse.move(
    corner.x + corner.width / 2,
    corner.y + corner.height / 2,
  )
  await page.mouse.down()
  await page.mouse.move(corner.x + corner.width / 2, corner.y - 250, {
    steps: 5,
  })
  await page.mouse.up()
  const metrics = await groups.evaluate((element) => {
    return {
      clientHeight: element.clientHeight,
      scrollHeight: element.scrollHeight,
    }
  })
  expect(metrics.scrollHeight).toBe(metrics.clientHeight)
  const heights = await floating
    .locator('[data-dock-group]')
    .evaluateAll((elements) => {
      return elements.map((element) => element.getBoundingClientRect().height)
    })
  expect(heights.every((height) => height > 0 && height < 120)).toBe(true)
})

test('keeps the page in view when changing the hand tool zoom', async ({
  page,
}) => {
  await page.evaluate(() => {
    const ctx = window.__designer
    ctx.commands.invoke('view.zoomFit')
  })
  await page.getByRole('button', { name: '抓手（H）' }).click()
  const canvas = page.locator('[data-tutorial-control="canvas-background"]')
  const paper = canvas.locator('[data-page-surface]').first()
  const bounds = await paper.boundingBox()
  if (!bounds) {
    throw new Error('Missing canvas page')
  }
  await page.mouse.move(
    bounds.x + bounds.width / 2,
    bounds.y + bounds.height / 2,
  )
  await page.mouse.down()
  await page.mouse.move(
    bounds.x + bounds.width / 2 + 70,
    bounds.y + bounds.height / 2 + 50,
    { steps: 5 },
  )
  await page.mouse.up()
  const before = await canvas.evaluate((element) => {
    const ctx = window.__designer
    const view = ctx.store().view
    return {
      x: (element.scrollLeft + element.clientWidth / 2) / view.pxPerMm,
      y: (element.scrollTop + element.clientHeight / 2) / view.pxPerMm,
    }
  })
  const zoom = page.locator('[data-test-part="options-bar"] input').first()
  await zoom.fill('125')
  await zoom.press('Tab')
  await expect
    .poll(() => page.evaluate(() => window.__designer.store().view.zoom))
    .toBe(1.25)
  await expect(paper).toBeInViewport()
  const after = await canvas.evaluate((element) => {
    const view = window.__designer.store().view
    return {
      x: (element.scrollLeft + element.clientWidth / 2) / view.pxPerMm,
      y: (element.scrollTop + element.clientHeight / 2) / view.pxPerMm,
    }
  })
  expect(Math.abs(after.x - before.x)).toBeLessThan(3)
  expect(Math.abs(after.y - before.y)).toBeLessThan(3)
})

test('adds an independent page without first applying a template', async ({
  page,
}) => {
  await expandPagesColumn(page)
  const pages = page.locator('[data-panel-content="pages"]')
  await pages.getByRole('button', { exact: true, name: '添加页面…' }).click()
  const dialog = page.getByRole('dialog', { name: '添加页面' })
  await expect(dialog.getByText(/由模板/)).toBeVisible()
  await dialog.locator('.t-select').first().click()
  await page.getByText('不使用模板', { exact: true }).click()
  await expect(dialog.getByText(/由模板/)).toBeHidden()
  const width = dialog.locator('.t-input-number input').first()
  await expect(width).toBeEnabled()
  const originalWidth = await width.inputValue()
  await width.fill('2001')
  await width.press('Tab')
  await expect(width).toHaveValue(originalWidth)
  await expect(dialog.getByRole('alert')).toContainText('小于或等于 2000')
  await width.fill('123')
  await width.press('Tab')
  const added = page.waitForEvent('console', {
    predicate: (message) => message.text().startsWith('page:added '),
  })
  await dialog.getByRole('button', { exact: true, name: '添加' }).click()
  await added
  const created = await page.evaluate(() => {
    const { page, template } = window.__designer.store()
    return {
      elements: page.active.elements.length,
      hasTemplate: Boolean(template.resolveFor(page.active)),
      templateId: page.active.templateId,
      width: page.active.width,
    }
  })
  expect(created).toEqual({
    elements: 0,
    hasTemplate: false,
    templateId: 'template-none',
    width: 123,
  })
})

test('filters nested layers and edits opacity through the Inspector', async ({
  page,
}) => {
  const ids = await page.evaluate(() => {
    const ctx = window.__designer
    const store = ctx.store()
    const text = store.element.add('text', { name: '过滤目标' })
    const line = store.element.add('line', { name: '备用图层', visible: false })
    const other = store.element.add('rect', { name: '独立图层' })
    if (!text || !line || !other) {
      throw new Error('Could not add test layers')
    }
    const group = store.elementGroup.create([text.id, line.id], '测试图层组')
    if (!group) {
      throw new Error('Could not group test layers')
    }
    store.elementGroup.setCollapsed(group.id, true)
    store.selection.set([])
    return { group: group.id, line: line.id, other: other.id, text: text.id }
  })
  const layers = page.locator('[data-panel-content="layers"]')
  const group = layers.locator(`[data-layer-group-id="${ids.group}"]`)
  const text = layers.locator(`[data-layer-id="${ids.text}"]`)
  const line = layers.locator(`[data-layer-id="${ids.line}"]`)
  const other = layers.locator(`[data-layer-id="${ids.other}"]`)
  const opacity = layers.getByRole('textbox', { name: '不透明度（百分比）' })
  const search = layers.getByRole('searchbox')
  const settings = layers.getByRole('button', { name: '元素设置' })
  const properties = layers.locator(
    '[data-component="layers-panel__selection-actions"]',
  )
  const sliderToggle = layers.getByRole('button', { name: '调节不透明度' })
  await expect(settings).toBeDisabled()
  await expect(sliderToggle).toBeDisabled()
  await expect(
    properties.getByRole('button', { exact: true, name: '锁定' }),
  ).toBeDisabled()
  const propertyLayout = () =>
    properties.evaluate((toolbar) => {
      const { height, width, y } = toolbar.getBoundingClientRect()
      return {
        height,
        width,
        y: y - (toolbar.closest('section')?.getBoundingClientRect().y ?? 0),
      }
    })
  const initialPropertyLayout = await propertyLayout()
  await expect(group).toBeVisible()
  await expect(text).toHaveCount(0)
  await expect(opacity).toBeDisabled()

  await search.fill('文本')
  await expect(text).toBeVisible()
  await expect(text).toHaveAttribute('draggable', 'false')
  await expect(line).toHaveCount(0)
  await expect(other).toHaveCount(0)
  await search.clear()
  await expect(text).toHaveCount(0)
  await layers.getByRole('button', { exact: true, name: '筛选图层' }).click()
  await page
    .locator('[data-context-menu]')
    .getByRole('button', { name: '隐藏图层' })
    .click()
  await expect(line).toBeVisible()
  await expect(other).toHaveCount(0)
  const filter = layers.getByRole('button', { exact: true, name: '筛选图层' })
  const filterMenu = page.locator('[data-context-menu]')
  await expect(filter).toHaveAttribute('data-filter-active', 'true')
  await filter.click()
  await filterMenu.getByRole('button', { name: '按类型筛选' }).click()
  await filterMenu.getByRole('button', { exact: true, name: '文本' }).click()
  await expect(line).toHaveCount(0)
  await expect(text).toHaveCount(0)
  await filter.click()
  await filterMenu.getByRole('button', { name: '不限状态' }).click()
  await expect(text).toBeVisible()
  await expect(line).toHaveCount(0)
  await search.fill('无匹配')
  await expect(layers.getByText('没有匹配的图层')).toBeVisible()
  await layers.getByRole('button', { name: '清除搜索和筛选' }).click()
  await expect(
    group.getByRole('button', { name: '展开图层组' }),
  ).toHaveAttribute('aria-expanded', 'false')
  await expect(other).toHaveAttribute('draggable', 'true')

  await other.getByRole('button', { exact: true, name: '独立图层' }).click()
  await expect(opacity).toHaveValue('100')
  await expect(settings).toBeEnabled()
  await expect(sliderToggle).toBeEnabled()
  expect(await propertyLayout()).toEqual(initialPropertyLayout)
  await expect(properties.getByText(/已选/u)).toHaveCount(0)
  await page.evaluate(() => {
    const { panel } = window.__designer.store()
    const column = panel.dockedColumns.find((entry) =>
      entry.groups.some((group) => group.panelIds.includes('layers')),
    )
    if (!column) {
      throw new Error('Missing layers panel column')
    }
    panel.resizeColumn(column.id, 240)
  })
  const slider = page
    .locator('[data-component="layers-panel__opacity-popup"]')
    .getByRole('slider', { name: '不透明度' })
  await expect(slider).toBeHidden()
  await expect
    .poll(() =>
      layers.evaluate((element) => element.scrollWidth - element.clientWidth),
    )
    .toBe(0)
  const opacityField = layers.locator(
    '.t-input-number[data-component="layers-panel__opacity"]',
  )
  expect(
    await opacity.evaluate((input) => {
      const { font, paddingLeft, paddingRight } = getComputedStyle(input)
      const context = document.createElement('canvas').getContext('2d')
      if (!context) {
        throw new Error('Missing text measurement context')
      }
      context.font = font
      const availableWidth =
        input.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight)
      return availableWidth - context.measureText('100').width
    }),
  ).toBeGreaterThanOrEqual(0)
  await expect
    .poll(() =>
      opacityField.evaluate((element) => {
        const container = element.parentElement
        return (
          element.getBoundingClientRect().width - (container?.clientWidth ?? 0)
        )
      }),
    )
    .toBeLessThan(1)
  await opacity.fill('101')
  await opacity.press('Tab')
  await expect(opacity).toHaveValue('100')
  await expect(layers.getByRole('alert')).toContainText('小于或等于 100')
  const updated = page.waitForEvent('console', {
    predicate: (message) => message.text().startsWith('element:updated '),
  })
  await opacity.fill('72')
  await opacity.press('Tab')
  await updated
  expect(
    await page.evaluate((id) => {
      const ctx = window.__designer
      return ctx.store().element.get(id)?.opacity
    }, ids.other),
  ).toBeCloseTo(0.72)
  await page.evaluate(() => {
    const ctx = window.__designer
    ctx.commands.invoke('edit.undo')
    ctx.store().selection.set([])
  })
  await other.getByRole('button', { exact: true, name: '独立图层' }).click()
  await expect(opacity).toHaveValue('100')

  await sliderToggle.press('Enter')
  await expect(slider).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(slider).toBeFocused()
  await slider.press('ArrowLeft')
  await expect(opacity).toHaveValue('99')
  await expect(slider).toHaveAttribute('aria-valuetext', '99%')
  await slider.press('Escape')
  await expect(slider).toBeHidden()
  await expect(sliderToggle).toBeFocused()
  await sliderToggle.click()
  await expect(slider).toBeVisible()
  const bounds = await slider.boundingBox()
  const thumb = await slider.locator('.t-slider__button').boundingBox()
  const popup = await page
    .locator('[data-component="layers-panel__opacity-popup"]')
    .boundingBox()
  if (!bounds || !thumb || !popup) {
    throw new Error('Missing opacity slider bounds')
  }
  expect(bounds.width).toBeGreaterThanOrEqual(210)
  expect(bounds.x + bounds.width / 2).toBeCloseTo(popup.x + popup.width / 2, 0)
  const y = bounds.y + bounds.height / 2
  expect(thumb.y + thumb.height / 2).toBeCloseTo(y, 0)
  expect(thumb.x + thumb.width).toBeLessThan(popup.x + popup.width)
  const actions: string[] = []
  page.on('console', (message) => {
    if (message.text().startsWith('action:history.commit '))
      actions.push(message.text())
  })
  await page.mouse.move(thumb.x + thumb.width / 2, y)
  await page.mouse.down()
  await page.mouse.move(bounds.x + bounds.width * 0.55, y, { steps: 8 })
  await expect(slider).toBeVisible()
  await expect(slider).toHaveAttribute(
    'aria-valuenow',
    await opacity.inputValue(),
  )
  const draggedValue = Number(await slider.getAttribute('aria-valuenow'))
  expect(draggedValue).toBeLessThan(65)
  const renderedLayer = page.locator(`[data-element-id="${ids.other}"]`)
  await expect(renderedLayer).toHaveCSS('opacity', String(draggedValue / 100))
  await page.mouse.move(bounds.x + bounds.width * 0.25, y, { steps: 8 })
  await expect(slider).toBeVisible()
  expect(Number(await slider.getAttribute('aria-valuenow'))).toBeLessThan(35)
  expect(actions).toHaveLength(0)
  await page.mouse.up()
  await expect.poll(() => actions.length).toBe(1)
  await expect(slider).toHaveAttribute(
    'aria-valuenow',
    await opacity.inputValue(),
  )
  await expect(slider).toBeVisible()
  await slider.press('Escape')
  await expect(slider).toBeHidden()
  await page.evaluate(() => window.__designer.commands.invoke('edit.undo'))
  await expect(renderedLayer).toHaveCSS('opacity', '0.99')
  await other.getByRole('button', { exact: true, name: '独立图层' }).click()

  await other.hover()
  await other.getByRole('button', { name: '更多操作：独立图层' }).click()
  await expect(
    page.locator('[data-context-menu] [data-command="edit.duplicate"]'),
  ).toBeVisible()
  await page.keyboard.press('Escape')
  await sliderToggle.click()
  await expect(slider).toBeVisible()
  await layers
    .locator('[data-component="layers-panel__selection-actions"]')
    .getByRole('button', { exact: true, name: '锁定' })
    .click()
  await expect(slider).toBeHidden()
  await expect(
    other.getByRole('button', { exact: true, name: '解锁' }),
  ).toHaveAttribute('data-pinned', 'true')
  await expect(opacity).toBeDisabled()
})

test('selects real layout groups, aligns their bounds and isolates only the canvas', async ({
  page,
}) => {
  const ids = await page.evaluate(() => {
    const store = window.__designer.store()
    store.scope.updatePage(store.page.activeId, { name: '送货单' })
    const a = store.element.add('rect', {
      height: 8,
      name: '循环成员甲',
      width: 10,
      x: 38,
      y: 40,
    })
    const other = store.element.add('rect', {
      height: 8,
      name: '独立图层',
      width: 10,
      x: 92,
      y: 70,
    })
    const b = store.element.add('rect', {
      height: 8,
      name: '循环成员乙',
      width: 10,
      x: 55,
      y: 40,
    })
    const follow = store.element.add('rect', {
      height: 8,
      name: '跟随成员',
      width: 10,
      x: 38,
      y: 66,
    })
    if (!a || !b || !other || !follow) throw new Error('Missing test element')
    const repeat = store.repeatGroup.create(store.page.activeId, [a.id, b.id], {
      collection: 'items',
      name: '商品明细组',
    })
    if (!repeat) throw new Error('Missing repeat group')
    const block = store.followBlock.create(
      store.page.activeId,
      [follow.id],
      { id: repeat.id, kind: 'repeatGroup' },
      18,
      '合计跟随组',
    )
    if (!block) throw new Error('Missing follow block')
    return {
      a: a.id,
      b: b.id,
      block: block.id,
      other: other.id,
      repeat: repeat.id,
    }
  })
  const layers = page.locator('[data-panel-content="layers"]')
  const control = page.locator('[data-panel-content="control"]')
  const repeat = layers.locator(`[data-layer-group-id="${ids.repeat}"]`)
  const follow = layers.locator(`[data-layer-group-id="${ids.block}"]`)
  const isolationBar = page.locator('[data-component="isolation-bar"]')
  const exitIsolation = isolationBar.getByRole('button', {
    exact: true,
    name: '退出隔离',
  })
  const contextMenu = page.locator('[data-context-menu]')
  await expect(isolationBar).toBeHidden()
  await expect(follow).toBeVisible()
  await repeat.getByRole('button', { exact: true, name: '商品明细组' }).click()
  await expect(repeat).toHaveAttribute('data-selected', 'true')
  await expect(control.getByText('商品明细组')).toBeVisible()
  await control.getByRole('button', { exact: true, name: '左对齐' }).click()
  const x = await page.evaluate(({ a, b }) => {
    const { element } = window.__designer.store()
    return [element.get(a)?.x, element.get(b)?.x]
  }, ids)
  expect(x).toEqual([0, 17])

  await repeat.hover()
  await repeat
    .getByRole('button', { exact: true, name: '隐藏' })
    .click({ modifiers: ['Alt'] })
  const outside = page.locator(`[data-element-id="${ids.other}"]`)
  await expect(outside).toHaveCount(0)
  expect(
    await page.evaluate(
      (id) => window.__designer.store().element.get(id)?.visible,
      ids.other,
    ),
  ).toBe(true)
  await expect(repeat).toHaveAttribute('data-isolated', 'true')
  await expect(isolationBar.getByText('送货单')).toBeVisible()
  await expect(isolationBar.getByText('商品明细组')).toBeVisible()
  await expect(layers.getByRole('button', { name: '退出隔离' })).toHaveCount(0)

  await repeat
    .getByRole('button', { exact: true, name: '商品明细组' })
    .click({ button: 'right' })
  await expect(contextMenu).toBeVisible()
  await expect(
    contextMenu.getByRole('button', { name: '退出隔离' }),
  ).toHaveCount(0)
  const outsideLayer = layers.locator(`[data-layer-id="${ids.other}"]`)
  await outsideLayer
    .getByRole('button', { exact: true, name: '隐藏' })
    .click({ modifiers: ['Alt'] })
  await expect(repeat).toHaveAttribute('data-isolated', 'false')
  await expect(outsideLayer).toHaveAttribute('data-isolated', 'true')
  await expect(outside).toBeVisible()
  await expect(page.locator(`[data-element-id="${ids.a}"]`)).toHaveCount(0)
  const outsideName = outsideLayer.getByRole('button', {
    exact: true,
    name: '独立图层',
  })
  await expect(isolationBar.getByText('独立图层')).toBeVisible()
  await expect(isolationBar.getByText('商品明细组')).toHaveCount(0)
  await outsideName.click({ button: 'right' })
  await expect(contextMenu).toBeVisible()
  await expect(
    contextMenu.getByRole('button', { name: '退出隔离' }),
  ).toHaveCount(0)
  await exitIsolation.click()
  await expect(isolationBar).toBeHidden()
  await expect(page.locator(`[data-element-id="${ids.a}"]`)).toBeVisible()
  await expect(outsideLayer).toHaveAttribute('data-isolated', 'false')

  await outsideName.click({ button: 'right' })
  await contextMenu.getByRole('button', { exact: true, name: '隔离' }).click()
  await expect(outsideLayer.getByRole('img', { name: '隔离中' })).toBeVisible()
  await page.evaluate(() =>
    window.__designer.commands.execute('view.toggleRulers'),
  )
  await expect(page.locator('[data-component="ruler"]')).toHaveCount(0)
  await expect(isolationBar).toHaveCSS('left', '0px')
  await expect(isolationBar).toHaveCSS('top', '0px')
  await exitIsolation.press('Escape')
  await expect(isolationBar).toBeHidden()
  await expect(outsideLayer).toHaveAttribute('data-isolated', 'false')

  const first = page.locator(`[data-element-id="${ids.a}"]`)
  await expect(layers.getByRole('button', { name: /^画布：选/ })).toHaveCount(0)
  await repeat.click()
  await expect(repeat).toHaveAttribute('data-selected', 'true')
  await first.click()
  await expect(repeat).toHaveAttribute('data-selected', 'false')
  await expect(layers.locator(`[data-layer-id="${ids.a}"]`)).toHaveAttribute(
    'data-selected',
    'true',
  )
})

for (const showRulers of [true, false]) {
  test(`keeps the canvas stationary during isolation with rulers ${showRulers ? 'visible' : 'hidden'}`, async ({
    page,
  }) => {
    const id = await page.evaluate(async (showRulers) => {
      const { commands, store: getStore } = window.__designer
      const store = getStore()
      if (store.view.settings.showRulers !== showRulers) {
        await commands.execute('view.toggleRulers')
      }
      const element = store.element.add('rect', { x: 30, y: 45 })
      if (!element) {
        throw new Error('Unable to create an isolation target')
      }
      return element.id
    }, showRulers)

    const canvas = page.locator('[data-tutorial-control="canvas-background"]')
    const surface = canvas.locator('[data-page-surface]')
    const horizontal = page.locator(
      '[data-component="ruler"][data-orientation="horizontal"]',
    )
    const vertical = page.locator(
      '[data-component="ruler"][data-orientation="vertical"]',
    )
    const bar = page.locator('[data-component="isolation-bar"]')
    await expect(surface).toBeVisible()
    await expect(bar).toBeHidden()
    const [canvasBox, surfaceBox, horizontalBox, verticalBox] =
      await Promise.all([
        canvas.boundingBox(),
        surface.boundingBox(),
        showRulers ? horizontal.boundingBox() : null,
        showRulers ? vertical.boundingBox() : null,
      ])
    if (
      !canvasBox ||
      !surfaceBox ||
      (showRulers && (!horizontalBox || !verticalBox))
    ) {
      throw new Error('Missing canvas, page or visible rulers')
    }

    await page.evaluate(
      (id) =>
        window.__designer.commands.execute('elementGroup.toggleIsolation', id),
      id,
    )
    await expect(bar).toBeVisible()
    const barBox = await bar.boundingBox()
    if (!barBox) {
      throw new Error('Missing isolation bar')
    }
    expect(barBox.x).toBe(canvasBox.x + (verticalBox?.width ?? 0))
    expect(barBox.y).toBe(canvasBox.y + (horizontalBox?.height ?? 0))
    expect(barBox.x + barBox.width).toBe(canvasBox.x + canvasBox.width)
    if (showRulers) {
      expect(await horizontal.boundingBox()).toEqual(horizontalBox)
      expect(await vertical.boundingBox()).toEqual(verticalBox)
    } else {
      await expect(horizontal).toBeHidden()
      await expect(vertical).toBeHidden()
    }
    expect(await canvas.boundingBox()).toEqual(canvasBox)
    expect(await surface.boundingBox()).toEqual(surfaceBox)
  })
}

test('isolates the right-clicked canvas element and exits from the same menu', async ({
  page,
}) => {
  const { firstId, targetId } = await page.evaluate(() => {
    const { element, selection } = window.__designer.store()
    const first = element.add('rect', { height: 12, width: 16, x: 18, y: 35 })
    const target = element.add('rect', { height: 12, width: 16, x: 50, y: 35 })
    if (!first || !target) throw new Error('Missing test layers')
    selection.set([first.id, target.id])
    return { firstId: first.id, targetId: target.id }
  })
  const first = page.locator(`[data-element-id="${firstId}"]`)
  const target = page.locator(`[data-element-id="${targetId}"]`)
  const menu = page.locator('[data-context-menu]')
  const command = menu.locator('[data-command="elementGroup.toggleIsolation"]')

  await target.click({ button: 'right' })
  await expect(command).toHaveAccessibleName('隔离')
  await command.click()
  await expect(target).toBeVisible()
  await expect(first).toHaveCount(0)
  expect(
    await page.evaluate(() => window.__designer.store().selection.targetIds),
  ).toEqual([targetId])

  await target.click({ button: 'right' })
  await expect(command).toHaveAccessibleName('退出隔离')
  await command.click()
  await expect(first).toBeVisible()
  await expect(target).toBeVisible()
})

test('uses either a selected group or an independent layer as the key object', async ({
  page,
}) => {
  const ids = await page.evaluate(() => {
    const { element, elementGroup, selection } = window.__designer.store()
    const first = element.add('rect', { name: '关键组成员甲', x: 30, y: 45 })
    const second = element.add('rect', { name: '关键组成员乙', x: 50, y: 70 })
    const other = element.add('rect', { name: '候选关键图层', x: 90, y: 95 })
    if (!first || !second || !other) throw new Error('Missing layers')
    const group = elementGroup.create([first.id, second.id], '候选关键组')
    if (!group) throw new Error('Missing group')
    selection.clear()
    return {
      first: first.id,
      group: group.id,
      other: other.id,
      second: second.id,
    }
  })
  const layers = page.locator('[data-panel-content="layers"]')
  const group = layers.locator(`[data-layer-group-id="${ids.group}"]`)
  const other = layers.locator(`[data-layer-id="${ids.other}"]`)
  const keyCommand = page.locator(
    '[data-context-menu] [data-command="element.setKeyObject"]',
  )
  const align = page
    .locator('[data-panel-content="control"]')
    .getByRole('button', { exact: true, name: '左对齐' })

  await group.getByRole('button', { exact: true, name: '候选关键组' }).click()
  await page
    .locator(`[data-element-id="${ids.other}"]`)
    .click({ modifiers: ['Shift'] })
  await expect(group).toHaveAttribute('data-selected', 'true')
  await expect(other).toHaveAttribute('data-selected', 'true')
  await page.locator(`[data-element-id="${ids.other}"]`).click()
  await expect(other).toHaveAttribute('data-key-object', 'true')
  await other.click({ button: 'right' })
  await keyCommand.click()
  await expect(other).toHaveAttribute('data-key-object', 'true')
  await align.click()
  await expect
    .poll(() =>
      page.evaluate(({ first, other, second }) => {
        const { element } = window.__designer.store()
        return [first, second, other].map((id) => element.get(id)?.x)
      }, ids),
    )
    .toEqual([90, 110, 90])

  await group.click({ button: 'right' })
  await keyCommand.click()
  await expect(group).toHaveAttribute('data-key-object', 'true')
  await expect(other).toHaveAttribute('data-selected', 'true')
  await expect(other).toHaveAttribute('data-key-object', 'false')
  await page.evaluate(
    (id) => window.__designer.store().element.update(id, { x: 60 }),
    ids.other,
  )
  await align.click()
  await expect
    .poll(() =>
      page.evaluate(({ first, other, second }) => {
        const { element } = window.__designer.store()
        return [first, second, other].map((id) => element.get(id)?.x)
      }, ids),
    )
    .toEqual([90, 110, 90])
})

test('drags a group into a collapsed group without flattening its subtree', async ({
  page,
}) => {
  const ids = await page.evaluate(() => {
    const { element, elementGroup, selection } = window.__designer.store()
    const first = element.add('rect', { name: '移动成员甲' })
    const second = element.add('rect', { name: '移动成员乙' })
    const existing = element.add('rect', { name: '目标原有成员' })
    if (!first || !second || !existing) throw new Error('Missing layers')
    const inner = elementGroup.create([first.id], '移动子组')
    const moving = elementGroup.create([first.id, second.id], '移动组')
    const target = elementGroup.create([existing.id], '目标组')
    if (!inner || !moving || !target) throw new Error('Missing groups')
    elementGroup.setCollapsed(target.id, true)
    selection.clear()
    return {
      first: first.id,
      inner: inner.id,
      moving: moving.id,
      second: second.id,
      target: target.id,
    }
  })
  const layers = page.locator('[data-panel-content="layers"]')
  const moving = layers.locator(`[data-layer-group-id="${ids.moving}"]`)
  const target = layers.locator(`[data-layer-group-id="${ids.target}"]`)
  const inner = layers.locator(`[data-layer-group-id="${ids.inner}"]`)
  const bounds = await target.boundingBox()
  if (!bounds) throw new Error('Missing drop target bounds')
  await moving.dispatchEvent('dragstart')
  await target.dispatchEvent('dragover', { clientY: bounds.y + 1 })
  await expect(target).toHaveAttribute('data-drop-placement', 'above')
  await target.dispatchEvent('dragover', {
    clientY: bounds.y + bounds.height / 2,
  })
  await expect(target).toHaveAttribute('data-drop-placement', 'inside')
  await target.dispatchEvent('dragover', {
    clientY: bounds.y + bounds.height - 1,
  })
  await expect(target).toHaveAttribute('data-drop-placement', 'below')
  await moving.dispatchEvent('dragend')
  await expect(target).not.toHaveAttribute('data-drop-placement')
  await moving.dragTo(target)
  await expect(moving).toHaveCount(0)
  await target.getByRole('button', { name: '展开图层组' }).click()
  await expect(moving).toHaveAttribute('data-depth', '1')
  await expect(inner).toHaveAttribute('data-depth', '2')
  await expect(
    layers.locator(`[data-layer-id="${ids.first}"]`),
  ).toHaveAttribute('data-depth', '3')
  const state = () =>
    page.evaluate(({ inner, moving }) => {
      const { elementGroup } = window.__designer.store()
      return [
        elementGroup.find(moving)?.parentId,
        elementGroup.find(inner)?.parentId,
        elementGroup.find(moving)?.elementIds,
      ]
    }, ids)
  await expect
    .poll(state)
    .toEqual([ids.target, ids.moving, [ids.first, ids.second]])
  await target.dragTo(inner)
  await expect
    .poll(state)
    .toEqual([ids.target, ids.moving, [ids.first, ids.second]])
})

test('uses folder rows, alignment and indentation without connector lines and explains inherited state', async ({
  page,
}) => {
  const ids = await page.evaluate(() => {
    const store = window.__designer.store()
    const sibling = store.element.add('rect', { name: '同级形状' })
    const child = store.element.add('rect', { name: '组内形状' })
    if (!child || !sibling) throw new Error('Missing layers')
    const inner = store.elementGroup.create([child.id], '子组')
    const outer = store.elementGroup.create([child.id, sibling.id], '父组')
    if (!inner || !outer) throw new Error('Missing nested groups')
    store.selection.clear()
    return { child: child.id, inner: inner.id, outer: outer.id }
  })
  const layers = page.locator('[data-panel-content="layers"]')
  const outer = layers.locator(`[data-layer-group-id="${ids.outer}"]`)
  const inner = layers.locator(`[data-layer-group-id="${ids.inner}"]`)
  const child = layers.locator(`[data-layer-id="${ids.child}"]`)
  const childEye = child.getByRole('button', { exact: true, name: '隐藏' })
  const outerEye = outer.getByRole('button', { exact: true, name: '隐藏' })
  const childLock = child.getByRole('button', { exact: true, name: '锁定' })
  const childMore = child.getByRole('button', { name: '更多操作：组内形状' })

  await expect(outer.getByText('图层组', { exact: true })).toHaveCount(0)
  await expect(inner).toHaveAttribute('data-depth', '1')
  await expect(child).toHaveAttribute('data-depth', '2')
  await expect(layers.locator('.layer-branch, .layer-branches')).toHaveCount(0)
  await expect(
    outer.locator('[data-part="layer-row__kind-icon"]'),
  ).toHaveAttribute('data-group-kind', 'elementGroup')
  const groupIcon = await outer
    .locator('[data-part="layer-row__kind-icon"]')
    .boundingBox()
  const layerIcon = await child
    .locator('[data-part="layer-row__kind-icon"]')
    .boundingBox()
  expect(layerIcon?.x).toBeGreaterThan(groupIcon?.x ?? 0)
  await expect(childEye).toBeVisible()
  await expect(childMore).toHaveCSS('opacity', '0')
  const childName = child.getByRole('button', { exact: true, name: '组内形状' })
  const availableWhileIdle = (await childName.boundingBox())?.width ?? 0
  await child.hover()
  await expect(childMore).toHaveCSS('opacity', '1')
  expect((await childName.boundingBox())?.width).toBeLessThan(
    availableWhileIdle,
  )
  const childBounds = await childEye.boundingBox()
  const outerBounds = await outerEye.boundingBox()
  expect(childBounds?.x).toBe(outerBounds?.x)
  await expect(child).toHaveCSS('height', '38px')
  await expect(outer).toHaveCSS('height', '28px')
  await expect(child).toHaveCSS('border-bottom-width', '1px')
  const search = layers.getByRole('searchbox')

  // Tab 揭示行内操作；眼睛和锁只修改该行，不抢占选区。
  await childName.focus()
  await page.keyboard.press('Shift+Tab')
  await expect(childEye).toBeFocused()
  await expect(childEye).toHaveCSS('outline-style', 'solid')
  await page.keyboard.press('Space')
  const childShow = child.getByRole('button', { exact: true, name: '显示' })
  await expect(childShow).toBeFocused()
  await page.keyboard.press('Space')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(childLock).toBeFocused()
  await page.keyboard.press('Space')
  const childUnlock = child.getByRole('button', { exact: true, name: '解锁' })
  await expect(child).toHaveAttribute('data-selected', 'false')
  await search.focus()
  await page.mouse.move(1, 1)
  await expect(childUnlock).toHaveCSS('opacity', '1')
  await expect(childMore).toHaveCSS('opacity', '0')
  await childUnlock.click()

  await outer.hover()
  await outerEye.click()
  await outer.getByRole('button', { exact: true, name: '锁定' }).click()
  await expect(child.getByRole('img', { name: '由「父组」隐藏' })).toBeVisible()
  await expect(child.getByRole('img', { name: '由「父组」锁定' })).toBeVisible()
  expect(
    await page.evaluate((id) => {
      const node = window.__designer.store().element.get(id)
      return [node?.visible, node?.locked]
    }, ids.child),
  ).toEqual([true, false])
  const idleBackground = await outer.evaluate(
    (row) => getComputedStyle(row).backgroundColor,
  )
  await childName.click()
  await expect(child).toHaveAttribute('data-selected', 'true')
  for (const mode of ['light', 'dark'] as const) {
    await page.evaluate(
      (mode) => window.__designer.store().ui.setThemeMode(mode),
      mode,
    )
    await expect(page.locator('html')).toHaveAttribute('theme-mode', mode)
    expect(
      await child.evaluate((row) => getComputedStyle(row).backgroundColor),
    ).not.toBe(idleBackground)
  }

  await outer.getByRole('button', { name: '折叠图层组' }).click()
  await expect(child).toHaveCount(0)
  await outer.getByRole('button', { name: '展开图层组' }).click()
  await expect(child).toBeVisible()
})

test('selects a visible layer range and scopes arrow keys and inline renaming to the layer list', async ({
  page,
}) => {
  const ids = await page.evaluate(() => {
    const { element, elementGroup, selection } = window.__designer.store()
    const bottom = element.add('rect', { name: '底部图层' })
    const member = element.add('rect', { name: '组内图层' })
    const top = element.add('text', { name: '顶部图层' })
    if (!bottom || !member || !top) throw new Error('Missing layers')
    const group = elementGroup.create([member.id], '范围测试组')
    if (!group) throw new Error('Missing group')
    elementGroup.setCollapsed(group.id, true)
    selection.clear()
    return {
      bottom: bottom.id,
      group: group.id,
      member: member.id,
      top: top.id,
    }
  })
  const layers = page.locator('[data-panel-content="layers"]')
  const names = layers.locator('[data-component="layer-row__name"]')
  const top = names.filter({ hasText: '顶部图层' })
  const group = names.filter({ hasText: '范围测试组' })
  const bottom = names.filter({ hasText: '底部图层' })
  const member = names.filter({ hasText: '组内图层' })
  const selectedLayers = () =>
    page.evaluate(() => window.__designer.store().selection.targetIds)
  await expect(member).toHaveCount(0)
  const opacity = layers.getByRole('textbox', { name: '不透明度（百分比）' })
  await expect(opacity).toBeDisabled()
  await top.click()
  await bottom.click({ modifiers: ['Shift'] })
  await expect(opacity).toBeDisabled()
  expect(await selectedLayers()).toEqual([
    ids.top,
    `elementGroup:${ids.group}`,
    ids.bottom,
  ])
  await expect(member).toHaveCount(0)
  await group.click({ modifiers: ['ControlOrMeta'] })
  expect(await selectedLayers()).toEqual([ids.top, ids.bottom])
  await top.click({ modifiers: ['ControlOrMeta', 'Shift'] })
  expect(await selectedLayers()).toEqual([
    ids.top,
    ids.bottom,
    `elementGroup:${ids.group}`,
  ])

  await layers.getByRole('button', { name: '展开全部图层组' }).click()
  await expect(member).toBeVisible()
  await top.focus()
  await page.keyboard.press('ArrowDown')
  await expect(group).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(member).toBeFocused()
  expect(await selectedLayers()).toEqual([ids.member])
  const search = layers.getByRole('searchbox')
  await search.press('ArrowUp')
  expect(await selectedLayers()).toEqual([ids.member])
  await layers.getByRole('button', { name: '折叠全部图层组' }).click()
  await expect(member).toHaveCount(0)
  await page.evaluate((id) => {
    const { selection } = window.__designer.store()
    selection.clear()
    selection.set([id])
  }, ids.member)
  await expect(member).toBeVisible()

  await top.dblclick()
  const input = layers.locator(`[data-layer-id="${ids.top}"] input`)
  await input.fill('取消的名称')
  await input.press('Escape')
  await expect(top).toBeFocused()
  await expect(top).toHaveCSS('box-shadow', 'none')
  await expect(top).toHaveCSS('outline-style', 'none')
  await top.dblclick()
  await input.fill('更新的名称')
  await input.press('Enter')
  await expect(names.filter({ hasText: '更新的名称' })).toBeFocused()
  await expect(names.filter({ hasText: '更新的名称' })).toHaveCSS(
    'outline-style',
    'none',
  )
})

test('keeps long layer names and the contextual toolbar within supported dock widths', async ({
  page,
}) => {
  const name = '用于检查图层名称省略的长标题'.repeat(12)
  await page.evaluate(
    (name) => window.__designer.store().element.add('rect', { name }),
    name,
  )
  const layers = page.locator('[data-panel-content="layers"]')
  const row = layers.locator('[data-component="layer-row"]')
  const nameButton = row.getByRole('button', { exact: true, name })
  await nameButton.click()
  let previousWidth = 0
  for (const width of [240, 320, 560]) {
    await page.evaluate((width) => {
      const { panel } = window.__designer.store()
      const column = panel.dockedColumns.find((entry) =>
        entry.groups.some((group) => group.panelIds.includes('layers')),
      )
      if (!column) throw new Error('Missing layers column')
      panel.resizeColumn(column.id, width)
    }, width)
    const dock = page
      .locator('[data-component="panel-column"]')
      .filter({ has: layers })
    await expect(dock).toHaveCSS('width', `${width}px`)
    await nameButton.hover()
    await expect(nameButton).toHaveAttribute('title', name)
    const size = await nameButton.evaluate((node) => ({
      available: node.clientWidth,
      text: node.scrollWidth,
    }))
    expect(size.text).toBeGreaterThan(size.available)
    expect(size.available).toBeGreaterThan(previousWidth)
    previousWidth = size.available
    await expect
      .poll(() =>
        layers.evaluate((node) => node.scrollWidth - node.clientWidth),
      )
      .toBe(0)
  }
})

test('anchors compact repeat and follow titles on label paper and aligns the bound collection', async ({
  page,
}) => {
  const { footerId, id, itemId } = await page.evaluate(() => {
    const store = window.__designer.store()
    const pageId = store.page.activeId
    store.page.update(pageId, {
      height: 30,
      templateId: 'template-none',
      width: 50,
    })
    const item = store.element.add('rect', { height: 3, width: 12, x: 2, y: 8 })
    const target = store.element.add('rect', {
      height: 3,
      width: 12,
      x: 2,
      y: 14,
    })
    const footer = store.element.add('rect', {
      height: 3,
      width: 12,
      x: 2,
      y: 22,
    })
    if (!item || !target || !footer) {
      throw new Error('Missing label elements')
    }
    const group = store.repeatGroup.create(pageId, [item.id], {
      collection: 'orders.items',
      name: '商品',
    })
    const follow = store.followBlock.create(
      pageId,
      [footer.id],
      { id: target.id, kind: 'element' },
      5,
      '备注',
    )
    if (!group || !follow) {
      throw new Error('Missing label blocks')
    }
    store.selection.clear()
    return { footerId: footer.id, id: group.id, itemId: item.id }
  })
  const repeat = page.locator('[data-component="repeat-overlay__label"]')
  const follow = page.getByTitle(/^备注 · /)
  await expect(repeat).toHaveAttribute('title', /^商品 · orders\.items/)
  for (const zoom of [0.25, 0.5, 1, 2, 4, 8]) {
    await page.evaluate(
      (scale) => window.__designer.store().view.setZoom(scale),
      zoom,
    )
    for (const [title, memberId] of [
      [repeat, itemId],
      [follow, footerId],
    ] as const) {
      const bounds = await title.boundingBox()
      const icon = await title.locator('svg').boundingBox()
      const member = await page
        .locator(`[data-element-id="${memberId}"]`)
        .boundingBox()
      if (!bounds || !member) {
        throw new Error('Missing block or member bounds')
      }
      expect(bounds.x).toBeCloseTo(member.x, 1)
      expect(member.y - bounds.y - bounds.height).toBeCloseTo(2, 1)
      expect(bounds.height).toBeCloseTo(18)
      expect(icon?.height).toBeCloseTo(12)
    }
  }
  await page.evaluate(
    (groupId) =>
      window.__designer.commands.invoke('data.editRepeatGroup', groupId),
    id,
  )
  const picker = page.getByRole('button', { exact: true, name: 'orders.items' })
  await expect(picker).toBeVisible()
  const delta = await picker.evaluate((button) => {
    const icon = button.querySelector('svg')?.getBoundingClientRect()
    const label = button
      .querySelector('[data-part=collection-path]')
      ?.getBoundingClientRect()
    if (!icon || !label) {
      throw new Error('Missing collection label')
    }
    return Math.abs(icon.top + icon.height / 2 - label.top - label.height / 2)
  })
  expect(delta).toBeLessThanOrEqual(1)
})
