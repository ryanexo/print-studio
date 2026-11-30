// @vitest-environment jsdom
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { startPointerDrag } from '../../core/pointer-drag'
import { registerBuiltinElements } from '../../elements'
import { getEditorContext } from '../context/editor-context'
import { bindStoreEvents } from '../events/store-event-bindings'
import { beginCreateDrag } from '../interactions/create'
import { beginGuideDrag } from '../interactions/guides'
import { beginMarqueeDrag } from '../interactions/marquee'
import { beginMoveDrag } from '../interactions/move'
import { beginPointDrag } from '../interactions/point'
import { beginResizeDrag, beginRotateDrag } from '../interactions/transform'
import { useEditorStore } from '../stores/editor-store'

vi.mock('../../core/pointer-drag', () => {
  return { startPointerDrag: vi.fn() }
})

vi.mock('../services/stage-service', () => {
  return {
    getStageService() {
      return {
        contentMmFromClient(clientX: number, clientY: number) {
          return { x: clientX, y: clientY }
        },
      }
    },
  }
})

const piniaInstances: ReturnType<typeof createPinia>[] = []
const disposers: (() => void)[] = []

beforeEach(() => {
  localStorage.clear()
  registerBuiltinElements()
  vi.clearAllMocks()
})

afterEach(() => {
  for (const dispose of disposers.splice(0).reverse()) {
    dispose()
  }
  for (const pinia of piniaInstances.splice(0)) {
    disposePinia(pinia)
  }
})

function createStore() {
  const pinia = createPinia()
  piniaInstances.push(pinia)
  setActivePinia(pinia)
  const store = useEditorStore()
  store.document.create()
  store.history.reset()
  store.view.updateSettings({
    snapToElements: false,
    snapToGrid: false,
    snapToGuides: false,
    snapToMargins: false,
  })
  return store
}

describe('interaction store injection', () => {
  it.each(['create', 'move', 'point', 'resize', 'rotate', 'marquee', 'guide'])(
    'keeps %s scoped to the caller after switching active Pinia',
    (interaction) => {
      const store = createStore()
      const page = store.page.active
      const node = store.element.add(
        interaction === 'point' ? 'line' : 'rect',
        {
          height: 10,
          width: 20,
          x: 10,
          y: 10,
        },
      )
      const guide = store.guide.add(page.id, 'horizontal', 10)
      const layout = store.view.getLayout(page.id)
      if (!node || !guide || !layout) {
        throw new Error('Missing interaction fixture')
      }
      store.selection.set([node.id])
      store.history.reset()
      const original = JSON.stringify(store.document.data)
      const other = createStore()
      const otherOriginal = JSON.stringify(other.document.data)
      const onEvent = vi.fn()
      const events = getEditorContext().events
      disposers.push(bindStoreEvents(store, events), events.on('*', onEvent))
      const event = {
        clientX: layout.x,
        clientY: layout.y,
        currentTarget: document.createElement('div'),
        pointerId: 1,
        shiftKey: false,
      } as unknown as PointerEvent

      switch (interaction) {
        case 'create':
          beginCreateDrag(store, event, 'rect', page, getEditorContext())
          break
        case 'guide':
          beginGuideDrag(store, event, page, guide)
          break
        case 'marquee':
          beginMarqueeDrag(store, event, page)
          break
        case 'move':
          beginMoveDrag(store, event, node.id, page)
          break
        case 'point':
          beginPointDrag(store, event, node.id, 1, page)
          break
        case 'resize':
          beginResizeDrag(store, event, 'se', page)
          break
        case 'rotate':
          beginRotateDrag(store, event, node.id, page)
          break
      }

      expect(startPointerDrag).toHaveBeenCalledOnce()
      const options = vi.mocked(startPointerDrag).mock.calls[0][0]
      const session = {
        event: {
          clientX: layout.x + 50,
          clientY: layout.y + 50,
          shiftKey: false,
        } as PointerEvent,
        lastPoint: { x: layout.x + 50, y: layout.y + 50 },
        startPoint: options.startPoint,
      }
      options.onMove?.(session)
      options.onEnd?.(session, true)

      expect(JSON.stringify(other.document.data)).toBe(otherOriginal)
      expect(other.selection.ids).toEqual([])
      expect(other.history.canUndo).toBe(false)
      if (interaction === 'marquee') {
        expect(store.selection.ids).toEqual([node.id])
        expect(onEvent).toHaveBeenCalledWith(
          'action:selection.set',
          expect.anything(),
        )
      } else {
        expect(JSON.stringify(store.document.data)).not.toBe(original)
        expect(store.history.canUndo).toBe(true)
        expect(onEvent).toHaveBeenCalledWith(
          'history:pushed',
          expect.anything(),
        )
      }
    },
  )
})
