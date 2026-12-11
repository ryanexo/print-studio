import { expect, test } from '@playwright/test'

type BrowserSdk = typeof import('@printstack/print-studio')
type BrowserLoader = typeof import('../src/browser-loader')
type BrowserPrinter = typeof import('../src/printer')
const loaderEntry = '/print-studio.loader.js'
const sdkEntry = '/print-studio.es.js'

declare global {
  interface Window {
    PrintStudio?: BrowserSdk
    PrintStudioPrinter?: BrowserPrinter
  }
}

for (const mode of ['iframe', 'standalone'] as const) {
  test(`forwards browser errors without an exception object (${mode})`, async ({
    page,
  }) => {
    await page.goto('/tests/standalone-print-preview.html')
    const result = await page.locator('#preview').evaluate(
      async (host, { entry, mode }) => {
        const { createDesigner }: BrowserSdk = await import(entry)
        const studio = createDesigner({ storage: false })
        const captured: string[] = []
        try {
          await studio.mount({
            el: '#preview',
            mode,
            onError(error) {
              captured.push(String(error))
            },
          })
          const view =
            mode === 'iframe'
              ? host.querySelector('iframe')?.contentWindow
              : window
          if (!view) {
            throw new Error('Missing designer window')
          }
          const message =
            'ResizeObserver loop completed with undelivered notifications.'
          const event = new ErrorEvent('error', {
            cancelable: true,
            message,
          })
          view.dispatchEvent(event)
          await Promise.resolve()

          return {
            captured,
            defaultPrevented: event.defaultPrevented,
          }
        } finally {
          studio.dispose()
        }
      },
      { entry: sdkEntry, mode },
    )

    expect(result).toEqual({
      captured: [
        'Error: ResizeObserver loop completed with undelivered notifications.',
      ],
      defaultPrevented: false,
    })
  })
}

test('keeps element settings select menus styled and clickable in the standalone browser bundle', async ({
  page,
}) => {
  await page.goto('/tests/standalone-print-preview.html')
  await page.evaluate(async (entry) => {
    const { createDesigner }: BrowserSdk = await import(entry)
    const studio = createDesigner({ storage: false })
    await studio.mount({ el: '#preview', mode: 'standalone' })
    const table = studio.page.active.elements.add({ type: 'table' })
    studio.selection.set([table.id])
    await studio.use({
      manifest: {
        apiVersion: '1.0',
        commands: ['element.openSettings'],
        id: 'test:open-settings',
        permissions: ['commands'],
        version: '1.0.0',
      },
      async setup(ctx) {
        await ctx.commands.execute('element.openSettings')
      },
    })
  }, sdkEntry)

  const workspace = page.locator('[data-component="settings-workspace"]')
  await workspace.getByRole('button', { name: '结构与尺寸' }).click()
  await workspace
    .locator('[data-component="table-structure__column-button"]')
    .first()
    .click()
  await workspace.locator('[data-part="open-column"]').click()
  const bodyStyle = workspace.getByRole('group', { name: '表体样式' })
  await bodyStyle.getByText('独立设置', { exact: true }).click()
  await bodyStyle.getByText('边框', { exact: true }).click()
  const borderFields = bodyStyle.locator('[data-component="field-borders"]')
  const borderMode = borderFields
    .locator('[aria-label="边框模式"]')
    .locator('.t-select')
  const outerLineStyle = borderFields
    .locator('[data-part="field-borders__group"]')
    .getByText('线型', { exact: true })
    .locator('xpath=ancestor::*[@data-component="designer-field"][1]')
    .locator('.t-select')
  const previewZoom = workspace.locator(
    '[data-component="settings-workspace__toolbar"] .t-select',
  )

  for (const { control, label } of [
    { control: borderMode, label: '仅外框' },
    { control: outerLineStyle, label: '虚线' },
    { control: previewZoom, label: '80%' },
  ]) {
    await control.click()
    const option = page
      .locator('.t-select-option:visible')
      .filter({ hasText: label })
    await expect(option).toBeVisible()
    await expect(option).toHaveCSS('list-style-type', 'none')
    expect(
      await option.evaluate((element) =>
        Boolean(element.closest('[data-print-studio]')),
      ),
    ).toBe(true)
    await option.click()
    await expect(control.locator('input')).toHaveValue(label)
    await expect(option).toBeHidden()
  }
})

for (const { mode, outcome } of [
  { mode: 'iframe', outcome: 'ready' },
  { mode: 'standalone', outcome: 'ready' },
  { mode: 'iframe', outcome: 'failed' },
] as const) {
  test(`shows the original loading view before requesting the browser runtime (${mode}, ${outcome})`, async ({
    page,
  }) => {
    const runtime = sdkEntry
    let releaseRuntime: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      releaseRuntime = resolve
    })
    let shellWasPainted = false
    await page.route(`**${runtime}`, async (route) => {
      shellWasPainted = await page
        .locator('[data-startup-loading]')
        .evaluate((element) => element.hasAttribute('data-painted'))
      await gate
      if (outcome === 'ready') {
        await route.continue()
      } else {
        await route.abort()
      }
    })
    await page.goto('/tests/standalone-print-preview.html')
    const mounted = page.evaluate(
      async ({ entry, mode }) => {
        const observer = new MutationObserver(() => {
          const shell = document.querySelector('[data-startup-loading]')
          if (shell) {
            observer.disconnect()
            requestAnimationFrame(() => shell.setAttribute('data-painted', ''))
          }
        })
        observer.observe(document.body, { childList: true, subtree: true })
        const { mountDesigner }: BrowserLoader = await import(entry)
        const host = document.querySelector<HTMLElement>('#preview')
        if (!host) {
          throw new Error('Missing preview container')
        }
        try {
          await mountDesigner(host, {
            mode,
            onError: () => host.setAttribute('data-reported', ''),
            startup: {
              onRetry: () => void host.setAttribute('data-retried', ''),
            },
            storage: false,
          })
          return true
        } catch {
          return false
        }
      },
      { entry: loaderEntry, mode },
    )

    const loading = page.locator('[data-startup-loading]')
    try {
      await expect.poll(() => shellWasPainted).toBe(true)
      await expect(loading).toBeVisible()
      await expect(loading).toHaveCSS(
        'position',
        mode === 'standalone' ? 'fixed' : 'absolute',
      )
      await expect(loading).toHaveCSS('background-color', 'rgb(20, 21, 25)')
      await expect(
        loading.getByRole('heading', { name: 'Print Studio' }),
      ).toBeVisible()
      const logo = loading.getByRole('img', { name: 'Print Studio' })
      await expect
        .poll(() =>
          logo.evaluate(
            (img) => img instanceof HTMLImageElement && img.naturalWidth > 0,
          ),
        )
        .toBe(true)
      await expect(logo).toHaveCSS('width', '48px')
      await expect(loading.getByRole('progressbar')).toHaveAttribute(
        'aria-valuenow',
        '10',
      )
      await expect(loading.getByRole('progressbar')).toHaveCSS(
        'background-color',
        'rgb(34, 37, 43)',
      )
      await expect(
        loading.locator('[data-component="startup-loading__progress-bar"]'),
      ).toHaveCSS('background-color', 'rgb(57, 120, 255)')
      await expect(page.locator('#preview iframe')).toHaveCount(0)
    } finally {
      releaseRuntime()
    }

    expect(await mounted).toBe(outcome === 'ready')
    if (outcome === 'ready') {
      await expect(loading).toHaveCount(0)
      const workspace =
        mode === 'iframe'
          ? page.frameLocator('#preview iframe')
          : page.locator('#preview')
      await expect(workspace.locator('[data-designer-shell]')).toBeVisible()
    } else {
      await expect(page.locator('#preview')).toHaveAttribute(
        'data-reported',
        '',
      )
      await expect(loading).toContainText('加载失败')
      await loading.getByRole('button', { name: '重试' }).click()
      await expect(page.locator('#preview')).toHaveAttribute('data-retried', '')
    }
  })
}

test('shares container ownership with the SDK and preserves an existing facade', async ({
  page,
}) => {
  await page.goto('/tests/standalone-print-preview.html')
  const result = await page.locator('#preview').evaluate(
    async (host, { loaderEntry, sdkEntry }) => {
      if (!(host instanceof HTMLElement)) {
        throw new Error('Missing preview container')
      }
      const { mountDesigner }: BrowserLoader = await import(loaderEntry)
      const { attachDesigner, createDesigner }: BrowserSdk = await import(
        sdkEntry
      )
      const studio = createDesigner({ storage: false })
      studio.document.rename('Before mount')
      try {
        const first = mountDesigner(host, { studio })
        const second = mountDesigner(host)
        let sdkRejected = false
        try {
          attachDesigner(host)
        } catch {
          sdkRejected = true
        }
        const [mounted, duplicate] = await Promise.allSettled([first, second])
        if (mounted.status !== 'fulfilled') {
          throw mounted.reason
        }
        const result = {
          duplicate: duplicate.status,
          sameStudio: mounted.value.studio === studio,
          sdkRejected,
          shellCount: host.querySelectorAll('[data-startup-loading]').length,
          title: mounted.value.studio.document.data.name,
        }
        mounted.value.unmount()
        studio.document.rename('After unmount')
        let reentrantRejected = false
        const reentrant = await mountDesigner(host, {
          createDocument() {
            try {
              attachDesigner(host).unmount()
            } catch {
              reentrantRejected = true
            }
            return studio.document.data
          },
        })
        reentrant.unmount()
        return {
          ...result,
          reentrantRejected,
          titleAfterUnmount: studio.document.data.name,
        }
      } finally {
        studio.dispose()
      }
    },
    { loaderEntry, sdkEntry },
  )
  expect(result).toEqual({
    duplicate: 'rejected',
    reentrantRejected: true,
    sameStudio: true,
    sdkRejected: true,
    shellCount: 0,
    title: 'Before mount',
    titleAfterUnmount: 'After unmount',
  })
})

test('reports a rejected custom retry and replaces the failed shell on remount', async ({
  page,
}) => {
  const uncaught: string[] = []
  page.on('pageerror', (error) => uncaught.push(error.message))
  await page.goto('/tests/standalone-print-preview.html')
  const host = page.locator('#preview')
  await host.evaluate(async (element, entry) => {
    if (!(element instanceof HTMLElement)) {
      throw new Error('Missing preview container')
    }
    const { mountDesigner }: BrowserLoader = await import(entry)
    let retryCount = 0
    try {
      await mountDesigner(element, {
        onError(error) {
          element.dataset.error = (error as Error).message
          element.dataset.reportCount = String(
            Number(element.dataset.reportCount ?? 0) + 1,
          )
        },
        setup() {
          throw new Error('Setup failed')
        },
        startup: {
          async onRetry() {
            retryCount++
            if (retryCount === 1) {
              throw new Error('Retry failed')
            }
            await mountDesigner(element)
          },
        },
      })
    } catch (error) {
      element.dataset.rejection = (error as Error).message
    }
  }, loaderEntry)
  const retry = host.getByRole('button', { name: '重试' })
  await expect(host).toHaveAttribute('data-rejection', 'Setup failed')
  await expect(host).toHaveAttribute('data-report-count', '1')
  await retry.click()
  await expect(host).toHaveAttribute('data-error', 'Retry failed')
  await expect(host).toHaveAttribute('data-report-count', '2')
  await expect(retry).toBeEnabled()
  await retry.click()
  await expect(host.locator('[data-startup-loading]')).toHaveCount(0)
  await expect(
    host.frameLocator('iframe').locator('[data-designer-shell]'),
  ).toBeVisible()
  expect(uncaught).toEqual([])
})

for (const method of ['signal', 'detach', 'shadow-detach'] as const) {
  test(`cancels cold startup before the runtime responds (${method})`, async ({
    page,
  }) => {
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route(`**${sdkEntry}`, async (route) => {
      await page.locator('#preview').dispatchEvent('cancel-startup')
      await gate
      await route.continue()
    })
    await page.goto('/tests/standalone-print-preview.html')
    const result = await page
      .locator('#preview')
      .evaluate(
        async (host, { entry, method }) => {
          if (!(host instanceof HTMLElement)) {
            throw new Error('Missing preview container')
          }
          const { mountDesigner }: BrowserLoader = await import(entry)
          const controller = new AbortController()
          let target = host
          if (method === 'shadow-detach') {
            const shadow = host.attachShadow({ mode: 'open' })
            target = document.createElement('div')
            shadow.append(target)
          }
          host.addEventListener(
            'cancel-startup',
            () => {
              if (method === 'signal') {
                controller.abort()
              } else {
                target.remove()
              }
            },
            { once: true },
          )
          try {
            await mountDesigner(target, {
              mode: 'standalone',
              onError() {
                document.body.dataset.reported = ''
              },
              setup() {
                document.body.dataset.setup = ''
              },
              signal: controller.signal,
            })
            return 'mounted'
          } catch (error) {
            return (error as Error).name
          }
        },
        { entry: loaderEntry, method },
      )
      .finally(release)
    expect(result).toBe('AbortError')
    await page.evaluate(async (entry) => {
      await import(entry)
    }, sdkEntry)
    await expect(
      page.locator(
        '[data-startup-loading], [data-designer-shell], [data-setup], [data-reported]',
      ),
    ).toHaveCount(0)
  })
}

test('cleans up a view when aborted during asynchronous setup', async ({
  page,
}) => {
  await page.goto('/tests/standalone-print-preview.html')
  const result = await page
    .locator('#preview')
    .evaluate(async (host, entry) => {
      if (!(host instanceof HTMLElement)) {
        throw new Error('Missing preview container')
      }
      const { mountDesigner }: BrowserLoader = await import(entry)
      const controller = new AbortController()
      let finishSetup: () => void = () => {}
      const setup = new Promise<void>((resolve) => {
        finishSetup = resolve
      })
      let outcome: string
      try {
        await mountDesigner(host, {
          setup() {
            controller.abort()
            return setup
          },
          signal: controller.signal,
        })
        outcome = 'mounted'
      } catch (error) {
        outcome = (error as Error).name
      } finally {
        finishSetup()
      }
      const cleaned = host.childElementCount === 0
      const next = await mountDesigner(host)
      next.unmount()
      return { cleaned, outcome }
    }, loaderEntry)
  expect(result).toEqual({ cleaned: true, outcome: 'AbortError' })
})

test('clears the retained failure view when the host aborts', async ({
  page,
}) => {
  await page.goto('/tests/standalone-print-preview.html')
  const result = await page
    .locator('#preview')
    .evaluate(async (host, entry) => {
      if (!(host instanceof HTMLElement)) {
        throw new Error('Missing preview container')
      }
      const { mountDesigner }: BrowserLoader = await import(entry)
      const controller = new AbortController()
      let failed = false
      try {
        await mountDesigner(host, {
          setup() {
            throw new Error('Setup failed')
          },
          signal: controller.signal,
        })
      } catch {
        failed = host.querySelector('[data-startup-loading]') !== null
      }
      controller.abort()
      return { failed, remaining: host.childElementCount }
    }, loaderEntry)
  expect(result).toEqual({ failed: true, remaining: 0 })
})

for (const format of ['es', 'iife'] as const) {
  test(`uses the standalone browser ${format} printer without loading more scripts`, async ({
    page,
  }) => {
    await page.goto('/tests/standalone-print-preview.html')
    const scripts: string[] = []
    page.on('request', (request) => {
      if (request.resourceType() === 'script') {
        scripts.push(new URL(request.url()).pathname)
      }
    })
    const entry = `/print-studio.printer.${format}.js`
    if (format === 'iife') {
      await page.addScriptTag({ url: entry })
    }

    const result = await page.evaluate(
      async ({ entry, format }) => {
        const sdk: BrowserPrinter | undefined =
          format === 'es' ? await import(entry) : window.PrintStudioPrinter
        const container = document.querySelector<HTMLElement>('#preview')
        if (!sdk || !container) {
          throw new Error('Missing printer or preview container')
        }
        const printer = sdk.createPrinter()
        let printed = false
        function interceptPrint(event: Event): void {
          const frame = event.target
          if (!(frame instanceof HTMLIFrameElement) || !frame.srcdoc) {
            return
          }
          const view = frame.contentWindow
          if (view) {
            view.print = () => {
              printed = Boolean(
                view.document.querySelector('[data-print-page]'),
              )
              view.dispatchEvent(new Event('afterprint'))
            }
          }
        }
        try {
          const { document: template } = printer.document.normalize({
            name: 'Standalone printer',
            pages: [{ height: 80, width: 100 }],
            version: '1.0',
          })
          const preview = await printer.preview(template, {}, { container })
          const previewed = Boolean(
            preview.element.contentDocument?.querySelector('[data-print-page]'),
          )
          preview.close()
          container.addEventListener('load', interceptPrint, true)
          await printer.print(template, {}, { container })
          const { html } = await printer.toHTML(template, {})
          const { blob } = await printer.toPDF(template, {})
          return {
            hasDesigner: 'createDesigner' in sdk,
            html,
            pdfHeader: await blob.slice(0, 5).text(),
            previewed,
            printed,
          }
        } finally {
          container.removeEventListener('load', interceptPrint, true)
          printer.dispose()
        }
      },
      { entry, format },
    )

    expect(result).toMatchObject({
      hasDesigner: false,
      html: expect.stringContaining('<section data-print-page'),
      pdfHeader: '%PDF-',
      previewed: true,
      printed: true,
    })
    expect(scripts).toEqual([entry])
    await expect(page.locator('[data-startup-loading]')).toHaveCount(0)
  })

  test(`mounts the designer and renders with the browser ${format} build`, async ({
    page,
  }) => {
    await page.route(
      '**/tests/standalone-print-preview.html',
      async (route) => {
        const response = await route.fetch()
        await route.fulfill({
          headers: {
            ...response.headers(),
            'content-security-policy': "worker-src 'none'",
          },
          response,
        })
      },
    )
    await page.goto('/tests/standalone-print-preview.html')
    await page.addStyleTag({ url: '/print-studio.css' })
    const entry = `/print-studio.${format}.js`
    if (format === 'iife') {
      await page.route('**/logo.png', (route) => route.abort())
      await page.addScriptTag({ url: entry })
    }

    const result = await page.evaluate(
      async ({ entry, format }) => {
        const sdk: BrowserSdk | undefined =
          format === 'es' ? await import(entry) : window.PrintStudio
        if (!sdk) {
          throw new Error('Missing PrintStudio global')
        }

        const studio = sdk.createDesigner({ storage: false })
        try {
          const ready = studio.mount({ el: '#preview' })
          const logo = document.querySelector<HTMLImageElement>(
            '[data-startup-loading] img',
          )
          await Promise.all([ready, logo?.decode()])
          const shell = document
            .querySelector<HTMLIFrameElement>('#preview iframe')
            ?.contentDocument?.querySelector('[data-designer-shell]')
          const printer = sdk.createPrinter()
          try {
            const output = await printer.toHTML(studio.document.data, {})
            return {
              html: output.html,
              logoLoaded: Boolean(logo?.naturalWidth),
              mounted: Boolean(shell),
            }
          } finally {
            printer.dispose()
          }
        } finally {
          studio.dispose()
        }
      },
      { entry, format },
    )

    expect(result.mounted).toBe(true)
    expect(result.logoLoaded).toBe(true)
    expect(result.html).toContain('<section data-print-page')
  })
}
