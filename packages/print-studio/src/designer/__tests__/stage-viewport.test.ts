// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

import { registerBuiltinElements } from '../../elements'
import InfoBar from '../components/panels/info-bar.vue'
import CanvasStage from '../components/stage/canvas-stage.vue'
import {
  createEditorContext,
  EditorContextKey,
} from '../context/editor-context'
import { getStageService } from '../services/stage-service'

registerBuiltinElements()

const disposers: (() => void)[] = []

afterEach(() => {
  for (const dispose of disposers.splice(0).reverse()) {
    dispose()
  }
})

describe('stage actual size', () => {
  it('preserves zoom on undo and redo but fits when entering a template', async () => {
    const ctx = createEditorContext({ persistPreferences: false })
    disposers.push(() => ctx.dispose?.())
    const store = ctx.store()
    const template = store.template.create()
    const options = {
      global: {
        provide: { [EditorContextKey as symbol]: ctx },
        stubs: {
          Icon: true,
          PageView: true,
          Ruler: true,
          TemplateEditingBanner: true,
        },
      },
    }
    const stage = mount(CanvasStage, options)
    disposers.push(() => stage.unmount())
    const element = getStageService(store).getScrollElement()
    if (!element) {
      throw new Error('Missing stage scroll element')
    }
    Object.defineProperties(element, {
      clientHeight: { value: 600 },
      clientWidth: { value: 800 },
    })
    await nextTick()

    store.view.setZoom(1.75)
    store.element.add('rect')
    store.history.undo()
    await nextTick()
    expect(store.view.zoom).toBe(1.75)

    store.navigation.enterTemplate(template.id)
    await nextTick()
    expect(store.view.zoom).toBeLessThan(1.75)

    store.template.update(template.id, { facingPages: true })
    await nextTick()
    store.view.setZoom(1.75)
    store.history.undo()
    await nextTick()
    expect(store.scope.id).toBe(template.id)
    expect(store.template.editingTemplate?.facingPages).not.toBe(true)
    expect(store.view.zoom).toBe(1.75)

    store.history.redo()
    await nextTick()
    expect(store.template.editingTemplate?.facingPages).toBe(true)
    expect(store.view.zoom).toBe(1.75)
  })

  it.each([0.2, 1, 2])(
    'centers the active page after resetting zoom from %s through the info bar',
    async (zoom) => {
      const ctx = createEditorContext({ persistPreferences: false })
      disposers.push(() => ctx.dispose?.())
      const store = ctx.store()
      store.page.add(210, 297)
      const page = store.page.active
      const layout = store.view.getLayout(page.id)
      if (!layout) {
        throw new Error('Missing page layout')
      }
      const options = {
        global: {
          provide: { [EditorContextKey as symbol]: ctx },
          stubs: { Icon: true, PageView: true, Ruler: true },
        },
      }
      const stage = mount(CanvasStage, options)
      const info = mount(InfoBar, options)
      disposers.push(
        () => stage.unmount(),
        () => info.unmount(),
      )
      const element = getStageService(store).getScrollElement()
      if (!element) {
        throw new Error('Missing stage scroll element')
      }
      Object.defineProperties(element, {
        clientHeight: { value: 600 },
        clientWidth: { value: 800 },
      })
      const scrollTo = vi.fn()
      element.scrollTo = scrollTo
      store.view.setZoom(zoom)
      element.scrollLeft = 100
      element.scrollTop = 200
      const documentBefore = JSON.stringify(store.document.data)
      await nextTick()

      await info.get('button#zoom-actual').trigger('click')
      await nextTick()

      expect(store.view.zoom).toBe(1)
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({
        behavior: 'instant',
        left: (layout.x + page.width / 2) * store.view.pxPerMm + 20 - 400,
        top: (layout.y + page.height / 2) * store.view.pxPerMm + 20 - 300,
      })
      expect(JSON.stringify(store.document.data)).toBe(documentBefore)
    },
  )
})
