import { computed } from 'vue'

import type { DesignerSnapshot } from '@/designer-types'

import type { EditorContext } from '../context/editor-context'
import type { FacadeAccess } from './entities'

export function createStateFacade(ctx: EditorContext, access: FacadeAccess) {
  const store = access.store()
  const disposers = new Set<() => void>()
  const snapshot = computed<DesignerSnapshot>(() => {
    return Object.freeze({
      activePageId: store.page.active?.id,
      canRedo: store.history.canRedo,
      canUndo: store.history.canUndo,
      dirty: store.document.dirty,
      selectionIds: Object.freeze([...store.selection.ids]),
    })
  })

  return {
    dispose() {
      for (const dispose of disposers) {
        dispose()
      }
      disposers.clear()
    },
    state: {
      getSnapshot(): DesignerSnapshot {
        access.store()

        return snapshot.value
      },
      subscribe(listener: () => void): () => void {
        access.store()

        const unsubscribe = ctx.events.on('state:changed', () => {
          try {
            listener()
          } catch (error) {
            void ctx.errors.capture(error, { source: 'studio.state' })
          }
        })
        disposers.add(unsubscribe)

        return () => {
          unsubscribe()
          disposers.delete(unsubscribe)
        }
      },
    },
  }
}
