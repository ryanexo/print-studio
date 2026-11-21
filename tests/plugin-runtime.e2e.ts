import { expect, test } from '@playwright/test'

test('keeps element tools and previews scoped to their providers', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.locator('[data-designer-shell]')).toBeVisible()
  const result = await page.evaluate(async () => {
    const { rectElement } =
      await import('/@sdk/elements/definitions/rect-element.ts')
    const ctx = window.__designer
    const eventNames: string[] = []
    const log = ctx.events.on('*', console.log)
    const off = ctx.events.on('*', (name) => {
      eventNames.push(name)
    })
    const nextFrame = () =>
      new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    const type = 'test:browser-element'
    const id = `tool.use.element:${type}`
    let finishDrag: (() => void) | undefined
    try {
      const manifest = {
        apiVersion: '1.0' as const,
        permissions: ['canvas', 'document:write'] as (
          'canvas' | 'document:write'
        )[],
        version: '1.0.0',
      }
      ctx.use({
        manifest: { ...manifest, id: 'test:browser-tool-owner' },
        setup(api) {
          api.canvas.registerElement({
            ...rectElement,
            toolEnabled: false,
            type,
          })
        },
      })
      ctx.use({
        manifest: { ...manifest, id: 'test:browser-tool-enabler' },
        setup(api) {
          api.canvas.registerElementTool(type)
        },
      })
      ctx.use({
        manifest: {
          apiVersion: '1.0',
          id: 'test:browser-override',
          permissions: ['canvas', 'commands'],
          version: '1.0.0',
        },
        setup(api) {
          api.commands.register({
            id,
            run(context) {
              context.canvas.setTool(`element:${type}`)
            },
            title: 'Browser override',
          })
        },
      })
      ctx.store().view.setTool(`element:${type}`)
      await nextFrame()
      ctx.plugins.dispose('test:browser-tool-enabler')
      await nextFrame()
      const tool = {
        active: ctx.store().view.activeTool,
        command: ctx.commands.get(id)?.title,
        creatable: ctx.elements
          .listCreatable()
          .some((item) => item.type === type),
      }

      ctx.plugins.dispose('test:browser-tool-owner')
      ctx.use({
        manifest: { ...manifest, id: 'test:browser-element-owner' },
        setup(api) {
          api.canvas.registerElement({ ...rectElement, type })
        },
      })
      ctx.use({
        manifest: { ...manifest, id: 'test:browser-preview-owner' },
        setup(api) {
          api.canvas.registerElementPreview(type, {})
        },
      })
      const hadPreview = ctx.elements.get(type)?.previewComponent !== undefined
      ctx.plugins.dispose('test:browser-element-owner')
      const removed = ctx.elements.get(type) === undefined
      ctx.plugins.dispose('test:browser-preview-owner')
      await nextFrame()

      ctx.use({
        manifest: { ...manifest, id: 'test:browser-drag-owner' },
        setup(api) {
          api.canvas.registerElement({
            ...rectElement,
            toolEnabled: false,
            type,
          })
          api.canvas.registerElementTool(type)
        },
      })
      ctx.store().view.setTool(`element:${type}`)
      const surface = document.querySelector<HTMLElement>('[data-page-surface]')
      if (!surface) {
        throw new Error('Missing page surface')
      }
      const pointerId = 20
      const bounds = surface.getBoundingClientRect()
      const point = {
        x: bounds.left + bounds.width / 2,
        y: bounds.top + bounds.height / 2,
      }
      finishDrag = () => {
        window.dispatchEvent(new PointerEvent('pointercancel', { pointerId }))
      }
      surface.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          button: 0,
          clientX: point.x,
          clientY: point.y,
          pointerId,
        }),
      )
      window.dispatchEvent(
        new PointerEvent('pointermove', {
          clientX: point.x + 40,
          clientY: point.y + 40,
          pointerId,
        }),
      )
      await nextFrame()
      await nextFrame()
      const draftStarted = ctx.store().element.draftElement?.type === type
      const dragEndCount = eventNames.filter(
        (name) => name === 'drag:end',
      ).length
      ctx.plugins.dispose('test:browser-drag-owner')
      const draftCancelled = ctx.store().element.draftElement === null
      const dragEnded =
        eventNames.filter((name) => name === 'drag:end').length ===
        dragEndCount + 1
      window.dispatchEvent(new PointerEvent('pointerup', { pointerId }))
      finishDrag = undefined
      await nextFrame()
      const drag = {
        active: ctx.store().view.activeTool,
        draftCancelled,
        draftStarted,
        dragEnded,
        hasDraft: ctx.store().element.draftElement !== null,
        retained: ctx
          .store()
          .scope.pages.some((page) =>
            page.elements.some((item) => item.type === type),
          ),
      }
      return { drag, eventNames, hadPreview, removed, tool }
    } finally {
      finishDrag?.()
      ctx.plugins.dispose('test:browser-tool-enabler')
      ctx.plugins.dispose('test:browser-tool-owner')
      ctx.plugins.dispose('test:browser-drag-owner')
      ctx.plugins.dispose('test:browser-preview-owner')
      ctx.plugins.dispose('test:browser-element-owner')
      ctx.plugins.dispose('test:browser-override')
      off()
      log()
    }
  })
  expect(result.tool).toEqual({
    active: 'select',
    command: 'Browser override',
    creatable: false,
  })
  expect(result.hadPreview).toBe(true)
  expect(result.removed).toBe(true)
  expect(result.drag).toEqual({
    active: 'select',
    draftCancelled: true,
    draftStarted: true,
    dragEnded: true,
    hasDraft: false,
    retained: false,
  })
  expect(result.eventNames).toContain('elements:changed')
  expect(result.eventNames).toContain('tool:changed')
  expect(result.eventNames).toContain('plugin:state-changed')
})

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
      await import('/@sdk/designer/plugins/sandbox-plugin.ts')
    const ctx = (
      window as unknown as {
        __designer: import('../packages/print-studio/src/designer/context/editor-context').EditorContext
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
    const { createDesigner, getDesignerContext } =
      await import('/tests/sdk-context.ts')
    const { createSaasClient } = await import('/@saas/index.ts')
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
