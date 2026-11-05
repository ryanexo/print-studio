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
    if (message.type() === 'error' || message.text().includes('[intlify]')) {
      errors.push(message.text())
    }
    if (message.type() === 'log') {
      events.push(message.text())
    }
  })
  await page.route('**/favicon.ico', (route) => route.fulfill({ status: 204 }))
  await page.goto(process.env.DESIGNER_URL ?? 'http://127.0.0.1:5190')
  await page.waitForFunction(() => Boolean(window.__designer))
  await page.evaluate(() => {
    window.__designer.events.on('*', console.log)
    const app = document.querySelector('#app').__vue_app__
    const runtime = Reflect.ownKeys(app._context.provides)
      .map((key) => app._context.provides[key])
      .find((value) => value?.global?.setLocaleMessage)
    window.__localeVerification = runtime
    const messages = JSON.parse(
      JSON.stringify(runtime.global.getLocaleMessage('zh-CN')),
    )
    Object.assign(messages.designer.types, {
      edit: 'Edit',
      file: 'File',
      view: 'View',
    })
    Object.assign(messages.designer.pageDialog, {
      createTitle: 'Add page',
      editTitle: 'Page setup',
      nameLabel: 'Name',
      presetLabel: 'Preset',
    })
    Object.assign(messages.components.baseDialog, {
      cancelButton: 'Cancel',
      closeLabel: 'Close',
      confirmButton: 'Confirm',
    })
    messages.designer.guideDialog.createTitle = 'New guide'
    messages.app.app.browserTitle = 'Print Studio - Print Designer'
    messages.designer.transformFields.widthLabel = 'Width'
    messages.elements.textElement.textSection = 'Text'
    runtime.global.setLocaleMessage('en', messages)
    const store = window.__designer.store()
    window.__documentBeforeLocaleChange = JSON.stringify(store.document.data)
    runtime.global.locale.value = 'en'
  })
  await page.getByRole('button', { exact: true, name: 'File' }).waitFor()
  assert.equal(await page.title(), 'Print Studio - Print Designer')
  assert.equal(
    await page.evaluate(() =>
      JSON.stringify(window.__designer.store().document.data),
    ),
    await page.evaluate(() => window.__documentBeforeLocaleChange),
  )

  await page.evaluate(() => window.__designer.store().ui.openDialog('page'))
  let dialog = page.getByRole('dialog', { exact: true, name: 'Add page' })
  await dialog.waitFor()
  assert((await dialog.textContent()).includes('Name'))
  await page.evaluate(() => {
    window.__localeVerification.global.locale.value = 'zh-CN'
  })
  dialog = page.getByRole('dialog', { exact: true, name: '添加页面' })
  await dialog.waitFor()
  assert((await dialog.textContent()).includes('名称'))
  await dialog.getByRole('button', { exact: true, name: '关闭' }).click()
  await dialog.waitFor({ state: 'detached' })

  await page.evaluate(() => window.__designer.store().ui.openDialog('guide'))
  dialog = page.getByRole('dialog', { exact: true, name: '新建参考线' })
  await dialog.waitFor()
  assert((await dialog.textContent()).includes('取消'))
  await page.evaluate(() => {
    window.__localeVerification.global.locale.value = 'en'
  })
  dialog = page.getByRole('dialog', { exact: true, name: 'New guide' })
  await dialog.waitFor()
  assert((await dialog.textContent()).includes('Cancel'))
  await dialog.getByRole('button', { exact: true, name: 'Close' }).click()
  await dialog.waitFor({ state: 'detached' })

  for (const viewport of [
    { height: 1000, width: 1440 },
    { height: 844, width: 390 },
  ]) {
    await page.setViewportSize(viewport)
    await page.evaluate(() => {
      const store = window.__designer.store()
      const node = store.element.add('text')
      store.selection.set([node.id])
      store.ui.openDialog('element')
    })
    dialog = page.getByRole('dialog')
    await dialog.waitFor()
    assert((await dialog.textContent()).includes('Width'))
    assert((await dialog.textContent()).includes('Text'))
    const bounds = await dialog.locator('.base-dialog').boundingBox()
    assert(
      bounds && bounds.x >= 0 && bounds.x + bounds.width <= viewport.width + 1,
    )
    await dialog.getByRole('button', { exact: true, name: 'Close' }).click()
    await dialog.waitFor({ state: 'detached' })
  }
  assert(events.some((event) => event.startsWith('dialog:opened')))
  assert(events.some((event) => event.startsWith('dialog:closed')))
  assert.deepEqual(errors, [])
  console.log(
    'Locale verification passed: live menus, titles, schemas, buttons, inspectors, unchanged documents and desktop/mobile event flows.',
  )
} finally {
  await browser.close()
}
