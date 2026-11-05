import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const browser = await chromium.launch({ channel: 'msedge', headless: true })

async function verifyPan(page) {
  await page.evaluate(() => {
    window.__designer.store().view.setTool('hand')
    window.__designer.events.on('*', console.log)
  })
  const stage = page.locator('div.absolute.inset-0.overflow-auto')
  const initial = await stage.evaluate((element) => {
    element.scrollLeft = 500
    element.scrollTop = 500
    return { left: element.scrollLeft, top: element.scrollTop }
  })
  const bounds = await stage.boundingBox()
  assert(bounds, 'Missing stage bounds')
  const startX = bounds.x + 200
  const startY = bounds.y + 200
  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(startX + 40, startY + 30, { steps: 4 })
  await page.mouse.up()
  const final = await stage.evaluate((element) => {
    return { left: element.scrollLeft, top: element.scrollTop }
  })
  assert.equal(final.left, initial.left - 40)
  assert.equal(final.top, initial.top - 30)
}

async function verifyResize(page, events, multiple) {
  const before = await page.evaluate(async (isMultiple) => {
    const ctx = window.__designer
    const store = ctx.store()
    store.document.create()
    store.view.setTool('select')
    store.view.updateSettings({
      snapToElements: false,
      snapToGrid: false,
      snapToGuides: false,
    })
    const first = store.element.add('rect', {
      height: 20,
      width: 40,
      x: 40,
      y: 40,
    })
    const ids = [first.id]
    if (isMultiple) {
      const second = store.element.add('rect', {
        height: 20,
        width: 40,
        x: 100,
        y: 40,
      })
      ids.push(second.id)
    }
    store.selection.set(ids)
    await ctx.commands.execute('view.zoomFit')
    return { height: first.height, id: first.id, width: first.width }
  }, multiple)
  const handles = page.locator('.page-surface div.pointer-events-auto.h-2.w-2')
  const handle = handles.nth(multiple ? 2 : 4)
  await handle.waitFor({ state: 'visible' })
  const bounds = await handle.boundingBox()
  assert(bounds, 'Missing resize handle')
  const historyCount = events.filter((event) =>
    event.startsWith('history:pushed'),
  ).length
  await page.mouse.move(
    bounds.x + bounds.width / 2,
    bounds.y + bounds.height / 2,
  )
  await page.mouse.down()
  await page.mouse.move(
    bounds.x + bounds.width / 2 + 30,
    bounds.y + bounds.height / 2 + 20,
    { steps: 4 },
  )
  await page.mouse.up()
  const after = await page.evaluate((id) => {
    const node = window.__designer.store().element.get(id)
    return { height: node.height, width: node.width }
  }, before.id)
  assert(after.width > before.width, 'Resize did not increase width')
  assert(after.height > before.height, 'Resize did not increase height')
  assert.equal(
    events.filter((event) => event.startsWith('history:pushed')).length -
      historyCount,
    1,
    'Resize must commit history exactly once',
  )
  const restored = await page.evaluate(async (id) => {
    await window.__designer.commands.execute('edit.undo')
    const node = window.__designer.store().element.get(id)
    return { height: node.height, width: node.width }
  }, before.id)
  assert.deepEqual(restored, { height: before.height, width: before.width })
}

try {
  const page = await browser.newPage({
    viewport: { height: 1000, width: 1440 },
  })
  await page.route('**/favicon.ico', (route) => route.fulfill({ status: 204 }))
  const errors = []
  const events = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text())
    }
    if (message.type() === 'log') {
      events.push(message.text())
    }
  })
  await page.goto(process.env.DESIGNER_URL ?? 'http://127.0.0.1:5188')
  await page.waitForFunction(() => Boolean(window.__designer))
  await page.evaluate(async () => {
    const ctx = window.__designer
    const off = window.__designer.events.on('*', console.log)
    const store = ctx.store()
    const node = store.element.add('text')
    store.selection.set([node.id])
    store.element.updateProps(node.id, { text: 'Browser verification' })
    await ctx.commands.execute('edit.undo')
    await ctx.commands.execute('edit.redo')
    await ctx.commands.execute('view.toggleGrid')
    const guide = store.guide.add(store.page.activeId, 'horizontal', 15)
    store.guide.move(store.page.activeId, guide.id, 20, { transient: true })
    store.history.commit()
    store.history.undo()
    store.history.redo()
    store.selection.selectGuide(guide.id)
    await ctx.commands.execute('guide.delete')
    store.selection.set([node.id])
    await ctx.commands.execute('edit.copy')
    await ctx.commands.execute('edit.paste')
    ctx.plugins.use({
      name: 'verify:lifecycle',
      setup() {
        return () => {}
      },
    })
    ctx.plugins.dispose('verify:lifecycle')
    const queryEvents = []
    const stopQueryEvents = ctx.events.on('*', (name) => queryEvents.push(name))
    const pageId = store.page.activeId
    const group = store.repeatGroup.create(pageId, [node.id])
    await Promise.resolve()
    queryEvents.length = 0
    store.page.get(pageId)
    store.page.has(pageId)
    store.page.getIndex(pageId)
    store.view.getLayout(pageId)
    store.element.find(node.id)
    store.element.get(node.id)
    store.element.getMany([node.id])
    store.element.getByPage(pageId, { locked: false, visible: true })
    store.selection.has(node.id)
    store.selection.getNodesOnPage(pageId)
    store.guide.find('missing')
    store.guide.get(pageId, 'missing')
    store.guide.getByPage(pageId)
    store.repeatGroup.find(group.id)
    store.repeatGroup.findByElement(node.id)
    store.repeatGroup.getByPage(pageId)
    store.repeatGroup.getByElements([node.id])
    store.repeatGroup.getMembers(group.id)
    store.dataSource.get('missing')
    store.dataSource.has('missing')
    await Promise.resolve()
    if (queryEvents.length > 0) {
      throw new Error(`Queries published events: ${queryEvents.join(', ')}`)
    }
    stopQueryEvents()
    off()
  })
  await page.waitForTimeout(500)
  for (const name of [
    'element:added',
    'element:updated',
    'guide:added',
    'guide:moved',
    'guide:removed',
    'history:pushed',
    'history:changed',
    'action:guide.add',
    'action:history.undo',
    'clipboard:copied',
    'clipboard:pasted',
    'command:before',
    'command:after',
    'plugin:registered',
    'plugin:disposed',
  ]) {
    assert(
      events.some((event) => event.startsWith(name)),
      `Missing event: ${name}`,
    )
  }
  assert.equal(await page.locator('.page-surface').count(), 1)
  await verifyPan(page)
  await verifyResize(page, events, false)
  await verifyResize(page, events, true)
  for (const name of ['drag:start', 'drag:end']) {
    assert(
      events.some((event) => event.startsWith(name) && event.includes('pan')),
    )
    assert(
      events.some(
        (event) => event.startsWith(name) && event.includes('resize'),
      ),
    )
  }
  await page.screenshot({ path: 'node_modules/.cache/designer-desktop.png' })
  await page.setViewportSize({ height: 844, width: 390 })
  await page.screenshot({ path: 'node_modules/.cache/designer-mobile.png' })
  assert.deepEqual(errors, [])
  console.log(
    `Browser verification passed: ${events.length} events, no browser errors.`,
  )
} finally {
  await browser.close()
}
