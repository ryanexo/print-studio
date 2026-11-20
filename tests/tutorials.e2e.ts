import { expect, test } from '@playwright/test'

test('locks highlighted controls and restores the previous step for replay', async ({
  page,
}) => {
  const errors: string[] = []
  const events: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.text().includes('[error:tutorial.playback]')) {
      errors.push(message.text())
    }
    if (message.type() === 'log') {
      events.push(message.text())
    }
  })
  await page.goto('/')
  await expect(page.locator('[data-designer-shell]')).toBeVisible()
  await expect(
    page.getByRole('progressbar', { exact: true, name: 'Print Studio' }),
  ).toBeHidden()
  const index = await page.evaluate(async () => {
    const ctx = (
      window as unknown as {
        __designer: import('../src/designer/context/editor-context').EditorContext
      }
    ).__designer
    ctx.events.on('*', console.log)
    ctx.store().tutorial.open()
    await ctx.commands.execute('tutorial.start', 'delivery')
    ctx.store().tutorial.setPlaying(false)
    return ctx
      .store()
      .tutorial.operations.findIndex((operation) =>
        operation.inputs?.some(
          (input) =>
            input.target.id === 'dialog.field' &&
            input.target.params?.key === 'marginBottom',
        ),
      )
  })
  const transport = page.locator('.tutorial-guide__transport')
  const popup = page.locator('.tutorial-guide__popup')
  const steps = transport.locator('.tutorial-guide__step-select')
  await expect(
    transport.getByRole('button', { exact: true, name: '上一步' }),
  ).toBeDisabled()
  await steps.click()
  await transport
    .locator('.t-select-option:visible')
    .filter({ hasText: new RegExp(`^${index + 1}\\. `) })
    .click()
  await expect(transport).toHaveAttribute('aria-busy', 'false')
  await expect(
    transport.locator('.tutorial-guide__step-options:visible'),
  ).toBeHidden()
  await expect(popup).toContainText('设置四边页边距')
  const input = page.locator(
    '.base-dialog-host[data-dialog-active="true"] [data-sform-field="marginBottom"] input:visible',
  )
  const initialValue = await input.inputValue()
  await input.click({ force: true })
  // 点击被阻止后不会转移焦点，显式模拟演示遗留的输入焦点。
  await input.evaluate((element) => (element as HTMLInputElement).focus())
  await page.keyboard.type('99')
  await page.keyboard.press('ArrowUp')
  await input.click({ button: 'right', force: true })
  // 即使焦点由演示留在输入框上，真实键盘输入也必须被阻止。
  await input.evaluate((element) => (element as HTMLInputElement).focus())
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.insertText('99')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(input).toHaveValue(initialValue)
  await expect(steps.locator('input')).toHaveValue(
    new RegExp(`^${index + 1}\\. `),
  )
  await expect(page.locator('[data-context-menu]:visible')).toHaveCount(0)
  await popup
    .getByRole('button', { exact: true, name: '知道了，下一步' })
    .click()
  await expect(steps.locator('input')).toHaveValue(
    new RegExp(`^${index + 2}\\. `),
  )
  await popup.getByRole('button', { exact: true, name: '上一步' }).click()
  await expect(transport).toHaveAttribute('aria-busy', 'false')
  await expect(steps.locator('input')).toHaveValue(
    new RegExp(`^${index + 1}\\. `),
  )
  await expect(input).toHaveCount(1)
  await expect(input).toHaveValue(initialValue)
  await expect(transport.locator('button[aria-pressed]')).toHaveAttribute(
    'aria-pressed',
    'false',
  )
  // 在演示执行中返回，也必须先结束旧任务再恢复上一步。
  await popup
    .getByRole('button', { exact: true, name: '知道了，下一步' })
    .click()
  await transport.getByRole('button', { exact: true, name: '上一步' }).click()
  await expect(transport).toHaveAttribute('aria-busy', 'false')
  await expect(steps.locator('input')).toHaveValue(new RegExp(`^${index}\\. `))
  await page.waitForTimeout(800)
  await expect(steps.locator('input')).toHaveValue(new RegExp(`^${index}\\. `))
  await transport.getByRole('button', { exact: true, name: '退出教程' }).click()
  await page.getByRole('button', { exact: true, name: '恢复原状' }).click()
  expect(errors).toEqual([])
  expect(events.some((event) => event.startsWith('action:tutorial.seek'))).toBe(
    true,
  )
})

test('restores every operation directly before continuing through the real interface', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.locator('[data-designer-shell]')).toBeVisible()
  await expect(
    page.getByRole('progressbar', { exact: true, name: 'Print Studio' }),
  ).toBeHidden()
  const result = await page.evaluate(async () => {
    const ctx = (
      window as unknown as {
        __designer: import('../src/designer/context/editor-context').EditorContext
      }
    ).__designer
    const playbackPath = '/src/designer/tutorials/playback.ts'
    const vuePath = '/node_modules/.vite/deps/vue.js'
    const vue = (await import(vuePath)) as typeof import('vue')
    const { nextTick } = vue
    const playback = (await import(
      playbackPath
    )) as typeof import('../src/designer/tutorials/playback')
    const { performTutorialOperation, resolveTutorialTarget } = playback
    const root = document.querySelector<HTMLElement>('[data-designer-shell]')
    if (!root) {
      throw new Error('Missing designer')
    }
    const store = ctx.store()
    const tutorial = store.tutorial
    ctx.events.on('*', console.log)
    tutorial.open()
    await ctx.commands.execute('tutorial.start', 'delivery')
    tutorial.setPlaying(false)
    const count = tutorial.operations.length
    const signal = new AbortController().signal
    for (let index = 0; index < count; index += 1) {
      const operation = tutorial.operations[index]
      tutorial.seek(index, true)
      await nextTick()
      tutorial.setExecuting(true)
      try {
        if (!operation.restore) {
          throw new Error('Missing direct restoration')
        }
        operation.restore(ctx)
        await nextTick()
        await new Promise(requestAnimationFrame)
        let target = resolveTutorialTarget(ctx, root, operation.target)
        for (let attempt = 0; !target && attempt < 30; attempt += 1) {
          await new Promise((resolve) => setTimeout(resolve, 20))
          target = resolveTutorialTarget(ctx, root, operation.target)
        }
        if (!target) {
          throw new Error(
            `Target unavailable: ${operation.target.selector} ${operation.target.text ?? ''}`,
          )
        }
        await performTutorialOperation(ctx, root, operation, signal, {
          replay: true,
        })
      } catch (error) {
        throw new Error(
          `Direct restore step ${index + 1}: ${operation.body}: ${String(error)}`,
          { cause: error },
        )
      } finally {
        tutorial.setExecuting(false)
      }
    }
    return {
      count,
      followBlocks: store.document.data.followBlocks?.length,
      pages: store.page.list.length,
    }
  })
  expect(result.count).toBeGreaterThan(80)
  expect(result.pages).toBe(2)
  expect(result.followBlocks).toBe(1)
})

test('stops an active demonstration before seeking and shows loading while rebuilding', async ({
  page,
}) => {
  const errors: string[] = []
  const events: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.text().includes('[error:tutorial.playback]')) {
      errors.push(message.text())
    }
    if (message.type() === 'log') {
      events.push(message.text())
    }
  })
  await page.goto('/')
  await expect(page.locator('[data-designer-shell]')).toBeVisible()
  await expect(
    page.getByRole('progressbar', { exact: true, name: 'Print Studio' }),
  ).toBeHidden()
  await page.evaluate(async () => {
    const ctx = (
      window as unknown as {
        __designer: import('../src/designer/context/editor-context').EditorContext
      }
    ).__designer
    ctx.events.on('*', console.log)
    ctx.store().tutorial.open()
    ctx.store().tutorial.setInterval(200)
    await ctx.commands.execute('tutorial.start', 'delivery')
  })
  await page.waitForFunction(() => {
    const tutorial = (
      window as unknown as {
        __designer: import('../src/designer/context/editor-context').EditorContext
      }
    ).__designer.store().tutorial
    return tutorial.executing && tutorial.current === 1
  })
  const transport = page.locator('.tutorial-guide__transport')
  const steps = transport.locator('.tutorial-guide__step-select')
  await steps.click()
  await transport
    .locator('.t-select-option:visible')
    .filter({ hasText: /^5\. / })
    .click()
  await expect(transport.locator('button[aria-pressed]')).toHaveAttribute(
    'aria-pressed',
    'false',
  )
  await expect(steps.locator('input')).toBeEnabled()
  await expect(transport).toHaveAttribute('aria-busy', 'false')
  await expect(steps.locator('input')).toHaveValue(/^5\. /)
  await expect(
    page
      .locator('.tutorial-guide__popup')
      .getByText('设置纸张尺寸', { exact: true }),
  ).toBeVisible()
  await page.waitForTimeout(800)
  await expect(steps.locator('input')).toHaveValue(/^5\. /)
  await transport.getByRole('button', { exact: true, name: '自动演示' }).click()
  await expect(steps.locator('input')).toHaveValue(/^6\. /)
  await transport.getByRole('button', { exact: true, name: '暂停演示' }).click()
  await expect(transport).toHaveAttribute('aria-busy', 'false')
  expect(errors).toEqual([])
  expect(events.some((event) => event.startsWith('action:tutorial.seek'))).toBe(
    true,
  )
})

test('defaults to automatic playback and jumps forward and backward with the required context', async ({
  page,
}) => {
  const errors: string[] = []
  const events: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'log') {
      events.push(message.text())
    }
    if (message.text().includes('[error:tutorial.playback]')) {
      errors.push(message.text())
    }
  })
  await page.goto('/')
  await expect(page.locator('[data-designer-shell]')).toBeVisible()
  await expect(
    page.getByRole('progressbar', { exact: true, name: 'Print Studio' }),
  ).toBeHidden()

  const original = await page.evaluate(async () => {
    const ctx = (
      window as unknown as {
        __designer: import('../src/designer/context/editor-context').EditorContext
      }
    ).__designer
    ctx.events.on('*', console.log)
    const document = ctx.store().document.getDocument()
    ctx.store().tutorial.open()
    await ctx.commands.execute('tutorial.start', 'delivery')
    return document
  })
  const automatic = page.locator('.tutorial-guide__popup button[aria-pressed]')
  await expect(automatic).toHaveAttribute('aria-pressed', 'true')
  await automatic.click()
  await expect(automatic).toHaveAttribute('aria-pressed', 'false')

  const transport = page.locator('.tutorial-guide__transport')
  const steps = transport.locator('.tutorial-guide__step-select')
  const speed = transport.locator('.tutorial-guide__speed-select')
  await expect(transport.locator('select')).toHaveCount(0)
  await speed.click()
  await transport
    .locator('.t-select-option:visible')
    .getByText('慢速', { exact: true })
    .click()
  await expect(speed.locator('input')).toHaveValue('慢速')
  await expect
    .poll(() =>
      page.evaluate(() => {
        const ctx = (
          window as unknown as {
            __designer: import('../src/designer/context/editor-context').EditorContext
          }
        ).__designer
        return ctx.store().tutorial.interval
      }),
    )
    .toBe(2400)
  const positions = await page.evaluate(() => {
    const ctx = (
      window as unknown as {
        __designer: import('../src/designer/context/editor-context').EditorContext
      }
    ).__designer
    const operations = ctx.store().tutorial.operations
    return {
      canvas: operations.findIndex((operation) => operation.drawing),
      input: operations.findIndex(
        (operation) =>
          operation.target.id === 'dialog.field' &&
          operation.target.params?.key === 'width',
      ),
      late: operations.findIndex(
        (operation) => operation.action === 'input' && operation.value === '5',
      ),
    }
  })
  for (const index of [positions.late, positions.canvas, positions.input, 0]) {
    expect(index).toBeGreaterThanOrEqual(0)
    await steps.click()
    const options = transport.locator('.tutorial-guide__step-options:visible')
    await expect(options).toBeVisible()
    const optionsBounds = await options.boundingBox()
    expect(optionsBounds?.width).toBeLessThanOrEqual(360)
    await transport
      .locator('.t-select-option:visible')
      .filter({ hasText: new RegExp(`^${index + 1}\\. `) })
      .click()
    await expect(steps.locator('input')).toBeEnabled({ timeout: 5000 })
    await expect(steps.locator('input')).toHaveValue(
      new RegExp(`^${index + 1}\\. `),
    )
    await expect(page.locator('.tutorial-guide__popup')).toBeVisible()
    await expect(automatic).toHaveAttribute('aria-pressed', 'false')
    await expect
      .poll(async () => {
        return page.evaluate(async () => {
          const ctx = (
            window as unknown as {
              __designer: import('../src/designer/context/editor-context').EditorContext
            }
          ).__designer
          const path = '/src/designer/tutorials/playback.ts'
          const { resolveTutorialTarget } = (await import(
            path
          )) as typeof import('../src/designer/tutorials/playback')
          const root = document.querySelector<HTMLElement>(
            '[data-designer-shell]',
          )
          const operation = ctx.store().tutorial.operation
          if (!root || !operation) {
            return false
          }
          const target = resolveTutorialTarget(ctx, root, operation.target)
          const focus = document.querySelector('.tutorial-guide__focus')
          const popup = document.querySelector('.tutorial-guide__popup')
          const transport = document.querySelector('.tutorial-guide__transport')
          if (!target || !focus || !popup || !transport) {
            return false
          }
          const targetBounds = target.getBoundingClientRect()
          const focusBounds = focus.getBoundingClientRect()
          const popupBounds = popup.getBoundingClientRect()
          const transportBounds = transport.getBoundingClientRect()
          return (
            Math.abs(targetBounds.left - focusBounds.left) < 2 &&
            Math.abs(targetBounds.top - focusBounds.top) < 2 &&
            popupBounds.top >= 12 &&
            (operation.drawing ||
              (popupBounds.top >= targetBounds.bottom &&
                popupBounds.top - targetBounds.bottom < 24)) &&
            popupBounds.bottom <= transportBounds.top - 8
          )
        })
      })
      .toBe(true)
  }
  await page.screenshot({
    animations: 'disabled',
    path: 'test-results/tutorial-navigation-desktop.png',
  })
  await page.setViewportSize({ height: 844, width: 390 })
  const popup = page.locator('.tutorial-guide__content')
  await expect(transport).toBeVisible()
  await expect(popup).toBeVisible()
  for (const surface of [transport, popup]) {
    const bounds = await surface.boundingBox()
    if (!bounds) {
      throw new Error('Missing tutorial surface')
    }
    expect(bounds.x).toBeGreaterThanOrEqual(0)
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(390)
  }
  const mobilePopup = await popup.boundingBox()
  const mobileTransport = await transport.boundingBox()
  if (!mobilePopup || !mobileTransport) {
    throw new Error('Missing mobile tutorial surface')
  }
  expect(mobilePopup.y + mobilePopup.height).toBeLessThanOrEqual(
    mobileTransport.y - 8,
  )
  await steps.click()
  const mobileOptions = transport.locator(
    '.tutorial-guide__step-options:visible',
  )
  await expect(mobileOptions).toBeVisible()
  const mobileOptionsBounds = await mobileOptions.boundingBox()
  if (!mobileOptionsBounds) {
    throw new Error('Missing mobile step options')
  }
  expect(mobileOptionsBounds.width).toBeLessThanOrEqual(342)
  expect(mobileOptionsBounds.x).toBeGreaterThanOrEqual(0)
  expect(mobileOptionsBounds.x + mobileOptionsBounds.width).toBeLessThanOrEqual(
    390,
  )
  await page.screenshot({
    animations: 'disabled',
    path: 'test-results/tutorial-step-options-mobile.png',
  })
  await mobileOptions.locator('.t-select-option').first().click()
  await expect(mobileOptions).toBeHidden()
  await page.screenshot({
    animations: 'disabled',
    path: 'test-results/tutorial-navigation-mobile.png',
  })
  await page.setViewportSize({ height: 1000, width: 1440 })
  await page
    .locator('.tutorial-guide__popup')
    .getByRole('button', { exact: true, name: '知道了，下一步' })
    .click()
  await expect(steps.locator('input')).toHaveValue(/^2\. /)
  await page
    .locator('.tutorial-guide__transport')
    .getByRole('button', { name: '退出教程' })
    .click()
  await page.getByRole('button', { name: '恢复原状' }).click()
  const restored = await page.evaluate(() => {
    const ctx = (
      window as unknown as {
        __designer: import('../src/designer/context/editor-context').EditorContext
      }
    ).__designer
    return ctx.store().document.getDocument()
  })
  expect(restored).toEqual(original)
  expect(errors).toEqual([])
  expect(events.some((event) => event.startsWith('action:tutorial.seek'))).toBe(
    true,
  )
})

test('plays every delivery operation with the Pages panel initially collapsed', async ({
  page,
}) => {
  const errors: string[] = []
  const events: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'log') {
      events.push(message.text())
    }
  })
  await page.goto('/')
  await expect(page.locator('[data-designer-shell]')).toBeVisible()
  await expect(
    page.getByRole('progressbar', { exact: true, name: 'Print Studio' }),
  ).toBeHidden()

  const result = await page.evaluate(async () => {
    const target = window as unknown as {
      __designer: import('../src/designer/context/editor-context').EditorContext
    }
    const ctx = target.__designer
    const playbackPath = '/src/designer/tutorials/playback.ts'
    const playback = (await import(
      playbackPath
    )) as typeof import('../src/designer/tutorials/playback')
    const { performTutorialOperation, resolveTutorialTarget } = playback
    const textInputPath = '/src/designer/services/text-input.ts'
    const textInput = (await import(
      textInputPath
    )) as typeof import('../src/designer/services/text-input')
    const { getTextInput } = textInput
    const store = ctx.store()
    const tutorial = store.tutorial
    const root = document.querySelector<HTMLElement>('[data-designer-shell]')
    if (!root) {
      throw new Error('Missing designer root')
    }
    ctx.events.on('*', console.log)
    const pagesColumn = store.panel.layout.columns.find((column) => {
      return column.groups.some((group) => group.panelIds.includes('pages'))
    })
    if (!pagesColumn) {
      throw new Error('Missing Pages panel')
    }
    if (!pagesColumn.collapsed) {
      store.panel.toggleColumn(pagesColumn.id)
    }
    store.panel.setPagesView('pages')
    const id = 'delivery'
    tutorial.open()
    await ctx.commands.execute('tutorial.start', id)
    tutorial.setPlaying(false)
    if (tutorial.phase !== 'running') {
      throw new Error(`Tutorial did not start: ${id}`)
    }
    const signal = new AbortController().signal
    let inputCount = 0
    const snapshots: string[] = []
    let resetTemplateView = true
    function canonicalDocument(): string {
      const doc = store.document.data
      const ids = new Map<string, string>()
      doc.pages.forEach((page, index) => ids.set(page.id, `page-${index}`))
      doc.templates?.forEach((template, index) => {
        ids.set(template.id, `template-${index}`)
        ids.set(template.page.id, `template-${index}`)
        if (template.evenPage) {
          ids.set(template.evenPage.id, `template-${index}-even`)
        }
      })
      doc.followBlocks?.forEach((block, index) =>
        ids.set(block.id, `follow-${index}`),
      )
      function normalize(value: unknown): unknown {
        if (typeof value === 'string') {
          return ids.get(value) ?? value
        }
        if (Array.isArray(value)) {
          return value.map(normalize)
        }
        if (value && typeof value === 'object') {
          return Object.fromEntries(
            Object.entries(value)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([key, entry]) => [key, normalize(entry)]),
          )
        }
        return value
      }
      return JSON.stringify(
        normalize({
          ...doc,
          dataSources: doc.dataSources ?? [],
          followBlocks: doc.followBlocks ?? [],
          repeatGroups: doc.repeatGroups ?? [],
        }),
      )
    }
    while (tutorial.phase === 'running') {
      const operation = tutorial.operation
      if (!operation) {
        throw new Error('Missing tutorial operation')
      }
      tutorial.setExecuting(true)
      try {
        snapshots.push(canonicalDocument())
        if (operation.target.id === 'template.row' && resetTemplateView) {
          store.panel.setPagesView('pages')
          store.panel.closePopout()
          resetTemplateView = false
        }
        await performTutorialOperation(ctx, root, operation, signal, {
          replay: true,
        })
        if (
          operation.target.id === 'pages.templates-tab' &&
          (store.panel.pagesView !== 'templates' || !store.panel.openGroupId)
        ) {
          throw new Error('Tutorial did not open the Pages panel Templates tab')
        }
        if (operation.action === 'input') {
          const inputs = operation.inputs ?? [operation]
          const finalInputs = new Map<string, (typeof inputs)[number]>()
          for (const input of inputs) {
            if (input.value === undefined) {
              continue
            }

            finalInputs.set(JSON.stringify(input.target), input)
            inputCount += 1
          }

          for (const input of finalInputs.values()) {
            const element = resolveTutorialTarget(ctx, root, input.target)
            if (!element || getTextInput(element)?.read() !== input.value) {
              throw new Error('Input value does not match the tutorial')
            }
            if (
              input.value?.includes('{{') &&
              element.matches('[contenteditable="true"]') &&
              !element.querySelector('[data-expression]')
            ) {
              throw new Error('Variable expression was not rendered as a chip')
            }
          }
        }
      } catch (error) {
        throw new Error(
          `${id} step ${tutorial.current + 1} (${operation.action}, ${operation.target.id}, ${JSON.stringify(operation.target.params)}): ${String(error)}`,
          { cause: error },
        )
      } finally {
        tutorial.setExecuting(false)
      }
      tutorial.next()
      await new Promise((resolve) => setTimeout(resolve, 350))
    }
    const result = {
      document: store.document.getDocument(),
      inputCount,
      phase: tutorial.phase,
    }
    tutorial.finish(false)
    tutorial.open()
    await ctx.commands.execute('tutorial.start', id)
    tutorial.setPlaying(false)
    for (let index = snapshots.length - 1; index >= 0; index -= 1) {
      tutorial.setExecuting(false)
      tutorial.seek(index, true)
      tutorial.setExecuting(true)
      await new Promise(requestAnimationFrame)
      try {
        tutorial.operations[index].restore?.(ctx)
      } catch (error) {
        throw new Error(
          `Restore failed at step ${index + 1}: ${String(error)}`,
          { cause: error },
        )
      }
      const actual = canonicalDocument()
      if (actual !== snapshots[index]) {
        throw new Error(
          `${id} restored model differs at step ${index + 1}\nExpected: ${snapshots[index]}\nActual: ${actual}`,
        )
      }
      tutorial.setExecuting(false)
    }
    tutorial.finish(false)
    return result
  })

  expect(result.phase).toBe('finish')
  expect(result.inputCount).toBeGreaterThan(20)
  expect(result.document.pages).toHaveLength(2)
  expect(result.document.followBlocks).toHaveLength(1)
  expect(result.document.dataSources).toMatchObject([
    {
      key: 'bill',
      schema: expect.arrayContaining([
        {
          children: expect.arrayContaining([
            { name: 'name', type: 'string' },
            { name: 'quantity', type: 'number' },
            { name: 'amount', type: 'number' },
          ]),
          name: 'items',
          type: 'array',
        },
      ]),
      type: 'object',
    },
  ])
  expect(errors).toEqual([])
  expect(
    events.some((event) => event.startsWith('action:element.updateProps')),
  ).toBe(true)
  expect(
    events.some((event) => event.startsWith('action:history.commit')),
  ).toBe(true)
})
