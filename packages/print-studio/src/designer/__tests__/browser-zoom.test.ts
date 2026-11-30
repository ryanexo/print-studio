import { shallowMount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'

// @vitest-environment jsdom
import { registerBuiltinElements } from '../../elements'
import DesignerShell from '../components/designer-shell.vue'
import { useEditorStore } from '../stores/editor-store'

registerBuiltinElements()

let pinia: ReturnType<typeof createPinia>
const disposers: (() => void)[] = []

beforeEach(() => {
  localStorage.clear()
  pinia = createPinia()
  setActivePinia(pinia)
  useEditorStore().document.create()
})

afterEach(() => {
  for (const dispose of disposers.splice(0).reverse()) {
    dispose()
  }
  disposePinia(pinia)
})

describe('designer browser zoom prevention', () => {
  it.each(['ctrlKey', 'metaKey'] as const)(
    'prevents %s wheel globally while preserving canvas zoom and normal scrolling',
    async (modifier) => {
      const wrapper = shallowMount(DesignerShell, {
        attachTo: document.body,
        global: {
          stubs: { CanvasStage: false, ErrorBoundary: false },
        },
      })
      disposers.push(() => wrapper.unmount())
      await nextTick()
      const store = useEditorStore()
      const initialZoom = store.view.zoom
      const outside = document.createElement('div')
      document.body.append(outside)
      disposers.push(() => outside.remove())
      outside.addEventListener('wheel', (event) => event.stopPropagation())

      for (const target of [outside, wrapper.element]) {
        const event = new WheelEvent('wheel', {
          bubbles: true,
          cancelable: true,
          deltaY: -100,
          [modifier]: true,
        })
        target.dispatchEvent(event)
        expect(event.defaultPrevented).toBe(true)
        expect(store.view.zoom).toBe(initialZoom)
      }

      const canvas = wrapper.get('.overflow-auto').element
      const zoomEvent = new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        deltaY: -100,
        [modifier]: true,
      })
      canvas.dispatchEvent(zoomEvent)
      expect(zoomEvent.defaultPrevented).toBe(true)
      expect(store.view.zoom).toBeGreaterThan(initialZoom)
      const normalWheel = new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        deltaY: 100,
      })
      canvas.dispatchEvent(normalWheel)
      expect(normalWheel.defaultPrevented).toBe(false)
      await nextTick()

      wrapper.unmount()
      const afterUnmount = new WheelEvent('wheel', {
        cancelable: true,
        [modifier]: true,
      })
      window.dispatchEvent(afterUnmount)
      expect(afterUnmount.defaultPrevented).toBe(false)
    },
  )
})
