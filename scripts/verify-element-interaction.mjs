import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const browser = await chromium.launch({ channel: 'msedge', headless: true })

try {
  const page = await browser.newPage({
    viewport: { height: 1000, width: 1440 },
  })
  const errors = []
  const events = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'log') {
      events.push(message.text())
    }
  })
  await page.goto(process.env.DESIGNER_URL ?? 'http://127.0.0.1:5188')
  await page.waitForFunction(() => Boolean(window.__designer))
  await page.evaluate(() => {
    window.__designer.events.on('*', console.log)
  })

  for (const type of ['line', 'rect', 'text']) {
    const id = await page.evaluate(async (elementType) => {
      const ctx = window.__designer
      const store = ctx.store()
      store.document.create()
      store.view.setTool('select')
      const node = store.element.add(elementType, {
        height: 20,
        width: 60,
        x: 40,
        y: 40,
      })
      store.element.toggleFlag(node.id, 'locked')
      store.selection.clear()
      await ctx.commands.execute('view.zoomFit')
      return node.id
    }, type)
    const surface = page.locator('.page-surface')
    const wrapper = surface.locator(':scope > .element-interaction-disabled')
    await wrapper.waitFor({ state: 'attached' })
    const target =
      type === 'line' ? wrapper.locator('svg line:last-child') : wrapper
    const bounds = await target.boundingBox()
    assert(bounds, `Missing ${type} bounds`)
    const position = {
      x: bounds.x + bounds.width / 2,
      y: bounds.y + bounds.height / 2,
    }
    assert.equal(
      await target.evaluate(
        (element) => getComputedStyle(element).pointerEvents,
      ),
      'none',
      `${type} descendant must not override interaction permissions`,
    )
    await page.mouse.move(position.x, position.y)
    await page.mouse.click(position.x, position.y)
    assert.deepEqual(
      await page.evaluate(() => window.__designer.store().selection.ids),
      [],
      `Locked ${type} was selected`,
    )
    await page.mouse.click(position.x, position.y, { button: 'right' })
    const lockedMenu = await page.evaluate(() => {
      const store = window.__designer.store()
      return {
        ids: store.selection.ids,
        labels: store.ui.contextMenu.items.map((item) => item.label),
      }
    })
    assert.deepEqual(lockedMenu.ids, [])
    assert(lockedMenu.labels.includes('页面设置…'), 'Expected page menu')
    assert(!lockedMenu.labels.includes('创建副本'), 'Unexpected element menu')
    await page.evaluate((nodeId) => {
      const store = window.__designer.store()
      store.ui.closeContextMenu()
      store.element.toggleFlag(nodeId, 'locked')
    }, id)
    await page.mouse.click(position.x, position.y)
    assert.deepEqual(
      await page.evaluate(() => window.__designer.store().selection.ids),
      [id],
      `Unlocked ${type} must be selectable`,
    )
    await page.mouse.click(position.x, position.y, { button: 'right' })
    assert(
      await page.evaluate(() => {
        return window.__designer.store().ui.contextMenu.items.some((item) => {
          return item.label === '创建副本'
        })
      }),
      `Unlocked ${type} must open its element menu`,
    )
    await page.evaluate(() => window.__designer.store().ui.closeContextMenu())
  }

  const underlyingId = await page.evaluate(async () => {
    const ctx = window.__designer
    const store = ctx.store()
    store.document.create()
    const underlying = store.element.add('rect', {
      height: 40,
      width: 80,
      x: 30,
      y: 30,
    })
    const line = store.element.add('line', {
      height: 20,
      width: 60,
      x: 40,
      y: 40,
    })
    store.element.toggleFlag(line.id, 'locked')
    store.selection.clear()
    await ctx.commands.execute('view.zoomFit')
    return underlying.id
  })
  const hitArea = page.locator(
    '.element-interaction-disabled svg line:last-child',
  )
  const bounds = await hitArea.boundingBox()
  assert(bounds)
  await page.mouse.click(
    bounds.x + bounds.width / 2,
    bounds.y + bounds.height / 2,
  )
  assert.deepEqual(
    await page.evaluate(() => window.__designer.store().selection.ids),
    [underlyingId],
    'Locked line must allow clicks through to underlying elements',
  )
  assert(events.some((event) => event.startsWith('selection:changed')))
  assert(events.some((event) => event.startsWith('action:element.toggleFlag')))
  assert.deepEqual(errors, [])
  console.log(
    'Element interaction verification passed: lock, unlock, menus, click-through, events.',
  )
} finally {
  await browser.close()
}
