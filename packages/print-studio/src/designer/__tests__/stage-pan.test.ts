import { mount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

import { getEventBus } from '../../core/events'
// @vitest-environment jsdom
import { registerBuiltinElements } from '../../elements'
import CanvasStage from '../components/stage/canvas-stage.vue'
import { useEditorStore } from '../stores/editor-store'

registerBuiltinElements()

let pinia: ReturnType<typeof createPinia>
const disposers: (() => void)[] = []

beforeEach(() => {
  localStorage.clear()
  pinia = createPinia()
  setActivePinia(pinia)
  useEditorStore().document.create()
  useEditorStore().view.setTool('hand')
})

afterEach(() => {
  for (const dispose of disposers.splice(0).reverse()) {
    dispose()
  }
  disposePinia(pinia)
})

function dispatchPointer(
  target: EventTarget,
  type: string,
  pointerId: number,
  clientX = 0,
  clientY = 0,
): void {
  const event = new MouseEvent(type, { bubbles: true, clientX, clientY })
  Object.defineProperty(event, 'pointerId', { value: pointerId })
  target.dispatchEvent(event)
}

function mountStage() {
  const wrapper = mount(CanvasStage, {
    global: { stubs: { Icon: true, PageView: true, Ruler: true } },
  })
  disposers.push(() => wrapper.unmount())
  return wrapper
}

describe('stage panning', () => {
  it('uses the shared drag events and finishes cancelled gestures', async () => {
    const wrapper = mountStage()
    const onEvent = vi.fn()
    disposers.push(getEventBus().on('*', onEvent))
    const surface = wrapper.find('.overflow-auto')
    const element = surface.element as HTMLElement
    element.scrollLeft = 100
    element.scrollTop = 100

    dispatchPointer(element, 'pointerdown', 1, 10, 10)
    dispatchPointer(window, 'pointermove', 1, 30, 20)
    await nextTick()
    expect(element.scrollLeft).toBe(80)
    expect(element.scrollTop).toBe(90)
    expect(surface.classes()).toContain('cursor-grabbing')

    dispatchPointer(window, 'pointercancel', 1)
    dispatchPointer(window, 'pointermove', 1, 50, 40)
    await nextTick()
    expect(element.scrollLeft).toBe(80)
    expect(surface.classes()).not.toContain('cursor-grabbing')
    expect(onEvent).toHaveBeenCalledWith('drag:start', { tag: 'pan' })
    expect(onEvent).toHaveBeenCalledWith('drag:end', {
      moved: true,
      tag: 'pan',
    })
  })

  it('releases an active pan when the stage unmounts', () => {
    const wrapper = mountStage()
    const element = wrapper.find('.overflow-auto').element as HTMLElement
    element.scrollLeft = 100

    dispatchPointer(element, 'pointerdown', 1, 10, 10)
    dispatchPointer(window, 'pointermove', 1, 30, 10)
    expect(element.scrollLeft).toBe(80)

    wrapper.unmount()
    dispatchPointer(window, 'pointermove', 1, 60, 10)
    dispatchPointer(window, 'pointerup', 1)
    expect(element.scrollLeft).toBe(80)
  })
})
