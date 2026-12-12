import { computed } from 'vue'

import type { DesignerSnapshot } from '../../designer-types'
import type { EditorContext } from '../context/editor-context'
import type { FacadeAccess } from './entities'

/**
 * 创建核心状态门面：对应 `Designer` 的 `state` 域，提供 {@link DesignerSnapshot}
 * 只读快照的读取，以及基于 `state:changed` 事件的订阅，用于与外部系统同步状态。
 *
 * @param ctx - 编辑器上下文，提供事件总线。
 * @param access - 门面访问层。
 */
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
      selectionTargetIds: Object.freeze([...store.selection.targetIds]),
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
