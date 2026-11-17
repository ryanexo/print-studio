import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'

import type { EditorContext } from '../src/designer/context/editor-context'

async function readText(page: Page, id: string) {
  return page.evaluate((id) => {
    const context = (window as unknown as { __designer: EditorContext })
      .__designer
    return context.store().element.get(id)?.props.text
  }, id)
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.waitForFunction(() =>
    Boolean((window as unknown as { __designer?: unknown }).__designer),
  )
  await expect(
    page.getByRole('progressbar', { exact: true, name: 'Print Studio' }),
  ).toBeHidden()
  await page.evaluate(() => {
    const ctx = (window as unknown as { __designer: EditorContext }).__designer
    ctx.events.on('*', console.log)
    ctx.store().document.create()
  })
})

test('opens submenus for hover and keyboard focus without retaining mouse focus', async ({
  page,
}) => {
  await page.locator('[data-menu-label="排版"]').click()
  const trigger = page.getByRole('button', { exact: true, name: '图层' })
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

test('saves inline text on selection changes and keeps cancel and undo working', async ({
  page,
}) => {
  const ids = await page.evaluate(() => {
    const store = (
      window as unknown as { __designer: EditorContext }
    ).__designer.store()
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
    const store = (
      window as unknown as { __designer: EditorContext }
    ).__designer.store()
    store.history.undo()
  })
  expect(await readText(page, ids.text)).toBe('Original')
  await page.evaluate(() => {
    ;(window as unknown as { __designer: EditorContext }).__designer
      .store()
      .history.redo()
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

test('keeps inline text editing active when clicking empty space inside its bounds', async ({
  page,
}) => {
  const id = await page.evaluate(() => {
    const store = (
      window as unknown as { __designer: EditorContext }
    ).__designer.store()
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
        const store = (
          window as unknown as { __designer: EditorContext }
        ).__designer.store()
        store.element.updateProps(id, { verticalAlign })
      },
      { id, verticalAlign },
    )
    await text.dblclick()
    const bounds = await text.boundingBox()
    if (!bounds) {
      throw new Error('Missing text geometry')
    }
    const offset = verticalAlign === 'bottom' ? 0.2 : 0.8
    await page.mouse.click(
      bounds.x + bounds.width / 2,
      bounds.y + bounds.height * offset,
    )
    await expect(editor).toBeFocused()
    await expect
      .poll(() =>
        page.evaluate(() => {
          return (
            window as unknown as { __designer: EditorContext }
          ).__designer.store().selection.editingId
        }),
      )
      .toBe(id)
    await editor.fill(`Edited ${verticalAlign}`)
    await page.mouse.click(bounds.x - 15, bounds.y - 15)
    await expect.poll(() => readText(page, id)).toBe(`Edited ${verticalAlign}`)
  }
})

test('shows a transparent canvas editor with a compact variable button', async ({
  page,
}) => {
  const id = await page.evaluate(() => {
    const store = (
      window as unknown as { __designer: EditorContext }
    ).__designer.store()
    const node = store.element.add('text', {
      height: 60,
      width: 90,
      x: 20,
      y: 20,
    })
    if (!node) {
      throw new Error('Missing text fixture')
    }
    store.element.updateProps(node.id, {
      background: '#ff0000',
      text: 'Original',
    })
    store.selection.set([node.id])
    return node.id
  })
  const text = page.locator(`[data-element-id="${id}"]`)
  await text.dblclick()
  const field = text.locator('.variable-text-canvas-editor')
  const editor = field.locator('.variable-text__editor')
  const actions = field.locator('.variable-text__actions')
  await expect(field).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(editor).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  const fieldBounds = await field.boundingBox()
  const actionsBounds = await actions.boundingBox()
  if (!fieldBounds || !actionsBounds) {
    throw new Error('Missing canvas editor geometry')
  }
  expect(actionsBounds.height).toBeLessThanOrEqual(32)
  expect(actionsBounds.y + actionsBounds.height).toBeLessThanOrEqual(
    fieldBounds.y + 1,
  )
  await editor.press('End')
  await field.getByRole('button', { name: '插入变量' }).click()
  const picker = page.locator('.binding-picker')
  await expect(picker).toBeVisible()
  await picker.getByRole('button', { name: '当前页码' }).click()
  await picker.getByRole('button', { name: '应用' }).click()
  await expect(editor).toBeFocused()
  await expect(editor.locator('.variable-text__chip')).toHaveText('当前页码')
  await editor.press('Control+Enter')
  await expect
    .poll(() => readText(page, id))
    .toBe('Original{{ $document.pageNumber }}')
})

test('keeps continuous and composed text input in element settings', async ({
  page,
}) => {
  const id = await page.evaluate(() => {
    const store = (
      window as unknown as { __designer: EditorContext }
    ).__designer.store()
    const node = store.element.add('text')
    if (!node) {
      throw new Error('Missing text fixture')
    }
    store.element.updateProps(node.id, { text: 'Original' })
    store.selection.set([node.id])
    store.ui.openDialog('element')
    return node.id
  })
  const dialog = page.locator('.base-dialog-host[data-dialog-active="true"]')
  await dialog.getByText('文本', { exact: true }).last().click()
  const editor = dialog.locator(
    '[data-inspector-key="text"] [contenteditable="true"]',
  )
  const field = editor.locator('..')
  const actions = field.locator('.variable-text__actions')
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
    ;(window as unknown as { __designer: EditorContext }).__designer
      .store()
      .history.undo()
  })
  expect(await readText(page, id)).toBe('Original')
})

test('keeps rotated elements aligned with their controls while dragging at different zooms', async ({
  page,
}) => {
  const id = await page.evaluate(() => {
    const store = (
      window as unknown as { __designer: EditorContext }
    ).__designer.store()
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
        const store = (
          window as unknown as { __designer: EditorContext }
        ).__designer.store()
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
      ;(window as unknown as { __designer: EditorContext }).__designer
        .store()
        .history.undo()
    })
    const restored = await element.boundingBox()
    expect(restored?.x).toBeCloseTo(start.x, 0)
    expect(restored?.y).toBeCloseTo(start.y, 0)
  }
})
