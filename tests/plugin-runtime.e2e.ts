import { expect, test } from '@playwright/test'

test('isolates an untrusted plugin and revokes its commands on unload', async ({
  page,
}) => {
  await page.route('**/plugin-fixture.mjs', (route) =>
    route.fulfill({
      body: `export default async function(api) {
      let blocked = false;
      try {
        void parent.__designer;
      } catch {
        blocked = true;
      }
      await api.commands.register({
        id: 'sandbox.check',
        title: 'Check sandbox',
        async run() {
          const document = await api.document.getDocument();
          return { blocked, name: document.name, hasStore: 'store' in api };
        }
      });
    }`,
      contentType: 'text/javascript',
      headers: { 'Access-Control-Allow-Origin': '*' },
    }),
  )
  await page.goto('/')
  await expect(page.locator('[data-designer-shell]')).toBeVisible()
  const result = await page.evaluate(async () => {
    const { createSandboxedPlugin } =
      await import('/src/designer/plugins/sandbox-plugin.ts')
    const ctx = (
      window as unknown as {
        __designer: import('../src/designer/context/editor-context').EditorContext
      }
    ).__designer
    const events: string[] = []
    const log = ctx.events.on('*', console.log)
    const off = ctx.events.on('plugin:state-changed', ({ name, status }) => {
      if (name === 'test:sandbox') {
        events.push(status)
      }
    })
    const plugin = createSandboxedPlugin({
      manifest: {
        apiVersion: '1.0',
        id: 'test:sandbox',
        permissions: ['commands', 'document:read'],
        version: '1.0.0',
      },
      url: '/plugin-fixture.mjs',
    })
    try {
      await ctx.use(plugin)
      const check = await ctx.commands.invoke('sandbox.check')
      ctx.plugins.uninstall('test:sandbox')
      return { check, events, removed: !ctx.commands.has('sandbox.check') }
    } finally {
      ctx.plugins.dispose('test:sandbox')
      off()
      log()
    }
  })
  expect(result.check).toMatchObject({ blocked: true, hasStore: false })
  expect(result.events).toEqual([
    'installed',
    'enabling',
    'enabled',
    'disabling',
    'disabled',
  ])
  expect(result.removed).toBe(true)
  await expect(page.locator('iframe[sandbox="allow-scripts"]')).toHaveCount(0)
})

test('preserves a one-line SaaS installation across mounting and unmounting', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.locator('[data-designer-shell]')).toBeVisible()
  const result = await page.evaluate(async () => {
    const { createDesigner } = await import('/src/create-designer.ts')
    const { createSaasClient } = await import('/src/plugins/saas/index.ts')
    const { getDesignerContext } =
      await import('/src/designer/facade/bindings.ts')
    const studio = createDesigner()
    const saves: number[] = []
    const saas = createSaasClient({
      api: {
        getPreferences: async () => {
          return {}
        },
        getWorkspace: async () => null,
        saveWorkspace: async (revision) => {
          saves.push(revision)
          return { revision: revision + 1, updatedAt: 1 }
        },
      },
    })
    const container = document.createElement('div')
    container.style.cssText = 'height:640px;width:1024px'
    document.body.appendChild(container)
    try {
      await studio.use(saas)
      const context = getDesignerContext(studio)
      const original = context.commands.get('file.save')
      await studio.mount({ el: container })
      const preserved = context.commands.get('file.save') === original
      studio.document.rename('One-line SaaS')
      await context.commands.execute('file.save')
      studio.unmount()
      return {
        preserved,
        saves,
        status: studio.plugins.status('saas:services'),
      }
    } finally {
      studio.dispose()
      container.remove()
    }
  })
  expect(result).toEqual({ preserved: true, saves: [0, 1], status: 'enabled' })
})
