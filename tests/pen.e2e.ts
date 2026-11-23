import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { penPointToPage, readPenPath } from '@printstack/print-studio'

async function readPath(page: Page, id: string) {
  return page.evaluate((id) => {
    const context = window.__designer
    return context.store().element.get(id)
  }, id)
}

async function dragControl(
  page: Page,
  control: Locator,
  x: number,
  y: number,
  cancel = false,
) {
  const box = await control.boundingBox()
  if (!box) {
    throw new Error('Missing control')
  }
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + x, box.y + box.height / 2 + y, {
    steps: 8,
  })
  if (cancel) {
    await page.keyboard.press('Escape')
  }
  await page.mouse.up()
}

test('draws curves and polygons through designer commands with one history entry', async ({
  page,
}) => {
  const errors: string[] = []
  const events: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => events.push(message.text()))
  await page.goto('/tests/standalone.html')
  await expect(page.locator('[data-designer-shell]')).toBeVisible({
    timeout: 30000,
  })
  await page.evaluate(() => {
    const ctx = window.__designer
    ctx.events.on('*', console.log)
    ctx.store().document.create()
  })
  await page.getByRole('button', { exact: true, name: '钢笔（P）' }).click()
  const surface = page.locator('[data-page-surface]').first()
  const overlay = surface.locator('[data-pen-overlay]')
  await expect(overlay).toBeVisible()
  const box = await overlay.boundingBox()
  if (!box) {
    throw new Error('Missing surface')
  }
  const x = box.x + 80
  const y = box.y + 80
  await page.mouse.move(x, y)
  await page.mouse.down()
  await overlay.dispatchEvent('pointerdown', {
    bubbles: true,
    button: 0,
    clientX: x + 75,
    clientY: y + 75,
    pointerId: 42,
    pointerType: 'touch',
  })
  await overlay.dispatchEvent('pointercancel', {
    bubbles: true,
    pointerId: 42,
    pointerType: 'touch',
  })
  await page.mouse.move(x + 35, y - 20, { steps: 5 })
  await page.mouse.up()
  await page.mouse.click(x + 130, y + 50)
  await page.mouse.click(x + 180, y + 110)
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-pen-edit-overlay]')).toBeVisible()
  const result = await page.evaluate(() => {
    const ctx = window.__designer
    const store = ctx.store()
    const created = store.scope.active?.elements.at(-1)
    const activeTool = store.view.activeTool
    const selection = [...store.selection.ids]
    const before = store.scope.active?.elements.length
    store.history.undo()
    const undone = store.scope.active?.elements.length
    store.history.redo()
    const redone = store.scope.active?.elements.at(-1)
    const hasPenPlugin =
      ctx.plugins.has('print-studio:pen-tool') ||
      ctx.plugins.has('builtin:pen-tool')
    return {
      activeTool,
      before,
      created,
      hasPenPlugin,
      redone,
      selection,
      undone,
    }
  })
  expect(result.hasPenPlugin).toBe(false)
  expect(result.created?.type).toBe('pen-path')
  expect(result.activeTool).toBe('select')
  expect(result.selection).toEqual([result.created?.id])
  expect(events.some((event) => event.startsWith('element:added'))).toBe(true)
  expect(events.some((event) => event.startsWith('selection:changed'))).toBe(
    true,
  )
  expect(events.some((event) => event.startsWith('tool:changed'))).toBe(true)
  expect(result.created?.props.anchors).toHaveLength(3)
  const anchors = result.created?.props.anchors as {
    outgoing: { x: number; y: number }
    point: { x: number; y: number }
  }[]
  expect(anchors[0].outgoing).not.toEqual(anchors[0].point)
  expect(result.undone).toBe((result.before ?? 0) - 1)
  expect(result.redone?.id).toBe(result.created?.id)
  await page.getByRole('button', { exact: true, name: '钢笔（P）' }).click()
  await page.mouse.click(x + 20, y + 160)
  await page.mouse.click(x + 130, y + 170)
  await page.mouse.click(x + 80, y + 240)
  await page.mouse.click(x + 20, y + 160)
  const closed = await page.evaluate(() => {
    const ctx = window.__designer
    return ctx.store().scope.active?.elements.at(-1)?.props.closed
  })
  expect(closed).toBe(true)
  await page.mouse.click(x + 20, y + 270)
  await page.keyboard.press('Escape')
  await expect(overlay.locator('rect')).toHaveCount(0)
  await page.keyboard.press('v')
  await expect(overlay).toHaveCount(0)
  await expect(
    page
      .locator('[data-element-id] [data-test-part="pen-preview"] path')
      .first(),
  ).toBeVisible()
  await page.keyboard.press('p')
  await expect(overlay).toBeVisible()
  await expect(overlay.locator('rect')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('shows the current anchor and handle editing mode while hovering and dragging', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  await expect(page.locator('[data-designer-shell]')).toBeVisible({
    timeout: 30000,
  })
  await page.evaluate(() => {
    const context = window.__designer
    context.events.on('*', console.log)
    context.store().document.create()
  })
  await page.getByRole('button', { exact: true, name: '钢笔（P）' }).click()
  const box = await page.locator('[data-pen-overlay]').first().boundingBox()
  if (!box) {
    throw new Error('Missing pen surface')
  }
  await page.mouse.move(box.x + 100, box.y + 100)
  await page.mouse.down()
  await page.mouse.move(box.x + 135, box.y + 80, { steps: 5 })
  await page.mouse.up()
  await page.mouse.click(box.x + 200, box.y + 150)
  await page.keyboard.press('Enter')

  const overlay = page.locator('[data-pen-edit-overlay]')
  const point = overlay.locator(
    '[data-pen-control="point"][data-anchor-index="0"]',
  )
  const handle = overlay.locator(
    '[data-pen-control="outgoing"][data-anchor-index="0"]',
  )
  await point.hover()
  await expect(point).toHaveCSS('cursor', 'move')
  await page.keyboard.down('Alt')
  await expect(point).toHaveCSS('cursor', 'cell')
  await page.mouse.down()
  await expect(overlay).toHaveCSS('cursor', 'cell')
  await page.keyboard.up('Alt')
  await expect(overlay).toHaveCSS('cursor', 'cell')
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(point).toHaveCSS('cursor', 'move')

  await point.hover()
  await page.mouse.down()
  await page.mouse.move(box.x + 150, box.y + 120)
  await expect(overlay).toHaveCSS('cursor', 'move')
  await page.keyboard.press('Escape')
  await page.mouse.up()

  await handle.hover()
  await expect(handle).toHaveCSS('cursor', 'grab')
  await page.mouse.down()
  await page.mouse.move(box.x + 160, box.y + 65)
  await expect(overlay).toHaveCSS('cursor', 'grabbing')
  await page.keyboard.down('Alt')
  await expect(overlay).toHaveCSS('cursor', 'crosshair')
  await page.keyboard.up('Alt')
  await expect(overlay).toHaveCSS('cursor', 'grabbing')
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await page.keyboard.down('Alt')
  await expect(handle).toHaveCSS('cursor', 'crosshair')
  await page.keyboard.up('Alt')
  await expect(handle).toHaveCSS('cursor', 'grab')
})

test('edits transformed anchors, cancels drags, and restores paths after reload', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/tests/standalone.html')
  await expect(page.locator('[data-designer-shell]')).toBeVisible({
    timeout: 30000,
  })
  await page.evaluate(() => {
    const context = window.__designer
    context.events.on('*', console.log)
    context.store().document.create()
  })
  await page.getByRole('button', { exact: true, name: '钢笔（P）' }).click()
  const box = await page.locator('[data-pen-overlay]').first().boundingBox()
  if (!box) {
    throw new Error('Missing pen surface')
  }
  const x = box.x + 100
  const y = box.y + 100
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 30, y - 20, { steps: 5 })
  await page.mouse.up()
  await page.mouse.click(x + 120, y + 70)
  await page.mouse.click(x + 180, y + 130)
  await page.keyboard.press('Enter')
  await page.keyboard.press('v')
  const metadata = await page.evaluate(() => {
    const context = window.__designer
    const store = context.store()
    const node = store.scope.active?.elements.at(-1)
    if (!node) {
      throw new Error('Missing created path')
    }
    store.element.update(node.id, {
      height: node.height * 0.8,
      rotation: 25,
      width: node.width * 1.3,
    })
    return { id: node.id, pxPerMm: store.view.pxPerMm }
  })
  const editOverlay = page.locator('[data-pen-edit-overlay]')
  await expect(editOverlay).toBeVisible()
  const original = await readPath(page, metadata.id)
  if (!original) {
    throw new Error('Missing original path')
  }
  const originalPoint = penPointToPage(
    original,
    readPenPath(original.props).anchors[0].point,
  )
  const otherPoint = penPointToPage(
    original,
    readPenPath(original.props).anchors[2].point,
  )
  await dragControl(
    page,
    editOverlay.locator('[data-pen-control="point"][data-anchor-index="0"]'),
    24,
    15,
  )
  const edited = await readPath(page, metadata.id)
  if (!edited) {
    throw new Error('Missing edited path')
  }
  const editedPoint = penPointToPage(
    edited,
    readPenPath(edited.props).anchors[0].point,
  )
  expect(editedPoint.x - originalPoint.x).toBeCloseTo(24 / metadata.pxPerMm, 1)
  expect(editedPoint.y - originalPoint.y).toBeCloseTo(15 / metadata.pxPerMm, 1)
  const unchangedPoint = penPointToPage(
    edited,
    readPenPath(edited.props).anchors[2].point,
  )
  expect(unchangedPoint.x).toBeCloseTo(otherPoint.x, 1)
  expect(unchangedPoint.y).toBeCloseTo(otherPoint.y, 1)
  await page.evaluate((id) => {
    const context = window.__designer
    context.store().history.undo()
    context.store().selection.set([id])
  }, metadata.id)
  expect(await readPath(page, metadata.id)).toEqual(original)
  await page.evaluate((id) => {
    const context = window.__designer
    context.store().history.redo()
    context.store().selection.set([id])
  }, metadata.id)
  expect(await readPath(page, metadata.id)).toEqual(edited)
  await dragControl(
    page,
    editOverlay.locator('[data-pen-control="point"][data-anchor-index="1"]'),
    20,
    12,
    true,
  )
  expect(await readPath(page, metadata.id)).toEqual(edited)

  const incoming = penPointToPage(
    edited,
    readPenPath(edited.props).anchors[0].incoming,
  )
  await page.keyboard.down('Alt')
  await dragControl(
    page,
    editOverlay.locator('[data-pen-control="outgoing"][data-anchor-index="0"]'),
    20,
    -12,
  )
  await page.keyboard.up('Alt')
  const handled = await readPath(page, metadata.id)
  if (!handled) {
    throw new Error('Missing handle edit')
  }
  const unchangedHandle = penPointToPage(
    handled,
    readPenPath(handled.props).anchors[0].incoming,
  )
  expect(unchangedHandle.x).toBeCloseTo(incoming.x, 1)
  expect(unchangedHandle.y).toBeCloseTo(incoming.y, 1)
  const anchorGroup = editOverlay
    .locator('[data-pen-control="point"][data-anchor-index="0"]')
    .locator('..')
  const lines = anchorGroup.locator('line')
  const coordinates = await lines.evaluateAll((elements) => {
    return elements.map((element) => {
      return ['x1', 'y1', 'x2', 'y2'].map((name) => element.getAttribute(name))
    })
  })
  expect(coordinates).toHaveLength(2)
  expect(coordinates[0].slice(2)).toEqual(coordinates[1].slice(0, 2))
  const anchorBeforeReset = readPenPath(handled.props).anchors[0]
  const anchorPage = penPointToPage(handled, anchorBeforeReset.point)
  const otherPage = penPointToPage(
    handled,
    readPenPath(handled.props).anchors[2].point,
  )
  await anchorGroup.locator('[data-pen-control="point"]').dblclick()
  const reset = await readPath(page, metadata.id)
  if (!reset) {
    throw new Error('Missing reset path')
  }
  const resetAnchors = readPenPath(reset.props).anchors
  expect(resetAnchors[0].incoming).toEqual(resetAnchors[0].point)
  expect(resetAnchors[0].outgoing).toEqual(resetAnchors[0].point)
  expect(penPointToPage(reset, resetAnchors[0].point).x).toBeCloseTo(
    anchorPage.x,
    8,
  )
  expect(penPointToPage(reset, resetAnchors[0].point).y).toBeCloseTo(
    anchorPage.y,
    8,
  )
  expect(penPointToPage(reset, resetAnchors[2].point).x).toBeCloseTo(
    otherPage.x,
    8,
  )
  expect(penPointToPage(reset, resetAnchors[2].point).y).toBeCloseTo(
    otherPage.y,
    8,
  )
  await page.evaluate(() => window.__designer.store().history.undo())
  expect(await readPath(page, metadata.id)).toEqual(handled)
  await page.evaluate(() => window.__designer.store().history.redo())
  expect(await readPath(page, metadata.id)).toEqual(reset)
  await page.evaluate(() => window.__designer.store().history.undo())
  await expect
    .poll(async () => {
      return page.evaluate((id) => {
        const raw = localStorage.getItem('print-studio:document')
        if (!raw) {
          return undefined
        }
        const document = JSON.parse(
          raw,
        ) as import('@printstack/print-studio').PrintDocument
        return document.pages
          .flatMap((page) => page.elements)
          .find((node) => node.id === id)
      }, metadata.id)
    })
    .toEqual(handled)
  await page.reload()
  await expect(page.locator('[data-designer-shell]')).toBeVisible({
    timeout: 30000,
  })
  expect(await readPath(page, metadata.id)).toEqual(handled)
  await page.locator(`[data-element-id="${metadata.id}"]`).click()
  await expect(editOverlay).toBeVisible()
  expect(errors).toEqual([])
})

test('resets only the double-clicked anchor when anchor hit areas overlap', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  await expect(page.locator('[data-designer-shell]')).toBeVisible()
  const id = await page.evaluate(() => {
    const ctx = window.__designer
    ctx.events.on('*', console.log)
    const store = ctx.store()
    store.document.create()
    const spacing = 4 / store.view.pxPerMm
    const node = store.element.add('pen-path', {
      height: 30,
      props: {
        anchors: [
          {
            incoming: { x: 0, y: 10 },
            outgoing: { x: 10, y: 0 },
            point: { x: 0, y: 10 },
          },
          {
            incoming: { x: 15, y: 20 },
            outgoing: { x: 20, y: 5 },
            point: { x: spacing, y: 10 },
          },
          {
            incoming: { x: 40, y: 30 },
            outgoing: { x: 40, y: 30 },
            point: { x: 40, y: 30 },
          },
        ],
        viewHeight: 30,
        viewWidth: 40,
      },
      width: 40,
      x: 30,
      y: 30,
    })
    if (!node) {
      throw new Error('Missing pen path')
    }
    store.selection.set([node.id])
    return node.id
  })
  const anchor = page.locator(
    '[data-pen-edit-overlay] [data-pen-control="point"][data-anchor-index="1"]',
  )
  await anchor.dblclick()
  const node = await readPath(page, id)
  if (!node) {
    throw new Error('Missing edited pen path')
  }
  const [first, second] = readPenPath(node.props).anchors
  expect(first.outgoing).not.toEqual(first.point)
  expect(second.incoming).toEqual(second.point)
  expect(second.outgoing).toEqual(second.point)
  await anchor.dblclick()
  await page.evaluate(() => window.__designer.store().history.undo())
  const restored = await readPath(page, id)
  if (!restored) {
    throw new Error('Missing restored pen path')
  }
  const restoredAnchor = readPenPath(restored.props).anchors[1]
  expect(restoredAnchor.outgoing).not.toEqual(restoredAnchor.point)
})

test('adds and deletes anchors while preserving path movement and history', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  await expect(page.locator('[data-designer-shell]')).toBeVisible()
  const id = await page.evaluate(() => {
    const ctx = window.__designer
    ctx.events.on('*', console.log)
    const store = ctx.store()
    store.document.create()
    const node = store.element.add('pen-path', {
      height: 40,
      props: {
        anchors: [
          {
            incoming: { x: 10, y: 20 },
            outgoing: { x: 10, y: 20 },
            point: { x: 10, y: 20 },
          },
          {
            incoming: { x: 70, y: 20 },
            outgoing: { x: 70, y: 20 },
            point: { x: 70, y: 20 },
          },
        ],
        viewHeight: 40,
        viewWidth: 80,
      },
      width: 80,
      x: 30,
      y: 30,
    })
    if (!node) {
      throw new Error('Missing pen path')
    }
    store.selection.set([node.id])
    return node.id
  })
  const surface = page.locator('[data-page-surface]').first()
  const box = await surface.boundingBox()
  if (!box) {
    throw new Error('Missing page surface')
  }
  const scale = await page.evaluate(
    () => window.__designer.store().view.pxPerMm,
  )
  const x = box.x + 70 * scale
  const y = box.y + 50 * scale
  const overlay = page.locator('[data-pen-edit-overlay]')
  await expect
    .poll(() =>
      page.evaluate(
        ({ x, y }) =>
          document
            .elementFromPoint(x, y)
            ?.matches('[data-test-part="pen-path-hit"]'),
        { x, y },
      ),
    )
    .toBe(true)
  await page.mouse.move(x, y)
  await page.mouse.click(x, y)
  await expect(overlay.locator('[data-pen-control="point"]')).toHaveCount(3)
  await expect(
    overlay.locator('[data-pen-control="point"][data-selected="true"]'),
  ).toHaveCount(1)
  await page.keyboard.press('Delete')
  await expect(overlay.locator('[data-pen-control="point"]')).toHaveCount(2)
  await page.evaluate(() => window.__designer.store().history.undo())
  await page.evaluate(
    (nodeId) => window.__designer.store().selection.set([nodeId]),
    id,
  )
  await expect(overlay.locator('[data-pen-control="point"]')).toHaveCount(3)
  await page.evaluate(() => window.__designer.store().history.undo())
  await page.evaluate(
    (nodeId) => window.__designer.store().selection.set([nodeId]),
    id,
  )
  await expect(overlay.locator('[data-pen-control="point"]')).toHaveCount(2)
  const anchor = overlay.locator('[data-pen-control="point"]').first()
  await anchor.click()
  await page.keyboard.press('Backspace')
  await expect(page.getByText('开放路径至少保留两个锚点。')).toBeVisible()
  await expect(overlay.locator('[data-pen-control="point"]')).toHaveCount(2)
  await page.keyboard.press('Escape')
  await expect(overlay.locator('[data-selected="true"]')).toHaveCount(0)
  const before = await readPath(page, id)
  const dragStart = page.waitForEvent('console', {
    predicate: (message) => message.text().startsWith('drag:start'),
  })
  const dragEnd = page.waitForEvent('console', {
    predicate: (message) => message.text().startsWith('drag:end'),
  })
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 30, y + 15, { steps: 8 })
  await page.mouse.up()
  await Promise.all([dragStart, dragEnd])
  const after = await readPath(page, id)
  if (!before || !after) {
    throw new Error('Missing pen path during movement')
  }
  expect(after.x).not.toBe(before.x)
  expect(readPenPath(after.props).anchors).toHaveLength(2)
})
