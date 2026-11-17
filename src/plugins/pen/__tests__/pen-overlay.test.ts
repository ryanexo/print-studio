// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { markRaw, nextTick } from 'vue'

import type { PluginContext } from '@/designer/plugins/plugin-context'

import { createEditorRuntime } from '@/designer/context/editor-runtime'

import { PEN_TOOL_ID } from '../element'
import PenOverlay from '../pen-overlay.vue'

describe('pen overlay subscriptions', () => {
  it('reads page snapshots only while creating or editing a pen path', async () => {
    const runtime = createEditorRuntime()
    let context: PluginContext | undefined
    runtime.use({
      manifest: {
        apiVersion: '1.0',
        id: 'test:pen-overlay',
        permissions: ['canvas'],
        version: '1.0.0',
      },
      setup(api) {
        context = api
      },
    })
    if (!context) {
      throw new Error('Missing plugin context')
    }
    const canvas = context.canvas
    const pages = vi.fn(() => canvas.pages)
    const observedContext: PluginContext = markRaw(
      Object.create(context, {
        canvas: {
          value: Object.create(canvas, { pages: { get: pages } }),
        },
      }),
    )
    const wrapper = mount(PenOverlay, {
      global: { stubs: { PenEditSurface: true, PenSurface: true } },
      props: { context: observedContext },
    })
    try {
      const store = runtime.store()
      const node = store.element.add('text')
      if (!node) {
        throw new Error('Missing text fixture')
      }
      store.selection.set([node.id])
      await nextTick()
      expect(pages).not.toHaveBeenCalled()
      store.element.update(node.id, { x: 20 }, { transient: true })
      await nextTick()
      expect(pages).not.toHaveBeenCalled()

      store.view.setTool(PEN_TOOL_ID)
      await nextTick()
      expect(pages).toHaveBeenCalled()
      store.view.setTool('select')
      await nextTick()
      pages.mockClear()
      store.element.update(node.id, { x: 30 }, { transient: true })
      await nextTick()
      expect(pages).not.toHaveBeenCalled()
    } finally {
      wrapper.unmount()
      runtime.dispose?.()
    }
  })
})
