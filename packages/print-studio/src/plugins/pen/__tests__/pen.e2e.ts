import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'

import { penPointToPage } from '../editing-geometry'
import { readPenPath } from '../geometry'

async function readPath(page: Page, id: string) {
  return page.evaluate((id) => {
    const context = (
      window as unknown as {
        __designer: import('../../../designer/context/editor-context').EditorContext
      }
    ).__designer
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

test('draws curves and polygons through plugin commands with one history entry', async ({
  page,
}) => {
  const errors: string[] = []
  const events: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => events.push(message.text()))
  await page.goto('/')
  await expect(page.locator('[data-designer-shell]')).toBeVisible({
    timeout: 30000,
  })
  await page.evaluate(() => {
    const ctx = (
      window as unknown as {
        __designer: import('../../../designer/context/editor-context').EditorContext
      }
    ).__designer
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
  await page.mouse.move(x + 35, y - 20, { steps: 5 })
  await page.mouse.up()
  await page.mouse.click(x + 130, y + 50)
  await page.mouse.click(x + 180, y + 110)
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-pen-edit-overlay]')).toBeVisible()
  const result = await page.evaluate(() => {
    const ctx = (
      window as unknown as {
        __designer: import('../../../designer/context/editor-context').EditorContext
      }
    ).__designer
    const store = ctx.store()
    const created = store.scope.active?.elements.at(-1)
    const activeTool = store.view.activeTool
    const selection = [...store.selection.ids]
    const before = store.scope.active?.elements.length
    store.history.undo()
    const undone = store.scope.active?.elements.length
    store.history.redo()
    const redone = store.scope.active?.elements.at(-1)
    return { activeTool, before, created, redone, selection, undone }
  })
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
    const ctx = (
      window as unknown as {
        __designer: import('../../../designer/context/editor-context').EditorContext
      }
    ).__designer
    return ctx.store().scope.active?.elements.at(-1)?.props.closed
  })
  expect(closed).toBe(true)
  await page.mouse.click(x + 20, y + 270)
  await page.keyboard.press('Escape')
  await expect(overlay.locator('rect')).toHaveCount(0)
  const registryEvents: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'log') {
      registryEvents.push(message.text())
    }
  })
  await page.evaluate(() => {
    const ctx = (
      window as unknown as {
        __designer: import('../../../designer/context/editor-context').EditorContext
      }
    ).__designer
    ctx.events.on('*', console.log)
    ctx.plugins.disable('print-studio:pen-tool')
  })
  await expect(page.locator('[data-pen-overlay]')).toHaveCount(0)
  const tool = page.getByRole('button', { exact: true, name: '钢笔（P）' })
  await expect(tool).toHaveCount(0)
  await expect(
    page.locator('[data-element-id] .pen-preview path').first(),
  ).toBeVisible()
  await page.keyboard.press('p')
  await expect(page.getByRole('button', { name: /选择.*V/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  expect(
    registryEvents.filter((message) => message.startsWith('elements:changed')),
  ).toHaveLength(1)
  await page.evaluate(async () => {
    const ctx = (
      window as unknown as {
        __designer: import('../../../designer/context/editor-context').EditorContext
      }
    ).__designer
    await ctx.plugins.enable('print-studio:pen-tool')
  })
  await expect(tool).toBeVisible()
  expect(errors).toEqual([])
})

test('edits transformed anchors, cancels drags, and restores paths after reload', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await expect(page.locator('[data-designer-shell]')).toBeVisible({
    timeout: 30000,
  })
  await page.evaluate(() => {
    const context = (
      window as unknown as {
        __designer: import('../../../designer/context/editor-context').EditorContext
      }
    ).__designer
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
    const context = (
      window as unknown as {
        __designer: import('../../../designer/context/editor-context').EditorContext
      }
    ).__designer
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
    const context = (
      window as unknown as {
        __designer: import('../../../designer/context/editor-context').EditorContext
      }
    ).__designer
    context.store().history.undo()
    context.store().selection.set([id])
  }, metadata.id)
  expect(await readPath(page, metadata.id)).toEqual(original)
  await page.evaluate((id) => {
    const context = (
      window as unknown as {
        __designer: import('../../../designer/context/editor-context').EditorContext
      }
    ).__designer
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
  await expect
    .poll(async () => {
      return page.evaluate((id) => {
        const raw = localStorage.getItem('print-studio:document')
        if (!raw) {
          return undefined
        }
        const document = JSON.parse(
          raw,
        ) as import('../../../core/types').PrintDocument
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
