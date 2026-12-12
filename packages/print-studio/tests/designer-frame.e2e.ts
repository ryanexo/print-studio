import { expect, test } from '@playwright/test'

test('keeps the designer and paper outlines unchanged when Shift is pressed', async ({
  page,
}) => {
  await page.goto('/tests/designer-frame.html')
  await page.waitForFunction(() => Boolean(window.__designer))
  await page.evaluate(() => window.__designer.store().page.add(210, 297))
  const frame = page.locator('iframe[title="Print Studio"]')
  const designer = frame.contentFrame()
  const root = designer.locator('[data-print-studio][tabindex="-1"]')
  const paper = designer.locator('[data-page-surface]').last()
  await paper.click()
  await expect(frame).toBeFocused()
  await expect(root).toBeFocused()
  const paperOutline = await paper.evaluate(
    (element) => getComputedStyle(element).outline,
  )
  await page.keyboard.down('Shift')
  try {
    await expect(frame).toHaveCSS('outline-style', 'none')
    await expect(root).toHaveCSS('outline-style', 'none')
    await expect(paper).toHaveCSS('outline', paperOutline)
  } finally {
    await page.keyboard.up('Shift')
  }
})

test('centers spaced text in the element bounds in both preview modes', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  await expect(page.locator('[data-designer-shell]')).toBeVisible()
  await page.waitForFunction(() => Boolean(window.__designer))
  const result = await page.evaluate(async () => {
    const store = window.__designer.store()
    store.document.create()
    const node = store.element.add('text', {
      height: 50,
      props: {
        fontFamily: 'Microsoft YaHei',
        fontSize: 36,
        fontWeight: '700',
        padding: 2,
        text: '收款收据\n收据',
        textAlign: 'center',
      },
      width: 120,
    })
    if (!node) {
      throw new Error('Missing text element')
    }
    const deviations: number[] = []
    for (const previewWithData of [false, true]) {
      store.view.updateSettings({ previewWithData })
      for (const letterSpacing of [15, -5, 0]) {
        store.element.updateProps(node.id, { letterSpacing })
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => resolve()),
        )
        const element = document.querySelector(`[data-element-id="${node.id}"]`)
        if (!element) {
          throw new Error('Missing text element')
        }
        const walker = document.createTreeWalker(
          element,
          NodeFilter.SHOW_TEXT,
          {
            acceptNode: (node) =>
              node.textContent === '收款收据\n收据'
                ? NodeFilter.FILTER_ACCEPT
                : NodeFilter.FILTER_SKIP,
          },
        )
        const text = walker.nextNode()
        if (!text || !text.parentElement) {
          throw new Error('Missing text preview')
        }
        const box = element.getBoundingClientRect()
        const style = getComputedStyle(text.parentElement)
        const spacing = parseFloat(style.letterSpacing) || 0
        const range = document.createRange()
        for (const [start, end] of [
          [0, 4],
          [5, 7],
        ]) {
          range.setStart(text, start)
          range.setEnd(text, end)
          const line = range.getBoundingClientRect()
          deviations.push(
            line.left + (line.width - spacing) / 2 - (box.left + box.width / 2),
          )
        }
      }
    }
    return deviations
  })

  expect(result).toHaveLength(12)
  for (const deviation of result) {
    expect(Math.abs(deviation)).toBeLessThan(1)
  }
})

test('keeps browser print command events observable in the standalone designer', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  await expect(page.locator('[data-designer-shell]')).toBeVisible({
    timeout: 45000,
  })
  await page.waitForFunction(() => Boolean(window.__designer))
  const events: string[] = []
  page.on('console', (message) => {
    if (message.text().includes('output.print')) {
      events.push(message.text().split(' ')[0] ?? '')
    }
  })
  const result = await page.evaluate(async () => {
    const { commands, events, output } = window.__designer
    if (!output) {
      throw new Error('Missing browser output')
    }
    const stop = events.on('*', console.log)
    const print = output.print
    output.print = async () => []
    try {
      return await commands.invoke('output.print', {})
    } finally {
      output.print = print
      stop()
    }
  })
  expect(result).toEqual({ warnings: [] })
  expect(events).toEqual(['command:before', 'command:after'])
})

for (const mode of ['iframe', 'standalone'] as const) {
  test(`keeps startup progress styles stable in ${mode} mode`, async ({
    page,
  }) => {
    await page.goto('/tests/standalone-print-preview.html')
    const styles = await page.evaluate(async (mode) => {
      const { createDesigner } = await import('/@sdk/index.ts')
      const container = document.querySelector<HTMLElement>('#preview')
      if (!container) {
        throw new Error('Missing designer container')
      }
      document.documentElement.style.setProperty('--td-brand-color', '#0052d9')
      document.documentElement.style.setProperty(
        '--td-bg-color-component',
        '#e8e8e8',
      )

      function readProgressStyle() {
        const track = container?.querySelector<HTMLElement>(
          '[data-component="startup-loading__progress"]',
        )
        const bar = container?.querySelector<HTMLElement>(
          '[data-component="startup-loading__progress-bar"]',
        )
        const percentage = container?.querySelector<HTMLElement>(
          '[data-component="startup-loading__percentage"]',
        )
        if (!track || !bar || !percentage) {
          throw new Error('Missing startup progress')
        }
        const trackStyle = getComputedStyle(track)
        const barStyle = getComputedStyle(bar)
        return {
          barColor: barStyle.backgroundColor,
          barRadius: barStyle.borderRadius,
          percentageColor: getComputedStyle(percentage).color,
          trackColor: trackStyle.backgroundColor,
          trackRadius: trackStyle.borderRadius,
        }
      }

      const studio = createDesigner({ storage: false })
      let initialized: ReturnType<typeof readProgressStyle> | undefined
      try {
        const ready = studio.mount({
          el: container,
          mode,
          startup: {
            onStageChange(stage) {
              if (stage === 'designer') {
                initialized = readProgressStyle()
              }
            },
          },
        })
        const initial = readProgressStyle()
        await ready
        return { initial, initialized }
      } finally {
        studio.dispose()
      }
    }, mode)

    const expected = {
      barColor: 'rgb(57, 120, 255)',
      barRadius: '999px',
      percentageColor: 'rgb(192, 197, 208)',
      trackColor: 'rgb(34, 37, 43)',
      trackRadius: '4px',
    }
    expect(styles.initial).toEqual(expected)
    expect(styles.initialized).toEqual(expected)
  })
}

for (const mode of ['iframe', 'standalone'] as const) {
  for (const entry of ['source', 'release'] as const) {
    test(`applies dialog themes in ${mode} mode from ${entry}`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: 'dark' })
      await page.addInitScript(
        ({ entry, mode }) => {
          if (window.top !== window) {
            return
          }
          window.addEventListener('DOMContentLoaded', async () => {
            const path =
              entry === 'source' ? '/@sdk/index.ts' : '/@sdk-release/index.js'
            const { attachDesigner } = await import(path)
            const container = document.querySelector<HTMLElement>('#preview')
            if (!container) {
              throw new Error('Missing designer container')
            }
            const designer = attachDesigner(container, {
              mode,
              startup: { showLoading: false },
              storage: false,
            })
            await designer.ready
          })
        },
        { entry, mode },
      )
      await page.goto('/tests/standalone-print-preview.html')

      const view =
        mode === 'iframe'
          ? page.frameLocator('iframe[title="Print Studio"]')
          : page
      const shell = view.locator('[data-designer-shell]')
      await expect(shell).toBeVisible()
      await expect(shell).toHaveCSS('display', 'flex')

      for (const [theme, background, radius] of [
        ['dark', 'rgb(34, 37, 43)', '6px'],
        ['light', 'rgb(255, 255, 255)', '6px'],
      ]) {
        if (theme === 'light') {
          await view.getByRole('button', { name: /^主题:/ }).click()
          await view.getByRole('menuitemradio', { name: '浅色' }).click()
        }

        await view.getByRole('button', { exact: true, name: '模板库' }).click()
        const dialog = view.getByRole('dialog', { exact: true, name: '模板库' })
        const panel = dialog.locator('[data-dialog-panel]')
        await expect(panel).toBeVisible()
        await expect(panel).toHaveCSS('background-color', background)
        await expect(panel).toHaveCSS('border-radius', radius)
        await dialog.getByRole('button', { exact: true, name: '关闭' }).click()
        await expect(dialog).toBeHidden()
      }
    })
  }
}

test('keeps custom BEM prefixes and TDesign styles in concurrent views and preview', async ({
  page,
}) => {
  await page.goto('/tests/standalone-print-preview.html')
  const result = await page.evaluate(async () => {
    const { createDesigner } = await import('/@sdk-release/index.js')
    const configurations = [
      { prefix: 'ps', viewPrefix: undefined },
      { prefix: 'ps2', viewPrefix: undefined },
      { prefix: 'ps2', viewPrefix: 'ps3' },
    ]
    const studios = configurations.map(({ prefix }) =>
      createDesigner({ classPrefix: prefix, storage: false }),
    )
    const containers = configurations.map(() => {
      const container = document.createElement('div')
      container.style.cssText = 'width:1024px;height:640px'
      document.body.append(container)
      return container
    })
    try {
      await Promise.all(
        studios.map((studio, index) => {
          const container = containers[index]
          if (!container) {
            throw new Error('Missing designer container')
          }
          return studio.mount({
            classPrefix: configurations[index]?.viewPrefix,
            el: container,
            startup: { showLoading: false },
          })
        }),
      )
      const views = configurations.map(({ prefix, viewPrefix }, index) => {
        const expected = viewPrefix ?? prefix
        const frame = containers[index]?.querySelector('iframe')
        const root = frame?.contentDocument?.querySelector(
          '[data-print-studio]',
        )
        const button = root?.querySelector<HTMLElement>('.t-button')
        const view = frame?.contentWindow
        if (!frame || !root || !button || !view) {
          throw new Error(`Missing ${expected} designer elements`)
        }
        const style = view.getComputedStyle(button)
        return {
          buttonClass: button.className,
          frameClass: frame.className,
          rootClass: root.className,
          style: [style.borderRadius, style.fontSize, style.lineHeight],
        }
      })
      const previewStudio = studios[2]
      if (!previewStudio) {
        throw new Error('Missing preview studio')
      }
      const preview = await previewStudio.preview({}, { mode: 'designer' })
      const previewHost = document.querySelector('[data-print-studio-preview]')
      const previewFrame = previewHost?.querySelector('iframe')
      const previewRoot =
        previewFrame?.contentDocument?.querySelector('.ps3-print-preview')
      const previewButton = previewRoot?.querySelector('.t-button')
      const previewClasses = {
        button: Boolean(previewButton),
        frame: previewFrame?.className,
        host: previewHost?.className,
        root: Boolean(previewRoot),
      }
      preview.close()
      return { preview: previewClasses, views }
    } finally {
      studios.forEach((studio) => studio.dispose())
      containers.forEach((container) => container.remove())
    }
  })

  for (const [index, prefix] of ['ps', 'ps2', 'ps3'].entries()) {
    expect(result.views[index]?.frameClass).toBe(`${prefix}-print-studio-frame`)
    expect(result.views[index]?.rootClass).toContain(`${prefix}-print-studio`)
    expect(result.views[index]?.buttonClass).toContain('t-button')
    expect(result.views[index]?.style).toEqual(result.views[0]?.style)
  }
  expect(result.preview).toEqual({
    button: true,
    frame: 'ps3-print-studio-frame',
    host: 'ps3-print-studio-preview',
    root: true,
  })
})

test('styles custom prefixes in standalone development views', async ({
  page,
}) => {
  await page.goto('/tests/standalone-print-preview.html')
  await page.evaluate(async () => {
    const { attachDesigner } = await import('/@sdk/index.ts')
    const container = document.querySelector<HTMLElement>('#preview')
    if (!container) {
      throw new Error('Missing designer container')
    }
    const designer = attachDesigner(container, {
      classPrefix: 'ps2',
      mode: 'standalone',
      startup: { showLoading: false },
      storage: false,
    })
    await designer.ready
    window.__designer.commands.invoke('file.templateLibrary')
  })

  const dialog = page.getByRole('dialog', { name: '模板库' })
  const panel = dialog.locator('[data-dialog-panel]')
  const header = panel.locator('.t-dialog__header')
  const refresh = dialog.getByRole('button', { name: '重新加载模板列表' })
  await expect(panel).toHaveClass(/\bps2-base-dialog\b/)
  await expect(panel).toHaveCSS('display', 'flex')
  await expect(header).toHaveCSS('min-height', '40px')
  await expect(refresh.locator('.t-icon')).toHaveCSS('font-size', '12px')
  await dialog.getByRole('button', { name: '关闭' }).click()
  await expect(dialog).toBeHidden()
})

const mobileTest = test.extend({ deviceScaleFactor: 2, isMobile: true })

mobileTest(
  'contains the workspace and centers an open dialog when resized',
  async ({ page }) => {
    await page.goto('/tests/standalone.html')
    const workspace = page.locator('[data-designer-shell]')
    await expect(workspace).toBeVisible()
    await expect(page.locator('[data-startup-loading]')).toHaveCount(0)

    await page.evaluate(async () => {
      const { loadBuiltinDocument } = await import('/@sdk/index.ts')
      const store = window.__designer.store()
      store.document.load(await loadBuiltinDocument('costSheet'))
      const table = store.page.active.elements.find(
        ({ type }) => type === 'table',
      )
      if (!table) {
        throw new Error('Missing cost sheet table')
      }
      store.selection.set([table.id])
      store.ui.openDialog('element')
    })

    const panel = page.locator('[data-dialog-panel]').filter({
      has: page.locator('[data-component="settings-workspace"]'),
    })
    await expect(panel).toBeVisible()
    await page.setViewportSize({ height: 361, width: 523 })
    const mask = page.locator('[data-dialog-active="true"] .t-dialog__mask')
    await expect(mask).toHaveCount(1)
    await expect
      .poll(() => mask.boundingBox())
      .toEqual({
        height: 361,
        width: 523,
        x: 0,
        y: 0,
      })
    const dialogBounds = await panel.boundingBox()
    expect(dialogBounds).not.toBeNull()
    if (!dialogBounds) {
      throw new Error('Missing dialog bounds')
    }
    expect(dialogBounds.x + dialogBounds.width / 2).toBeCloseTo(523 / 2, 0)
    expect(dialogBounds.y + dialogBounds.height / 2).toBeCloseTo(361 / 2, 0)
    await panel.locator('[data-dialog-close]').click()
    await expect(panel).toBeHidden()

    const scroll = page.locator('[data-designer-scroll]')
    expect(await scroll.boundingBox()).toEqual({
      height: 361,
      width: 523,
      x: 0,
      y: 0,
    })
    const overflow = await scroll.evaluate((element) => {
      element.scrollTo(element.scrollWidth, element.scrollHeight)
      return {
        left: element.scrollLeft,
        pageScale: window.visualViewport?.scale,
        pageWidth: document.documentElement.scrollWidth,
        top: element.scrollTop,
      }
    })
    expect(overflow).toEqual({
      left: 1024 - 523,
      pageScale: 1,
      pageWidth: 523,
      top: 640 - 361,
    })
  },
)
mobileTest(
  'shows loading immediately and does not build the iframe for standalone startup',
  async ({ page }) => {
    let releaseModule: () => void = () => {}
    let moduleRequested: () => void = () => {}
    const blocked = new Promise<void>((resolve) => {
      releaseModule = resolve
    })
    const requested = new Promise<void>((resolve) => {
      moduleRequested = resolve
    })
    const frameRequests: string[] = []
    page.on('request', (request) => {
      if (request.url().includes('virtual:print-studio-frame')) {
        frameRequests.push(request.url())
      }
    })
    await page.route(
      /[/\\]designer[/\\]frame[/\\]standalone\.ts(?:\?.*)?$/,
      async (route) => {
        moduleRequested()
        await blocked
        await route.continue()
      },
    )
    try {
      await page.setViewportSize({ height: 361, width: 523 })
      const navigation = page.goto('/tests/standalone.html', {
        waitUntil: 'commit',
      })
      await requested
      const loading = page.locator('#app > [data-startup-loading]')
      await expect(loading).toBeVisible()
      await expect(loading.getByRole('status')).toHaveText(
        '正在加载界面与渲染模块',
      )
      await expect(loading.getByRole('progressbar')).toHaveAttribute(
        'aria-valuenow',
        '10',
      )
      await expect(loading.getByRole('status')).toHaveCSS('user-select', 'none')
      await expect(loading.getByText('10%')).toHaveCSS('user-select', 'none')
      const content = loading.locator(
        '[data-component="startup-loading__content"]',
      )
      const initialBounds = await content.boundingBox()
      const overlay = await loading.elementHandle()
      releaseModule()
      await navigation
      await expect(loading.getByRole('progressbar')).toHaveAttribute(
        'aria-valuenow',
        '100',
      )
      expect(await content.boundingBox()).toEqual(initialBounds)
      expect(await overlay?.evaluate((element) => element.isConnected)).toBe(
        true,
      )
      await expect(page.locator('[data-designer-shell]')).toBeVisible({
        timeout: 45000,
      })
      await expect(loading).toHaveCount(0)
      expect(frameRequests).toEqual([])
    } finally {
      releaseModule()
    }
  },
)

test('shows a reload action when the standalone view module fails to load', async ({
  page,
}) => {
  await page.route(
    /[/\\]designer[/\\]frame[/\\]standalone\.ts(?:\?.*)?$/,
    (route) => route.abort(),
  )
  await page.goto('/tests/standalone.html')
  const loading = page.locator('#app > [data-startup-loading]')
  await expect(loading.getByRole('status')).toHaveText(
    '加载失败，请检查网络后重新加载',
  )
  await expect(loading.getByRole('button', { name: '重新加载' })).toBeVisible()
  await expect(loading.getByRole('progressbar')).toBeHidden()
})

test('starts the standalone designer without API requests', async ({
  page,
}) => {
  const apiRequests: string[] = []
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/api/')) {
      apiRequests.push(request.url())
    }
  })
  await page.goto('/tests/standalone.html')
  const view = page.locator('[data-designer-shell]')
  await expect(view).toBeVisible({ timeout: 45000 })
  const logo = view.locator('img[data-brand-logo]')
  await expect(logo).toBeVisible()
  const logoBounds = await logo.boundingBox()
  if (!logoBounds) {
    throw new Error('Missing menu bar logo bounds')
  }
  expect(logoBounds.height).toBeCloseTo(22, 1)
  expect(logoBounds.width).toBeCloseTo(22, 1)
  await expect(
    page.getByRole('progressbar', { exact: true, name: 'Print Studio' }),
  ).toBeHidden()
  expect(apiRequests).toEqual([])
})

test('themes the iframe print preview and follows host theme changes', async ({
  page,
}) => {
  await page.goto('/tests/standalone-print-preview.html')
  const colors = await page.evaluate(async () => {
    const { createPrinter } = await import('/@sdk/runtime/print-renderer.ts')
    const { createSeedDocument } = await import('/@sdk/core/document-model.ts')
    const printer = createPrinter()
    document.documentElement.setAttribute('theme-mode', 'dark')
    const preview = await printer.preview(createSeedDocument(), {})
    const previewDocument = preview.element.contentDocument
    const previewPaper = previewDocument?.querySelector('[data-print-page]')
    if (!previewDocument || !previewPaper) {
      throw new Error('Missing preview document or paper')
    }
    const dark = getComputedStyle(previewDocument.body).backgroundColor
    const paper = getComputedStyle(previewPaper).backgroundColor
    document.documentElement.setAttribute('theme-mode', 'light')
    await new Promise((resolve) => setTimeout(resolve, 0))
    const light = getComputedStyle(previewDocument.body).backgroundColor
    const lightPaper = getComputedStyle(previewPaper).backgroundColor
    preview.close()
    printer.dispose()
    return { dark, light, lightPaper, paper }
  })
  expect(colors.dark).toBe('rgb(16, 17, 20)')
  expect(colors.light).toBe('rgb(221, 227, 236)')
  expect(colors.paper).toBe(colors.lightPaper)
})

test('covers the visible workspace while scrolling a small viewport', async ({
  page,
}) => {
  await page.setViewportSize({ height: 400, width: 430 })
  await page.goto('/tests/standalone.html')
  const workspace = page.locator('[data-designer-shell]')
  await expect(workspace).toBeVisible()
  await expect(
    page.getByRole('progressbar', { exact: true, name: 'Print Studio' }),
  ).toBeHidden()
  await page.evaluate(() => {
    window.__designer.commands.invoke('file.templateLibrary')
  })
  const mask = page.locator(
    '[data-dialog-host][data-dialog-active="true"] .t-dialog__mask',
  )
  await expect(mask).toBeVisible()
  const scroll = page.locator('[data-designer-scroll]')
  const workspaceBounds = await scroll.boundingBox()
  const maskBounds = await mask.boundingBox()
  if (!workspaceBounds || !maskBounds) {
    throw new Error('Missing workspace or mask bounds')
  }
  expect(maskBounds).toEqual(workspaceBounds)

  await scroll.evaluate((element) => element.scrollTo(10000, 10000))
  await expect
    .poll(() => scroll.evaluate((element) => element.scrollLeft))
    .toBeGreaterThan(0)
  await expect
    .poll(() => scroll.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(0)
  const hitMask = await page.evaluate(() => {
    const target = document.elementFromPoint(
      window.innerWidth - 10,
      window.innerHeight - 10,
    )
    return (
      Boolean(
        target?.closest('[data-dialog-host][data-dialog-active="true"]'),
      ) && !target?.closest('[data-dialog-panel]')
    )
  })
  expect(hitMask).toBe(true)
})

for (const dialogType of ['table', 'template', 'preview'] as const) {
  test(`keeps the ${dialogType} dialog proportional to the designer while resizing`, async ({
    page,
  }) => {
    await page.setViewportSize({ height: 900, width: 1440 })
    await page.goto('/tests/standalone.html')
    await page.waitForFunction(() =>
      window.__designer?.commands.has('file.templateLibrary'),
    )
    await page.addStyleTag({
      content:
        '[data-dialog-host] * { animation: none !important; transition: none !important; }',
    })
    await page.evaluate(async (type) => {
      const ctx = window.__designer
      const store = ctx.store()
      store.document.create()
      if (type === 'table') {
        const table = store.element.add('table')
        if (!table) {
          throw new Error('Missing table')
        }
        store.selection.set([table.id])
        store.ui.openDialog('element')
      } else if (type === 'template') {
        await ctx.commands.execute('file.templateLibrary')
      } else {
        await ctx.commands.execute('export.preview')
      }
    }, dialogType)

    const viewport = page.locator('[data-designer-scroll]')
    const dialog = page.locator(
      '[data-dialog-host][data-dialog-active="true"] [data-dialog-panel]',
    )
    await expect(dialog).toBeVisible()
    await expect(dialog).toHaveCSS('min-width', '0px')
    for (const width of [1440, 1200, 1024, 800, 600]) {
      await page.setViewportSize({ height: 900, width })
      await expect
        .poll(async () => {
          const shellBounds = await viewport.boundingBox()
          const dialogBounds = await dialog.boundingBox()
          if (!shellBounds || !dialogBounds) {
            throw new Error('Missing designer or dialog bounds')
          }
          return dialogBounds.width / shellBounds.width
        })
        .toBeCloseTo(0.94, 2)
    }
  })
}

test('keeps dialog header action icons sized and aligned inside their buttons', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  await expect(page.locator('[data-designer-shell]')).toBeVisible({
    timeout: 45000,
  })
  await expect(
    page.getByRole('progressbar', { exact: true, name: 'Print Studio' }),
  ).toBeHidden()
  await page.evaluate(() => {
    return window.__designer.commands.invoke('file.templateLibrary')
  })

  const library = page.getByRole('dialog', { name: '模板库' })
  const refresh = library.getByRole('button', { name: '重新加载模板列表' })
  const refreshIcon = refresh.locator('.t-icon')
  await expect(refresh).toBeEnabled()
  await expect(refreshIcon).toHaveCSS('font-size', '12px')
  await expect(refreshIcon).toHaveCSS('margin-right', '0px')
  const geometry = await refreshIcon.evaluate((icon) => {
    const button = icon.closest('button')
    if (!button) {
      throw new Error('Missing refresh button')
    }

    const iconBounds = icon.getBoundingClientRect()
    const buttonBounds = button.getBoundingClientRect()

    return {
      buttonCenter: (buttonBounds.left + buttonBounds.right) / 2,
      buttonRight: buttonBounds.right,
      iconCenter: (iconBounds.left + iconBounds.right) / 2,
      iconRight: iconBounds.right,
    }
  })
  expect(geometry.iconRight).toBeLessThan(geometry.buttonRight)
  expect(geometry.iconCenter).toBeCloseTo(geometry.buttonCenter, 0)

  await library.getByRole('button', { name: '关闭' }).click()
  await page.evaluate(() => {
    return window.__designer.commands.invoke('export.preview')
  })
  const preview = page.getByRole('dialog', { name: '打印预览' })
  const printDataIcon = preview
    .getByRole('button', { name: '打印数据' })
    .locator('.t-icon')
  await expect(printDataIcon).toHaveCSS('font-size', '12px')
  await expect(printDataIcon).toHaveCSS('margin-right', '0px')
})

test('keeps keyboard focus and invalid field styles visible in the light theme', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  await expect(page.locator('[data-designer-shell]')).toBeVisible({
    timeout: 45000,
  })
  await expect(
    page.getByRole('progressbar', { exact: true, name: 'Print Studio' }),
  ).toBeHidden()

  const themeSelector = page.getByRole('button', { name: /^主题:/ })
  await themeSelector.click()
  await page.getByRole('menuitemradio', { name: '浅色' }).click()
  await expect(page.locator('html')).toHaveAttribute(
    'data-theme',
    'daylight-blue',
  )
  await page.keyboard.press('Tab')
  await themeSelector.focus()
  await expect(themeSelector).toHaveCSS('outline-style', 'solid')
  await expect(themeSelector).not.toHaveCSS('box-shadow', 'none')

  await page.evaluate(() => {
    return window.__designer.commands.invoke('export.preview')
  })
  const preview = page.getByRole('dialog', { name: '打印预览' })
  await expect(preview.locator('[data-dialog-panel]')).toHaveCSS(
    'border-radius',
    '6px',
  )
  await preview.getByRole('button', { exact: true, name: '打印数据' }).click()

  const printData = preview
    .locator('[data-component="preview-dialog__json"]')
    .getByRole('textbox')
  await printData.focus()
  await expect(printData).toHaveCSS('border-top-color', 'rgb(0, 82, 217)')
  await printData.fill('{')
  await expect(preview.getByText(/^JSON 解析失败/).first()).toBeVisible()
  await expect(printData).toHaveCSS('border-top-color', 'rgb(220, 38, 38)')
})

for (const isMobile of [false, true]) {
  test.describe(`workspace scrolling (isMobile: ${isMobile})`, () => {
    test.use({ isMobile })

    test('contains overflow without extending the document viewport', async ({
      page,
    }) => {
      await page.setViewportSize({ height: 1200, width: 390 })
      await page.goto('/tests/standalone.html')
      const app = page.locator('[data-designer-scroll]')
      const workspace = page.locator('[data-designer-shell]')
      await expect(workspace).toBeVisible()
      await expect(
        page.getByRole('progressbar', { exact: true, name: 'Print Studio' }),
      ).toBeHidden()

      for (const size of [
        { height: 1200, width: 390 },
        { height: 400, width: 390 },
        { height: 900, width: 1440 },
      ]) {
        await page.setViewportSize(size)
        await expect(workspace).toHaveCSS(
          'height',
          `${Math.max(640, size.height)}px`,
        )
        await expect(workspace).toHaveCSS(
          'width',
          `${Math.max(1024, size.width)}px`,
        )
        await expect(app).toHaveJSProperty('clientHeight', size.height)
        await expect(app).toHaveJSProperty(
          'scrollHeight',
          Math.max(640, size.height),
        )
        await expect(app).toHaveJSProperty(
          'scrollWidth',
          Math.max(1024, size.width),
        )
        await expect(page.locator('html')).toHaveJSProperty(
          'scrollHeight',
          size.height,
        )
        await expect(page.locator('html')).toHaveJSProperty(
          'scrollWidth',
          size.width,
        )
        await app.evaluate((element) => element.scrollTo(10000, 10000))
        await expect(app).toHaveJSProperty(
          'scrollLeft',
          Math.max(0, 1024 - size.width),
        )
        await expect(app).toHaveJSProperty(
          'scrollTop',
          Math.max(0, 640 - size.height),
        )
      }
    })
  })
}

test('covers the visible workspace in a small embedded designer', async ({
  page,
}) => {
  await page.setViewportSize({ height: 900, width: 430 })
  await page.goto('/tests/designer-frame.html')
  const frame = page.frameLocator('iframe[title="Print Studio"]')
  const scroll = frame.locator('[data-designer-scroll]')
  const workspace = frame.locator('[data-designer-shell]')
  await expect(workspace).toBeVisible()
  await page.evaluate(async () => {
    const target = window as unknown as Window & {
      designer: { ready: Promise<void> }
    }
    await target.designer.ready
    target.__designer.commands.invoke('file.templateLibrary')
  })
  const mask = frame.locator(
    '[data-dialog-host][data-dialog-active="true"] .t-dialog__mask',
  )
  await expect(mask).toBeVisible()
  const workspaceBounds = await scroll.boundingBox()
  const maskBounds = await mask.boundingBox()
  if (!workspaceBounds || !maskBounds) {
    throw new Error('Missing workspace or mask bounds')
  }
  expect(maskBounds).toEqual(workspaceBounds)
  const dialog = frame.locator(
    '[data-dialog-host][data-dialog-active="true"] [data-dialog-panel]',
  )
  await expect
    .poll(async () => {
      const bounds = await dialog.boundingBox()
      if (!bounds) {
        throw new Error('Missing embedded dialog bounds')
      }
      return bounds.width
    })
    .toBeCloseTo(
      Math.min(workspaceBounds.width * 0.94, workspaceBounds.width - 32),
      0,
    )
  const hitMask = await scroll.evaluate((element) => {
    const view = element.ownerDocument.defaultView
    if (!view) {
      return false
    }
    element.scrollTo(element.scrollWidth, 0)
    const target = view.document.elementFromPoint(
      view.innerWidth - 10,
      view.innerHeight - 10,
    )
    return (
      element.scrollLeft > 0 &&
      view.scrollX === 0 &&
      Boolean(
        target?.closest('[data-dialog-host][data-dialog-active="true"]'),
      ) &&
      !target?.closest('[data-dialog-panel]')
    )
  })
  expect(hitMask).toBe(true)
})

test('keeps the template library inside the workspace when its height changes', async ({
  page,
}) => {
  await page.setViewportSize({ height: 1400, width: 1200 })
  await page.goto('/tests/standalone.html')
  await expect(page.locator('[data-designer-shell]')).toBeVisible()
  await expect(
    page.getByRole('progressbar', { exact: true, name: 'Print Studio' }),
  ).toBeHidden()
  await page.locator('#app').evaluate((element) => {
    element.style.height = '700px'
  })
  await page.evaluate(() => {
    window.__designer.commands.invoke('file.templateLibrary')
  })

  const workspace = page.locator('[data-designer-shell]')
  const dialog = page.locator(
    '[data-dialog-host][data-dialog-active="true"] [data-dialog-panel]',
  )
  await expect(dialog).toBeVisible()

  let previousHeight = 0
  for (const height of [700, 900]) {
    await page.locator('#app').evaluate((element, value) => {
      element.style.height = `${value}px`
    }, height)
    await expect
      .poll(async () => {
        const workspaceBounds = await workspace.boundingBox()
        const dialogBounds = await dialog.boundingBox()
        if (!workspaceBounds || !dialogBounds) {
          return false
        }
        return (
          dialogBounds.y >= workspaceBounds.y &&
          dialogBounds.y + dialogBounds.height <=
            workspaceBounds.y + workspaceBounds.height &&
          dialogBounds.x >= workspaceBounds.x &&
          dialogBounds.x + dialogBounds.width <=
            workspaceBounds.x + workspaceBounds.width
        )
      })
      .toBe(true)
    const bounds = await dialog.boundingBox()
    if (!bounds) {
      throw new Error('Missing template library bounds')
    }
    expect(bounds.height).toBeGreaterThan(previousHeight)
    previousHeight = bounds.height
  }

  await page.evaluate(() => {
    window.__designer.store().ui.closeDialog()
    window.__designer.store().ui.openDialog('page')
  })
  const pageDialog = page.getByRole('dialog', { name: '添加页面' })
  await expect(pageDialog).toBeVisible()
  const workspaceBounds = await workspace.boundingBox()
  const dialogBounds = await pageDialog
    .locator('[data-dialog-panel]')
    .boundingBox()
  if (!workspaceBounds || !dialogBounds) {
    throw new Error('Missing page dialog bounds')
  }
  expect(dialogBounds.y).toBeGreaterThanOrEqual(workspaceBounds.y)
  expect(dialogBounds.y + dialogBounds.height).toBeLessThanOrEqual(
    workspaceBounds.y + workspaceBounds.height,
  )
})

test('joins follow members through commands with observable events and undo', async ({
  page,
}) => {
  const eventMessages: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'log') {
      eventMessages.push(message.text())
    }
  })
  await page.goto('/tests/standalone.html')
  await expect(page.locator('[data-designer-shell]')).toBeVisible()
  await expect(
    page.getByRole('progressbar', { exact: true, name: 'Print Studio' }),
  ).toBeHidden()
  await page.evaluate(() => {
    const target = window as unknown as Window & {
      stopFollowEvents?: () => void
    }
    const ctx = target.__designer
    target.stopFollowEvents = ctx.events.on('*', console.log)
    const store = ctx.store()
    store.document.create()
    const source = store.element.add('rect', { height: 10, y: 10 })
    const footer = store.element.add('rect', { height: 5, y: 40 })
    const free = store.element.add('rect', {
      height: 5,
      name: 'New member',
      y: 80,
    })
    if (!source || !footer || !free) {
      throw new Error('Missing follow fixture')
    }
    store.followBlock.create(
      store.page.activeId,
      [footer.id],
      { id: source.id, kind: 'element' },
      3,
      'Existing group',
    )
    store.selection.set([footer.id, free.id])
    ctx.commands.invoke('data.editFollow')
    if (store.ui.activeDialog.name !== null) {
      throw new Error('Mixed selection must not edit an existing group')
    }
    ctx.commands.invoke('data.joinFollow')
  })
  await expect(page.getByText('加入跟随组', { exact: true })).toBeVisible()
  await page.getByRole('button', { exact: true, name: '确定' }).click()
  const result = await page.evaluate(() => {
    const target = window as unknown as Window & {
      stopFollowEvents?: () => void
    }
    const store = target.__designer.store()
    const block = store.followBlock.list[0]
    const added = store.page.active.elements.find(
      (node) => node.name === 'New member',
    )
    if (!block || !added) {
      throw new Error('Missing joined members')
    }
    const members = [...block.elementIds]
    store.history.undo()
    const undoMembers = [...store.followBlock.list[0].elementIds]
    store.history.redo()
    target.stopFollowEvents?.()
    delete target.stopFollowEvents
    return {
      members,
      newId: added.id,
      redoMembers: store.followBlock.list[0].elementIds,
      undoMembers,
    }
  })
  expect(result.members).toContain(result.newId)
  expect(result.undoMembers).not.toContain(result.newId)
  expect(result.redoMembers).toEqual(result.members)
  expect(
    eventMessages.some((message) =>
      message.includes('action:followBlock.addMembers'),
    ),
  ).toBe(true)
  expect(
    eventMessages.some((message) => message.includes('follow-block:updated')),
  ).toBe(true)
})

test('finalizes a freely drawn table before publishing its creation event', async ({
  page,
}) => {
  const eventMessages: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'log') {
      eventMessages.push(message.text())
    }
  })
  await page.goto('/tests/standalone.html')
  await expect(page.locator('[data-designer-shell]')).toBeVisible()
  await expect(
    page.getByRole('progressbar', { exact: true, name: 'Print Studio' }),
  ).toBeHidden()
  await page.evaluate(() => {
    const target = window as unknown as Window & {
      addedTableHeight?: number
    }
    const ctx = target.__designer
    ctx.events.on('*', console.log)
    ctx.events.on('element:added', ({ node }) => {
      target.addedTableHeight = node.height
    })
    const store = ctx.store()
    store.document.create()
    store.view.updateSettings({
      snapToElements: false,
      snapToGrid: false,
      snapToGuides: false,
      snapToMargins: false,
    })
    store.view.setTool('element:table')
    store.history.reset()
  })

  const surface = page.locator('[data-page-surface]').first()
  await surface.scrollIntoViewIfNeeded()
  const bounds = await surface.boundingBox()
  if (!bounds) {
    throw new Error('Missing page surface bounds')
  }
  const start = {
    x: Math.max(bounds.x, 320) + 100,
    y: Math.max(bounds.y, 130) + 150,
  }
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(start.x - 60, start.y - 15, { steps: 5 })
  const draft = await page.evaluate(() => {
    const store = window.__designer.store()
    return {
      node: store.element.draftElement,
      pageCount: store.page.active?.elements.length,
    }
  })
  if (!draft.node) {
    throw new Error('Missing table draft')
  }
  expect(draft.pageCount).toBe(0)
  expect(draft.node.height).toBeLessThan(10)
  const bottom = draft.node.y + draft.node.height
  await page.mouse.up()

  const result = await page.evaluate(() => {
    const target = window as unknown as Window & {
      addedTableHeight?: number
    }
    const ctx = target.__designer
    const store = ctx.store()
    const node = store.page.active?.elements[0]
    if (!node) {
      throw new Error('Missing created table')
    }
    const minimum = ctx.elements.get(node.type)?.getMinSize?.({
      node,
      props: node.props,
    })
    if (!minimum) {
      throw new Error('Missing table minimum size')
    }
    return {
      addedHeight: target.addedTableHeight,
      minimum,
      node,
      selection: store.selection.ids,
    }
  })
  expect(result.node.height).toBeCloseTo(result.minimum.height, 2)
  expect(result.node.height).toBeGreaterThan(draft.node.height)
  expect(result.node.y + result.node.height).toBeCloseTo(bottom, 2)
  expect(result.node.x).toBe(draft.node.x)
  expect(result.addedHeight).toBe(result.node.height)
  expect(result.selection).toEqual([result.node.id])
  for (const event of [
    'drag:start',
    'drag:end',
    'element:added',
    'action:element.commitDraft',
  ]) {
    expect(eventMessages.some((message) => message.startsWith(event))).toBe(
      true,
    )
  }
})

test('commits canvas variable text through the shared history and event flow', async ({
  page,
}) => {
  const eventMessages: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'log') {
      eventMessages.push(message.text())
    }
  })
  await page.goto('/tests/standalone.html')
  await expect(page.locator('[data-designer-shell]')).toBeVisible()
  const nodeId = await page.evaluate(() => {
    const ctx = window.__designer
    ctx.events.on('*', console.log)
    const node = ctx.store().element.add('text')
    if (!node) {
      throw new Error('Missing text element')
    }
    ctx.store().element.updateProps(node.id, {
      text: '{{ $document.pageNumber }}',
    })
    ctx.store().history.reset()
    return node.id
  })
  const element = page.locator(`[data-element-id="${nodeId}"]`)
  await expect(
    element.locator('[data-test-part="variable-text-preview"]'),
  ).toContainText('当前页码')
  await element.dblclick()
  const editor = element.locator('[data-component="variable-text__editor"]')
  await expect(editor).toBeFocused()
  await editor.fill('Updated {{ $document.pageCount }}')
  await editor.press('Control+Enter')
  await expect(editor).toHaveCount(0)
  await expect(
    element.locator('[data-test-part="variable-text-preview"]'),
  ).toContainText('Updated')
  await page.evaluate(() => {
    window.__designer.store().history.undo()
  })
  await expect(
    element.locator('[data-test-part="variable-text-preview"]'),
  ).toHaveText('当前页码')
  expect(
    eventMessages.some((message) =>
      message.startsWith('action:element.update'),
    ),
  ).toBe(true)
  expect(
    eventMessages.some((message) => message.startsWith('action:history.undo')),
  ).toBe(true)
})

for (const entry of ['source', 'release']) {
  test(`isolates tutorial completion, feedback, styles and host input (${entry})`, async ({
    page,
  }) => {
    const errors: string[] = []
    const eventMessages: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => {
      if (message.type() === 'log') {
        eventMessages.push(message.text())
      }
    })
    await page.goto(
      `/tests/designer-frame.html${entry === 'release' ? '?release' : ''}`,
    )
    const frame = page.frameLocator('iframe[title="Print Studio"]')
    await expect(frame.locator('[data-designer-shell]')).toBeVisible()
    await page.evaluate(async () => {
      const target = window as unknown as Window & {
        designer: { ready: Promise<void> }
        stopEventLogging?: () => void
      }
      await target.designer.ready
      target.stopEventLogging = target.__designer.events.on('*', console.log)
      target.__designer.store().tutorial.open()
    })
    await expect(
      frame.getByText('学习使用 Print Studio', { exact: true }),
    ).toBeVisible()
    await expect(page.locator('.t-dialog__mask')).toHaveCount(0)
    await frame.getByRole('button', { name: '开始教程' }).click()
    await expect(
      frame.locator('[data-component="tutorial-guide__transport"]'),
    ).toBeVisible()
    const tutorialPopup = frame.locator(
      '[data-component="tutorial-guide__popup"]',
    )
    await expect(tutorialPopup).toBeVisible()
    await tutorialPopup.locator('button[aria-pressed]').click()
    await expect(tutorialPopup.locator(':scope > strong')).toHaveCSS(
      'font-size',
      '13px',
    )
    await expect(tutorialPopup.locator(':scope > p')).toHaveCSS(
      'font-size',
      '13px',
    )
    const next = tutorialPopup.getByRole('button', {
      exact: true,
      name: '知道了，下一步',
    })
    await expect(next).toHaveCSS('font-size', '13px')
    await expect(next).toHaveCSS('height', '32px')
    await expect(
      tutorialPopup.getByRole('button', { name: '退出教程' }),
    ).toHaveCSS('height', '32px')
    await page.screenshot({
      animations: 'disabled',
      fullPage: true,
      path: `test-results/designer-frame-tutorial-${entry}.png`,
    })
    await expect(
      frame
        .locator('[data-component="tutorial-guide__transport"] button')
        .first(),
    ).not.toHaveCSS('background-color', 'rgb(255, 0, 0)')
    await frame
      .locator('[data-component="tutorial-guide__transport"] button')
      .last()
      .click()
    await expect(
      frame.getByText('如何处理教程中的设计？', { exact: true }),
    ).toBeVisible()
    await page.screenshot({
      animations: 'disabled',
      fullPage: true,
      path: `test-results/designer-frame-finish-${entry}.png`,
    })
    await expect(page.locator('[data-dialog-host]')).toHaveCount(0)
    await page.locator('#host-button').click()
    await expect(page.locator('body')).toHaveCSS(
      'background-color',
      'rgb(255, 255, 255)',
    )
    await frame.getByRole('button', { name: '恢复原状' }).click()
    await expect(
      frame.getByText('如何处理教程中的设计？', { exact: true }),
    ).toHaveCount(0)
    await page.screenshot({
      animations: 'disabled',
      fullPage: true,
      path: 'test-results/designer-frame.png',
    })
    await page.evaluate(() => {
      window.__designer.store().ui.toast('Frame feedback', 'success')
    })
    await expect(frame.getByText('Frame feedback')).toBeVisible()
    await expect(page.getByText('Frame feedback')).toHaveCount(0)
    await page.evaluate(() => {
      const tutorial = window.__designer.store().tutorial
      tutorial.open()
      window.__designer.commands.invoke('tutorial.start', 'delivery')
    })
    await expect(
      frame.locator('[data-component="tutorial-guide__transport"]'),
    ).toBeVisible()
    await page.evaluate(() => {
      const tutorial = window.__designer.store().tutorial
      while (tutorial.phase === 'running') {
        tutorial.next()
      }
    })
    await expect(
      frame.getByText('如何处理教程中的设计？', { exact: true }),
    ).toBeVisible()
    await frame.getByRole('button', { name: '保留设计内容' }).click()
    await expect(
      frame.getByText('如何处理教程中的设计？', { exact: true }),
    ).toHaveCount(0)
    expect(
      eventMessages.some((message) => message.startsWith('action:tutorial.')),
    ).toBe(true)
    expect(errors).toEqual([])
    await page.evaluate(() => {
      const target = window as unknown as {
        designer: { unmount(): void }
        stopEventLogging?: () => void
      }
      target.stopEventLogging?.()
      target.designer.unmount()
    })
    await expect(page.locator('iframe[title="Print Studio"]')).toHaveCount(0)
  })
}

test('keeps dialogs inside the embedded viewport on a small screen', async ({
  page,
}) => {
  await page.setViewportSize({ height: 844, width: 390 })
  await page.goto('/tests/designer-frame.html')
  const frame = page.frameLocator('iframe[title="Print Studio"]')
  await expect(frame.locator('[data-designer-shell]')).toBeVisible()
  await page.evaluate(async () => {
    const target = window as unknown as Window & {
      designer: { ready: Promise<void> }
    }
    await target.designer.ready
    const tutorial = target.__designer.store().tutorial
    tutorial.open()
    target.__designer.commands.invoke('tutorial.start', 'delivery')
    tutorial.requestFinish()
  })
  const dialog = frame.getByRole('dialog', { name: '如何处理教程中的设计？' })
  await expect(dialog).toBeVisible()
  await page.locator('#host-button').click()
  await page.screenshot({
    animations: 'disabled',
    fullPage: true,
    path: 'test-results/designer-frame-mobile.png',
  })
  await expect(page.locator('body')).toHaveJSProperty('scrollWidth', 390)
})

for (const mode of ['body', 'container'] as const) {
  test(`standalone print preview mounts in ${mode} without a designer`, async ({
    page,
  }) => {
    await page.goto('/tests/standalone-print-preview.html')
    const result = await page.evaluate(async (mode) => {
      const {
        createBuiltinElementRegistry,
        createDesigner,
        createElement,
        createPage,
        getDesignerContext,
      } = await import('/tests/sdk-context.ts')
      const elements = createBuiltinElementRegistry()
      const printPage = createPage()
      printPage.elements.push(
        createElement('text', { props: { text: '{{ customer }}' } }, elements),
      )
      const studio = createDesigner({
        initialDocument: {
          name: 'Standalone',
          pages: [printPage],
          version: '1.0',
        },
        storage: false,
      })
      const ctx = getDesignerContext(studio)
      Object.assign(window, { __designer: ctx })
      const off = ctx.events.on('*', console.log)
      const target = document.getElementById('preview')
      if (!target) {
        throw new Error('Missing preview container')
      }
      const container = mode === 'container' ? target : undefined
      const handle = await studio.preview(
        { customer: '独立预览客户' },
        { container, designer: { showPrintData: true }, mode: 'designer' },
      )
      const frame = document.querySelector<HTMLIFrameElement>(
        '[data-print-studio-preview] > iframe',
      )
      const root = frame?.contentDocument
      if (!root || !frame) {
        throw new Error('Missing preview frame')
      }
      Object.assign(window, { previewHandle: handle, previewStudio: studio })
      off()
      return {
        contextRoot: Boolean(ctx.root),
        dialog: ctx.store().ui.activeDialog.name,
        parent: frame.parentElement?.parentElement?.id || 'body',
        shell: Boolean(root.querySelector('[data-designer-shell]')),
        text: handle.element.contentDocument?.body.textContent,
        toolbar: Boolean(
          root.querySelector('[data-component="preview-dialog__toolbar"]'),
        ),
        warnings: handle.warnings,
      }
    }, mode)
    expect(result.text).toContain('独立预览客户')
    expect(result.shell).toBe(false)
    expect(result.contextRoot).toBe(false)
    expect(result.dialog).toBeNull()
    expect(result.toolbar).toBe(true)
    expect(result.parent).toBe(mode === 'container' ? 'preview' : 'body')
    expect(result.warnings).toEqual([])
    const preview = page.frameLocator('[data-print-studio-preview] > iframe')
    await expect(
      preview.getByRole('button', { exact: true, name: '打印' }),
    ).toBeEnabled()
    await preview.getByRole('button', { exact: true, name: '打印数据' }).click()
    await expect(preview.locator('textarea')).toHaveValue(/独立预览客户/)
    await preview.getByRole('button', { exact: true, name: '关闭' }).click()
    await expect(page.locator('[data-print-studio-preview]')).toHaveCount(0)
    await page.evaluate(() => {
      const target = window as unknown as {
        previewHandle: import('@printstack/print-studio').PreviewHandle
        previewStudio: import('@printstack/print-studio').Designer
      }
      target.previewHandle.close()
      target.previewStudio.dispose()
    })
  })
}

test('standalone previews keep separate data and are released by studio disposal', async ({
  page,
}) => {
  await page.goto('/tests/standalone-print-preview.html')
  const result = await page.evaluate(async () => {
    const { createDesigner } = await import('/@sdk/create-designer.ts')
    const { createElement, createPage } =
      await import('/@sdk/core/document-model.ts')
    const { registerBuiltinElements } = await import('/@sdk/elements/index.ts')
    registerBuiltinElements()
    const printPage = createPage()
    printPage.elements.push(
      createElement('text', { props: { text: '{{ value }}' } }),
    )
    const studio = createDesigner({
      initialDocument: { name: 'Separate', pages: [printPage], version: '1.0' },
    })
    const first = await studio.preview({ value: 'FIRST' }, { mode: 'designer' })
    const second = await studio.preview(
      { value: 'SECOND' },
      { mode: 'designer' },
    )
    const texts = [
      first.element.contentDocument?.body.textContent,
      second.element.contentDocument?.body.textContent,
    ]
    first.close()
    const retained = second.element.isConnected
    studio.dispose()
    return {
      remaining: document.querySelectorAll('[data-print-studio-preview]')
        .length,
      retained,
      texts,
    }
  })
  expect(result.texts[0]).toContain('FIRST')
  expect(result.texts[1]).toContain('SECOND')
  expect(result.retained).toBe(true)
  expect(result.remaining).toBe(0)
})

test('standalone preview cleans up on abort, timeout, render failure and disposal during loading', async ({
  page,
}) => {
  await page.goto('/tests/standalone-print-preview.html')
  const results = await page.evaluate(async () => {
    const { createDesigner } = await import('/@sdk/create-designer.ts')
    const { createPage } = await import('/@sdk/core/document-model.ts')
    const results: { failed: boolean; mode: string; remaining: number }[] = []
    for (const mode of ['abort', 'timeout', 'failure', 'dispose']) {
      const controller = new AbortController()
      let markRendering: () => void = () => {}
      const rendering = new Promise<void>((resolve) => {
        markRendering = resolve
      })
      const studio = createDesigner({
        initialDocument: {
          name: 'Loading',
          pages: [createPage()],
          version: '1.0',
        },
        parsers: [
          {
            id: 'html',
            label: 'Test parser',
            parse: async () => {
              markRendering()
              if (mode === 'failure') {
                throw new Error('Expected preview failure')
              }
              return new Promise<string>(() => {})
            },
          },
        ],
      })
      const result = studio
        .preview(
          {},
          {
            mode: 'designer',
            signal: controller.signal,
            timeoutMs: mode === 'timeout' ? 200 : 15_000,
          },
        )
        .then(
          () => false,
          () => true,
        )
      if (mode === 'abort' || mode === 'dispose') {
        await Promise.race([
          rendering,
          result.then(() => {
            throw new Error(`Preview ended before rendering in ${mode} case`)
          }),
        ])
        if (mode === 'abort') {
          controller.abort()
        } else {
          studio.dispose()
        }
      }
      const failed = await result
      await new Promise<void>((resolve) => setTimeout(resolve, 0))
      results.push({
        failed,
        mode,
        remaining: document.querySelectorAll('[data-print-studio-preview]')
          .length,
      })
      studio.dispose()
    }
    return results
  })
  for (const result of results) {
    expect(result, result.mode).toMatchObject({ failed: true, remaining: 0 })
  }
})

test('standalone preview also works from the built library entry', async ({
  page,
}) => {
  await page.goto('/tests/standalone-print-preview.html')
  const result = await page.evaluate(async () => {
    const { createDesigner } = await import('/@sdk-release/index.js')
    const studio = createDesigner({ storage: false })
    studio.document.create()
    studio.page.active.elements.clear()
    studio.page.active.elements.add({
      props: { text: '{{ value }}' },
      type: 'text',
    })
    try {
      const handle = await studio.preview(
        { value: 'BUILT-LIB-PREVIEW' },
        { mode: 'designer' },
      )
      const text = handle.element.contentDocument?.body.textContent
      const frame = document.querySelector<HTMLIFrameElement>(
        '[data-print-studio-preview] > iframe',
      )
      const hasToolbar = Boolean(
        frame?.contentDocument?.querySelector(
          '[data-component="preview-dialog__toolbar"]',
        ),
      )
      handle.close()
      return {
        hasToolbar,
        remaining: document.querySelectorAll('[data-print-studio-preview]')
          .length,
        text,
      }
    } finally {
      studio.dispose()
    }
  })
  expect(result.text).toContain('BUILT-LIB-PREVIEW')
  expect(result.hasToolbar).toBe(true)
  expect(result.remaining).toBe(0)
})

test('shares global locale across concurrent designer frames and survives disposal', async ({
  page,
}) => {
  await page.goto('/tests/standalone-print-preview.html')
  const result = await page.evaluate(async () => {
    const {
      configureAppI18n,
      createDesigner,
      registerLocaleMessages,
      setLocale,
    } = await import('/@sdk-release/index.js')
    let finish: (messages: {
      elements: { penElement: { tool: string } }
    }) => void = () => {}
    configureAppI18n({
      loaders: [
        () =>
          new Promise((resolve) => {
            finish = resolve
          }),
      ],
    })
    const unregister = registerLocaleMessages({
      'en-US': { app: { startup: { productName: 'Global message' } } },
    })
    const firstHost = document.createElement('div')
    const secondHost = document.createElement('div')
    firstHost.style.height = '600px'
    secondHost.style.height = '600px'
    document.body.append(firstHost, secondHost)
    const first = createDesigner()
    const second = createDesigner()
    try {
      const loading = setLocale('en-US')
      await Promise.all([
        first.mount({ el: firstHost }),
        second.mount({ el: secondHost }),
      ])
      first.dispose()
      finish({ elements: { penElement: { tool: 'Shared Pen' } } })
      const applied = await loading
      const frame = secondHost.querySelector('iframe')
      const root = frame?.contentDocument?.querySelector('[data-print-studio]')
      return {
        applied,
        language: root?.getAttribute('lang'),
        toolNames: Array.from(
          root?.querySelectorAll('button') ?? [],
          (button) =>
            button.getAttribute('aria-label') ?? button.textContent ?? '',
        ),
      }
    } finally {
      first.dispose()
      second.dispose()
      unregister()
      configureAppI18n({ loaders: undefined })
      firstHost.remove()
      secondHost.remove()
    }
  })
  expect(result.applied).toBe(true)
  expect(result.language).toBe('en-US')
  expect(result.toolNames.some((label) => label.includes('Shared Pen'))).toBe(
    true,
  )
})

test('embeds and renders a saved pen template with only built library entries', async ({
  page,
}) => {
  await page.goto('/tests/standalone-print-preview.html')
  const result = await page.evaluate(async () => {
    const { configureAppI18n, createDesigner, setLocale } =
      await import('/@sdk-release/index.js')
    const { createPrinter, deserializeDocument } =
      await import('/@sdk-release/printer.js')
    document.documentElement.lang = 'fr'
    configureAppI18n({
      loaders: [
        async () => {
          return { elements: { penElement: { tool: 'Embedded Pen' } } }
        },
      ],
    })
    const el = document.querySelector<HTMLElement>('#preview')
    if (!el) {
      throw new Error('Missing preview container')
    }

    const studio = createDesigner()
    const printer = createPrinter()
    const stages: string[] = []
    let loadingBeforeReady = false
    try {
      const mounting = studio.mount({
        el,
        startup: {
          onStageChange(stage) {
            stages.push(stage)
            if (stage === 'modules') {
              loadingBeforeReady = Boolean(
                el.querySelector('[data-startup-loading] [role="status"]'),
              )
            }
          },
        },
      })
      await mounting
      await setLocale('en-US')
      const frame = el.querySelector('iframe')
      if (!frame) {
        throw new Error('Missing designer frame')
      }
      const embeddedRoot = frame.contentDocument?.querySelector(
        '[data-print-studio]',
      )
      const designerLocale = embeddedRoot?.getAttribute('lang')
      const toolNames = Array.from(
        embeddedRoot?.querySelectorAll('button') ?? [],
        (button) =>
          button.getAttribute('aria-label') ?? button.textContent ?? '',
      )
      studio.page.active.elements.clear()
      studio.page.active.elements.add({
        props: {
          anchors: [
            { x: 0, y: 0 },
            { x: 10, y: 10 },
          ].map((point) => {
            return { incoming: point, outgoing: point, point }
          }),
          viewHeight: 10,
          viewWidth: 10,
        },
        type: 'pen-path',
      })
      const { document: template, skippedTypes } = deserializeDocument(
        JSON.parse(studio.export.json()),
        printer.elements,
      )
      const html = await printer.toHTML(template, {})
      const pdf = await printer.toPDF(template, {})
      studio.unmount()
      const remounting = studio.mount({ el, startup: { showLoading: false } })
      const hiddenLoading = !el.querySelector('[role="status"]')
      await remounting
      studio.unmount()
      const preview = await printer.preview(template, {}, { container: el })
      const previewPath = preview.element.contentDocument
        ?.querySelector('path')
        ?.getAttribute('d')
      preview.close()
      let printPath: null | string | undefined
      // Observe the browser print handoff without opening a system dialog.
      function interceptPrint(event: Event): void {
        const frame = event.target
        if (!(frame instanceof HTMLIFrameElement) || !frame.srcdoc) {
          return
        }
        const view = frame.contentWindow
        if (!view) {
          return
        }
        view.print = () => {
          printPath = view.document.querySelector('path')?.getAttribute('d')
          view.dispatchEvent(new Event('afterprint'))
        }
      }
      el.addEventListener('load', interceptPrint, true)
      let printWarnings: string[]
      try {
        const printed = await printer.print(template, {}, { container: el })
        printWarnings = printed.warnings
      } finally {
        el.removeEventListener('load', interceptPrint, true)
      }
      return {
        designerLocale,
        hiddenLoading,
        hostLocale: document.documentElement.lang,
        htmlPath: html.html.includes('M 0 0 C 0 0 10 10 10 10'),
        loadingBeforeReady,
        pdfHeader: await pdf.blob.slice(0, 5).text(),
        previewPath,
        printPath,
        remainingFrames: el.querySelectorAll('iframe').length,
        skippedTypes,
        stages,
        translatedTool: toolNames.some((label) =>
          label.includes('Embedded Pen'),
        ),
        warnings: [
          ...html.warnings,
          ...pdf.warnings,
          ...preview.warnings,
          ...printWarnings,
        ],
      }
    } finally {
      studio.dispose()
      printer.dispose()
    }
  })
  expect(result).toEqual({
    designerLocale: 'en-US',
    hiddenLoading: true,
    hostLocale: 'fr',
    htmlPath: true,
    loadingBeforeReady: true,
    pdfHeader: '%PDF-',
    previewPath: 'M 0 0 C 0 0 10 10 10 10',
    printPath: 'M 0 0 C 0 0 10 10 10 10',
    remainingFrames: 0,
    skippedTypes: [],
    stages: ['modules', 'designer', 'workspace', 'ready'],
    translatedTool: true,
    warnings: [],
  })
})

for (const entry of ['source', 'release']) {
  test(`standalone preview preserves designer state, extensions and error reporting (${entry})`, async ({
    page,
  }) => {
    const events: string[] = []
    const pageErrors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'log') {
        events.push(message.text())
      }
    })
    page.on('pageerror', (error) => pageErrors.push(error.message))
    await page.goto(
      `/tests/designer-frame.html${entry === 'release' ? '?release' : ''}`,
    )
    const designer = page.frameLocator('#designer > iframe')
    await expect(designer.locator('[data-designer-shell]')).toBeVisible()
    await page.evaluate(async () => {
      const target = window as unknown as Window & {
        designer: { ready: Promise<void> }
      }
      await target.designer.ready
      const ctx = target.__designer
      const store = ctx.store()
      store.document.create()
      store.element.removeIds(
        store.page.active?.elements.map((element) => element.id) ?? [],
      )
      store.element.add('text', { props: { text: '{{ value }}' } })
      ctx.events.on('*', console.log)
      const printCalls: {
        sameContext: boolean
        text: null | string | undefined
      }[] = []
      const captured: string[] = []
      ctx.errors.subscribe((event) => captured.push(String(event.error)))
      ctx.commands.register({
        id: 'preview.print',
        run(context, target) {
          const view = target as Window
          printCalls.push({
            sameContext: context.store() === store,
            text: view.document.body.textContent,
          })
        },
        title: 'Host print extension',
      })
      store.ui.openDialog('preview', undefined, undefined, undefined, {
        previewInput: { value: 'Designer input' },
      })
      const documentBefore = JSON.stringify(store.document.getDocument())
      const handle = (await ctx.commands.invoke(
        'output.preview',
        { value: 'Standalone input' },
        { designer: { showPrintData: true }, mode: 'designer' },
      )) as import('@printstack/print-studio').PreviewHandle
      Object.assign(window, {
        captured,
        documentBefore,
        previewHandle: handle,
        printCalls,
      })
    })
    await expect(
      designer.getByRole('dialog', { exact: true, name: '打印预览' }),
    ).toBeVisible()
    const standalone = page.frameLocator('[data-print-studio-preview] > iframe')
    await standalone
      .getByRole('button', { exact: true, name: '打印数据' })
      .click()
    await standalone
      .locator('textarea')
      .fill('{"value":"Edited standalone input"}')
    await expect(
      standalone
        .frameLocator('iframe[data-designer-preview-frame]')
        .locator('body'),
    ).toContainText('Edited standalone input')
    await standalone.getByRole('button', { exact: true, name: '打印' }).click()
    await expect
      .poll(() =>
        page.evaluate(() => {
          return (window as unknown as { printCalls: unknown[] }).printCalls
        }),
      )
      .toEqual([
        {
          sameContext: true,
          text: expect.stringContaining('Edited standalone input'),
        },
      ])
    await page.evaluate(() => {
      const view = document.querySelector<HTMLIFrameElement>(
        '[data-print-studio-preview] > iframe',
      )?.contentWindow
      if (!view) {
        throw new Error('Missing standalone preview window')
      }
      view.dispatchEvent(
        new ErrorEvent('error', {
          error: new Error('Post-ready preview error'),
        }),
      )
      view.dispatchEvent(
        new PromiseRejectionEvent('unhandledrejection', {
          promise: Promise.resolve(),
          reason: new Error('Post-ready preview rejection'),
        }),
      )
    })
    await expect
      .poll(() =>
        page.evaluate(() => {
          return (window as unknown as { captured: string[] }).captured
        }),
      )
      .toEqual(
        expect.arrayContaining([
          'Error: Post-ready preview error',
          'Error: Post-ready preview rejection',
        ]),
      )
    await standalone.getByRole('button', { exact: true, name: '关闭' }).click()
    await expect(page.locator('[data-print-studio-preview]')).toHaveCount(0)
    await designer.getByRole('button', { exact: true, name: '打印' }).click()
    const result = await page.evaluate(() => {
      const target = window as unknown as Window & {
        documentBefore: string
        printCalls: { sameContext: boolean; text: string }[]
      }
      return {
        dialog: target.__designer.store().ui.activeDialog.name,
        documentUnchanged:
          JSON.stringify(target.__designer.store().document.getDocument()) ===
          target.documentBefore,
        printCalls: target.printCalls,
      }
    })
    expect(result.documentUnchanged).toBe(true)
    expect(result.dialog).toBe('preview')
    expect(result.printCalls[1]).toEqual({
      sameContext: true,
      text: expect.stringContaining('Designer input'),
    })
    expect(
      events.some(
        (event) =>
          event.startsWith('command:before') && event.includes('preview.print'),
      ),
    ).toBe(true)
    expect(
      events.some(
        (event) =>
          event.startsWith('command:after') && event.includes('preview.print'),
      ),
    ).toBe(true)
    expect(pageErrors).toEqual([])
  })
}
