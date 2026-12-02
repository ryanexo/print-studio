import { expect, test } from '@playwright/test'

type BrowserSdk = typeof import('@printstack/print-studio')

declare global {
  interface Window {
    PrintStudio?: BrowserSdk
  }
}

for (const format of ['es', 'iife'] as const) {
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
          await studio.mount({ el: '#preview' })
          const shell = document
            .querySelector<HTMLIFrameElement>('#preview iframe')
            ?.contentDocument?.querySelector('[data-designer-shell]')
          const printer = sdk.createPrinter()
          try {
            const output = await printer.toHTML(studio.document.data, {})
            return {
              html: output.html,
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
    expect(result.html).toContain('<section data-print-page')
  })
}
