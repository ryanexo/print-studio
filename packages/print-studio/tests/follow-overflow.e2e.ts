import { expect, test } from '@playwright/test'

test('selects out-of-page follow blocks from a compact badge on their shared target', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  await expect(page.locator('[data-designer-shell]')).toBeVisible()
  await expect(
    page.getByRole('progressbar', { exact: true, name: 'Print Studio' }),
  ).toBeHidden()
  await page.waitForFunction(() =>
    window.__designer?.commands.has('data.manageFollowBlocks'),
  )
  const events: string[] = []
  page.on('console', (message) => {
    if (message.text().includes('data.selectFollow')) {
      events.push(message.text().split(' ')[0] ?? '')
    }
  })
  const fixture = await page.evaluate(() => {
    const ctx = window.__designer
    ctx.events.on('*', console.log)
    const store = ctx.store()
    store.document.create()
    const pageId = store.page.activeId
    const targetTop = store.page.active.height - 35
    const target = store.element.add('rect', {
      height: 20,
      name: '业务明细',
      width: 70,
      x: 48,
      y: targetTop,
    })
    const signature = store.element.add('rect', {
      height: 10,
      width: 25,
      x: 48,
      y: 15,
    })
    const notes = store.element.add('rect', {
      height: 10,
      width: 25,
      x: 78,
      y: 15,
    })
    if (!target || !signature || !notes) {
      throw new Error('Missing follow fixture')
    }
    const reference = { id: target.id, kind: 'element' } as const
    const first = store.followBlock.create(
      pageId,
      [signature.id],
      reference,
      20,
      '结算签收区',
    )
    const second = store.followBlock.create(
      pageId,
      [notes.id],
      reference,
      8,
      '末页备注',
    )
    if (!first || !second) {
      throw new Error('Missing follow blocks')
    }
    store.selection.clear()
    return {
      first: first.id,
      notes: notes.id,
      second: second.id,
      signature: signature.id,
      target: target.id,
    }
  })
  const badge = page.getByRole('button', {
    name: '业务明细：2 个跟随组超出设计页',
  })
  const partialGroupHandle = page.getByTitle(/^末页备注 · /)
  await expect(partialGroupHandle).toBeVisible()
  const picker = page.locator(
    '[data-component="follow-overlay__overflow-picker"]',
  )
  await expect(badge).toHaveText('2')
  await expect(picker).toBeHidden()
  const target = page.locator(`[data-element-id="${fixture.target}"]`)
  const badgeBounds = await badge.boundingBox()
  const targetBounds = await target.boundingBox()
  expect(badgeBounds).not.toBeNull()
  expect(targetBounds).not.toBeNull()
  if (!badgeBounds || !targetBounds) {
    throw new Error('Missing canvas bounds')
  }
  expect(badgeBounds.width).toBeLessThan(40)
  expect(badgeBounds.x + badgeBounds.width).toBeLessThanOrEqual(
    targetBounds.x + targetBounds.width,
  )
  expect(badgeBounds.y).toBeGreaterThanOrEqual(targetBounds.y)
  await badge.scrollIntoViewIfNeeded()
  await badge.press('Enter')
  const signatureOption = picker.getByRole('button', {
    exact: true,
    name: '结算签收区',
  })
  const notesOption = picker.getByRole('button', {
    exact: true,
    name: '末页备注',
  })
  await expect(signatureOption).toBeVisible()
  await badge.press('Tab')
  await expect(signatureOption).toBeFocused()
  await expect(notesOption).toBeVisible()
  await signatureOption.press('Escape')
  await expect(picker).toBeHidden()
  await expect(badge).toBeFocused()
  await badge.click()
  await notesOption.click()
  await expect(picker).toBeHidden()
  await expect
    .poll(() => page.evaluate(() => window.__designer.store().selection.ids))
    .toEqual([fixture.notes])

  await page.evaluate((blockId) => {
    const store = window.__designer.store()
    const block = store.followBlock.find(blockId)
    if (!block) {
      throw new Error('Missing notes follow block')
    }
    // The member bottom coincides with the page edge.
    store.followBlock.update(block.id, {
      gap: 5,
      name: block.name,
      target: block.target,
    })
  }, fixture.second)
  const single = page.getByRole('button', {
    name: '结算签收区超出设计页，点击选中',
  })
  await expect(single).toHaveText('1')
  await single.scrollIntoViewIfNeeded()
  const canvas = page.locator('[data-tutorial-control="canvas-background"]')
  const scrollBefore = await canvas.evaluate((el) => [
    el.scrollLeft,
    el.scrollTop,
  ])
  await single.click()
  await expect(picker).toBeHidden()
  await expect
    .poll(() => page.evaluate(() => window.__designer.store().selection.ids))
    .toEqual([fixture.signature])
  const scrollAfter = await canvas.evaluate((el) => [
    el.scrollLeft,
    el.scrollTop,
  ])
  expect(scrollAfter).toEqual(scrollBefore)

  expect(
    events.filter(
      (entry) => entry === 'command:before' || entry === 'command:after',
    ),
  ).toEqual([
    'command:before',
    'command:after',
    'command:before',
    'command:after',
  ])

  await single.click({ button: 'right' })
  await page
    .locator('[data-context-menu]')
    .getByRole('button', { exact: true, name: '跟随组设置' })
    .click()
  await expect(page.getByRole('dialog', { name: '编辑跟随关系' })).toBeVisible()
  await page.getByRole('button', { exact: true, name: '取消' }).click()

  await page.evaluate(() => {
    window.__designer.commands.register({
      enabled: () => false,
      id: 'data.selectFollow',
      run: (ctx) => ctx.store().selection.clear(),
      title: '选中跟随组',
    })
  })
  await expect(single).toBeDisabled()
  await single.press('Enter')
  const selection = await page.evaluate(
    () => window.__designer.store().selection.ids,
  )
  expect(selection).toEqual([fixture.signature])

  await page.evaluate((blockId) => {
    const store = window.__designer.store()
    const block = store.followBlock.find(blockId)
    if (!block) {
      throw new Error('Missing signature follow block')
    }
    store.followBlock.update(block.id, {
      gap: 2,
      name: block.name,
      target: block.target,
    })
  }, fixture.first)
  await expect(
    page.locator('[data-component="follow-overlay__overflow-badge"]'),
  ).toHaveCount(0)
})

test('lists out-of-page blocks in follow management when a chain target is itself clipped', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  await expect(page.locator('[data-designer-shell]')).toBeVisible()
  await expect(
    page.getByRole('progressbar', { exact: true, name: 'Print Studio' }),
  ).toBeHidden()
  await page.waitForFunction(() =>
    window.__designer?.commands.has('data.manageFollowBlocks'),
  )
  await page.evaluate(() => {
    const ctx = window.__designer
    const store = ctx.store()
    store.document.create()
    const pageId = store.page.activeId
    const targetTop = store.page.active.height - 35
    const table = store.element.add('rect', {
      height: 20,
      name: '业务明细',
      width: 70,
      x: 30,
      y: targetTop,
    })
    const total = store.element.add('rect', {
      height: 10,
      width: 25,
      x: 30,
      y: 15,
    })
    const signature = store.element.add('rect', {
      height: 10,
      width: 25,
      x: 30,
      y: 30,
    })
    if (!table || !total || !signature) {
      throw new Error('Missing follow fixture')
    }
    const first = store.followBlock.create(
      pageId,
      [total.id],
      { id: table.id, kind: 'element' },
      20,
      '页末合计',
    )
    if (!first) {
      throw new Error('Missing total follow block')
    }
    const second = store.followBlock.create(
      pageId,
      [signature.id],
      { id: first.id, kind: 'followBlock' },
      4,
      '末页签收',
    )
    if (!second) {
      throw new Error('Missing signature follow block')
    }
    ctx.commands.invoke('data.manageFollowBlocks')
    ctx.commands.invoke('data.selectFollow', second.id)
  })
  const badges = page.locator(
    '[data-component="follow-overlay__overflow-badge"]',
  )
  await expect(badges).toHaveCount(1)
  await expect(badges).toHaveText('1')
  const dialog = page.getByRole('dialog', { name: '跟随管理' })
  await expect(dialog).toBeVisible()
  await expect(
    dialog
      .locator('[data-part="follow-manager__card"]')
      .filter({
        has: page.getByRole('heading', { exact: true, name: '末页签收' }),
      })
      .getByText('超出设计页', { exact: true }),
  ).toBeVisible()
})
