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
    if (message.type() === 'error') {
      errors.push(message.text())
    }
    if (message.type() === 'log') {
      events.push(message.text())
    }
  })
  await page.route('**/favicon.ico', (route) => route.fulfill({ status: 204 }))
  await page.goto(process.env.DESIGNER_URL ?? 'http://127.0.0.1:5189')
  await page.waitForFunction(() => Boolean(window.__designer))
  await page.evaluate(() => {
    window.__designer.events.on('*', console.log)
    const store = window.__designer.store()
    store.document.create()
    const node = store.element.add('text')
    store.selection.set([node.id])
    store.dataSource.upsert({
      key: 'items',
      label: 'Items',
      sampleData: [{ name: 'Example' }],
      schema: [
        {
          children: [{ name: 'name', type: 'string' }],
          name: 'items',
          type: 'array',
        },
      ],
    })
  })

  for (const viewport of [
    { height: 1000, width: 1440 },
    { height: 844, width: 390 },
  ]) {
    await page.setViewportSize(viewport)
    for (const name of [
      'page',
      'guide',
      'canvas-color',
      'datasource',
      'preview',
      'repeat',
      'element',
    ]) {
      await page.evaluate(
        (dialogName) => window.__designer.store().ui.openDialog(dialogName),
        name,
      )
      const dialog = page.getByRole('dialog')
      await dialog.waitFor({ state: 'visible' })
      await page.waitForTimeout(350)
      const bounds = await dialog.locator('.base-dialog').boundingBox()
      assert(bounds, `Missing bounds for ${name}`)
      assert.equal(
        await dialog
          .locator('.base-dialog')
          .evaluate((element) => getComputedStyle(element).padding),
        '0px',
        'Shared dialog styles did not reach the teleported card',
      )
      assert(bounds.x >= 0 && bounds.y >= 0, `${name} starts outside viewport`)
      assert(
        bounds.x + bounds.width <= viewport.width + 1,
        `${name} overflows horizontally`,
      )
      assert(
        bounds.y + bounds.height <= viewport.height + 1,
        `${name} overflows vertically`,
      )
      assert(
        await dialog.evaluate((element) =>
          element.contains(document.activeElement),
        ),
        `${name} did not receive focus`,
      )
      assert.equal(
        await page.evaluate(() => getComputedStyle(document.body).overflowY),
        'hidden',
      )

      await page.mouse.click(4, 4)
      assert(
        await dialog.evaluate((element) =>
          element.contains(document.activeElement),
        ),
        'Overlay click moved focus outside the dialog',
      )
      await page.keyboard.press('Delete')
      assert.equal(
        await page.evaluate(
          () => window.__designer.store().selection.ids.length,
        ),
        1,
        'Overlay focus loss allowed a designer shortcut',
      )
      assert.equal(
        await page.evaluate(
          () => window.__designer.store().ui.activeDialog.name,
        ),
        name,
        'Overlay must not discard changes',
      )
      await dialog
        .getByRole('button', { exact: true, name: '关闭' })
        .first()
        .focus()
      await page.keyboard.press('Delete')
      assert.equal(
        await page.evaluate(
          () => window.__designer.store().selection.ids.length,
        ),
        1,
        'Modal Delete reached designer',
      )

      if (name === 'preview') {
        const frame = page.frameLocator('iframe[title="打印预览"]')
        await frame.locator('body').waitFor()
        assert(
          (await frame.locator('body').innerHTML()).length > 0,
          'Blank preview',
        )
      }
      if (name === 'repeat') {
        await dialog.getByRole('button', { name: /未绑定/ }).click()
        const child = page.getByRole('dialog', {
          exact: true,
          name: '选择循环集合（数组字段）',
        })
        await child.waitFor({ state: 'visible' })
        await page.waitForTimeout(350)
        await page.keyboard.press('Escape')
        await child.waitFor({ state: 'detached' })
        assert.equal(
          await page.evaluate(
            () => window.__designer.store().ui.activeDialog.name,
          ),
          'repeat',
        )
        assert(
          await dialog.evaluate((element) =>
            element.contains(document.activeElement),
          ),
          'Nested close did not restore parent focus',
        )
        await dialog.getByRole('button', { name: /未绑定/ }).click()
        await child.waitFor({ state: 'visible' })
        await child.locator('div[title="items"]').click()
        await child.waitFor({ state: 'detached' })
        assert.equal(
          await dialog
            .getByRole('button', { exact: true, name: 'items' })
            .count(),
          1,
          'Binding apply did not update the form',
        )
      }
      await page.screenshot({
        path: `node_modules/.cache/dialog-${name}-${viewport.width}.png`,
      })
      await page.keyboard.press('Escape')
      await dialog.waitFor({ state: 'detached' })
      assert.equal(
        await page.evaluate(
          () => window.__designer.store().ui.activeDialog.name,
        ),
        null,
      )
    }
  }
  await page.setViewportSize({ height: 1000, width: 1440 })
  const pageCount = await page.evaluate(
    () => window.__designer.store().document.data.pages.length,
  )
  await page.evaluate(() => window.__designer.store().ui.openDialog('page'))
  const pageDialog = page.getByRole('dialog', { exact: true, name: '添加页面' })
  await pageDialog.waitFor({ state: 'visible' })
  await pageDialog.locator('input').first().fill('Dialog page')
  await pageDialog.locator('.t-select').click()
  const popup = page.locator('.t-popup:visible').last()
  await popup.waitFor({ state: 'visible' })
  assert(
    await popup.evaluate(
      (element) => Number(getComputedStyle(element).zIndex) > 2500,
    ),
    'Select popup is hidden behind the dialog',
  )
  await pageDialog.locator('input').first().click()
  await pageDialog.getByRole('button', { exact: true, name: '添加' }).click()
  await pageDialog.waitFor({ state: 'detached' })
  assert.equal(
    await page.evaluate(
      () => window.__designer.store().document.data.pages.length,
    ),
    pageCount + 1,
  )
  assert.equal(
    await page.evaluate(
      () => window.__designer.store().document.data.pages.at(-1).name,
    ),
    'Dialog page',
  )
  assert(
    events.some((event) => event.startsWith('dialog:opened')),
    'Missing dialog:opened',
  )
  assert(
    events.some((event) => event.startsWith('dialog:closed')),
    'Missing dialog:closed',
  )
  assert.deepEqual(errors, [])
  console.log(
    'Dialog verification passed: 7 dialogs, desktop/mobile, nested Escape, focus, scroll lock, shortcut isolation and store events.',
  )
} finally {
  await browser.close()
}
