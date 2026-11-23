import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/standalone.html')
  await page.waitForFunction(() => Boolean(window.__designer))
  await expect(
    page.getByRole('progressbar', { exact: true, name: 'Print Studio' }),
  ).toBeHidden()
})

test('protects internal layout dependencies through commands and observes store events', async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { createElement, createTemplate } =
      await import('/@sdk/core/index.ts')
    const ctx = window.__designer
    const stopLogging = ctx.events.on('*', console.log)
    const events: string[] = []
    const stop = ctx.events.on('*', (name) => events.push(name))
    const store = ctx.store()
    store.document.create()
    const source = store.element.add('table')
    if (!source) {
      throw new Error('Missing source table')
    }
    const target = createElement('table', {}, ctx.elements)
    const template = createTemplate('内部清单')
    template.page.elements = [target]
    template.owner = { elementId: source.id, purpose: 'overflow' }
    template.requiredElements = [{ elementId: target.id, type: target.type }]
    await ctx.commands.execute('template.import', template)
    store.element.updateProps(source.id, {
      overflow: {
        elementId: target.id,
        enabled: true,
        templateId: template.id,
        threshold: 2,
      },
    })
    await ctx.commands.execute('template.enterEdit', template.id)
    store.selection.set([target.id])
    try {
      await ctx.commands.execute('edit.delete')
    } catch (error) {
      if (!(error instanceof Error) || !error.message.includes('必要元素')) {
        throw error
      }
    }
    const protectedTarget = store.element.get(target.id)
    const visibleTemplates = store.template.list.map((item) => item.id)
    stop()
    stopLogging()
    return {
      events,
      protectedTarget: Boolean(protectedTarget?.visible),
      templateId: template.id,
      visibleTemplates,
    }
  })
  expect(result.protectedTarget).toBe(true)
  expect(result.visibleTemplates).not.toContain(result.templateId)
  await expect(
    page.getByRole('alert').filter({ hasText: '必要元素' }),
  ).toBeVisible()
  expect(result.events).toContain('command:error')
  expect(result.events).toContain('action:element.updateProps')
})

test('switches row modes and creates a bound layout without table selectors', async ({
  page,
}) => {
  await page.evaluate(async () => {
    const ctx = window.__designer
    const store = ctx.store()
    store.document.create()
    const node = store.element.add('table')
    if (!node) {
      throw new Error('Missing source table')
    }
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    store.selection.set([node.id])
    await ctx.commands.execute('element.openSettings')
  })
  const dialog = page.locator(
    '[data-dialog-host][data-dialog-active="true"] [data-dialog-panel]',
  )
  await expect(dialog).toBeVisible({ timeout: 5000 })
  await dialog
    .locator('[data-component="settings-workspace__navigation"]')
    .getByRole('button', { exact: true, name: '打印与分页' })
    .click({ timeout: 5000 })
  await dialog
    .locator('[data-component="settings-workspace__secondary"]')
    .getByRole('button', { exact: true, name: '打印与分页' })
    .click()
  const rowInput = dialog
    .locator('[data-inspector-key="pagination.rowsPerPage"] input')
    .first()
  await expect(rowInput).toBeDisabled()
  await expect(rowInput).not.toHaveValue('0')
  const mode = dialog.locator(
    '[data-inspector-key="pagination.fixedRows"] [role="switch"]',
  )
  await mode.click()
  await expect(rowInput).toBeEnabled()
  await rowInput.fill('5')
  await rowInput.blur()
  await mode.click()
  await expect(rowInput).toBeDisabled()
  await mode.click()
  await expect(rowInput).toHaveValue('5')
  const events = await page.evaluate(() => {
    const store = window.__designer.store()
    const node = store.selection.primary
    if (!node) {
      throw new Error('Missing selected table')
    }
    const events: string[] = []
    const stopLogging = window.__designer.events.on('*', console.log)
    const stop = window.__designer.events.on('*', (name) => events.push(name))
    store.element.updateProps(node.id, {
      overflow: { ...(node.props.overflow as object), enabled: true },
    })
    stop()
    stopLogging()
    return events
  })
  await dialog
    .getByRole('button', { exact: true, name: '明细超限附页' })
    .click()
  const layout = dialog.locator('[data-component="continuation-layout"]')
  await expect(layout.locator('.t-select')).toHaveCount(0)
  await expect(layout.getByRole('button', { name: /编辑/ })).toBeEnabled()
  expect(events).toContain('action:element.updateProps')
  const internal = await page.evaluate(() => {
    const store = window.__designer.store()
    return store.document.data.templates?.filter((item) => item.owner).length
  })
  expect(internal).toBe(1)
})
