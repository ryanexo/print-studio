import { defineStore } from 'pinia'
import { computed, ref, toRefs } from 'vue'

import type {
  DataSource,
  ElementGroup,
  FollowBlock,
  PageNode,
  PageTemplate,
  RepeatGroup,
} from '@/core/types'

import type { createDocumentStore } from './document-store'

const HISTORY_LIMIT = 100
export function createHistoryStore(deps: {
  applyLayout(): void
  document: Pick<ReturnType<typeof createDocumentStore>, 'data'>
  resetSession(): void
}) {
  return defineStore('editor-history', ({ action }) => {
    const { data: document } = toRefs(deps.document)

    const historyStack = ref<string[]>([])

    const historyIndex = ref(-1)
    const previewSessions = ref<{ index: number; stack: string[] }[]>([])
    const temporarySession = ref<null | { index: number; stack: string[] }>(
      null,
    )

    const canUndo = computed(() => historyIndex.value > 0)

    const canRedo = computed(
      () => historyIndex.value < historyStack.value.length - 1,
    )

    function snapshot(): string {
      return JSON.stringify({
        dataSources: document.value.dataSources ?? [],
        elementGroups: document.value.elementGroups ?? [],
        followBlocks: document.value.followBlocks ?? [],
        name: document.value.name,
        pages: document.value.pages,
        repeatGroups: document.value.repeatGroups ?? [],
        templates: document.value.templates ?? [],
      })
    }

    const HISTORY_COALESCE_MS = 800

    let lastCoalesceKey: null | string = null

    let lastCoalesceAt = 0

    const pushHistory = action((options: { coalesce?: string } = {}): void => {
      deps.applyLayout()
      const nextSnapshot = snapshot()
      if (historyStack.value[historyIndex.value] === nextSnapshot) {
        return
      }
      const now = Date.now()
      if (
        options.coalesce !== undefined &&
        options.coalesce === lastCoalesceKey &&
        now - lastCoalesceAt < HISTORY_COALESCE_MS &&
        historyIndex.value === historyStack.value.length - 1
      ) {
        // 连续同键操作：替换栈顶快照而不是新增，撤销一次回到连按前
        historyStack.value[historyIndex.value] = nextSnapshot
        lastCoalesceAt = now
        return
      }
      lastCoalesceKey = options.coalesce ?? null
      lastCoalesceAt = now
      historyStack.value = historyStack.value.slice(0, historyIndex.value + 1)
      historyStack.value.push(nextSnapshot)
      if (historyStack.value.length > HISTORY_LIMIT) {
        historyStack.value.shift()
      }
      historyIndex.value = historyStack.value.length - 1
    }, 'commit')

    function applySnapshot(json: string): void {
      const data = JSON.parse(json) as {
        dataSources?: DataSource[]
        elementGroups?: ElementGroup[]
        followBlocks?: FollowBlock[]
        name: string
        pages: PageNode[]
        repeatGroups?: RepeatGroup[]
        templates?: PageTemplate[]
      }
      document.value = {
        dataSources: data.dataSources ?? [],
        elementGroups: data.elementGroups ?? [],
        followBlocks: data.followBlocks ?? [],
        name: data.name,
        pages: data.pages,
        repeatGroups: data.repeatGroups ?? [],
        templates: data.templates ?? [],
        version: document.value.version,
      }
      deps.applyLayout()
      deps.resetSession()
    }

    const undo = action((): void => {
      if (!canUndo.value) {
        return
      }
      historyIndex.value -= 1
      lastCoalesceKey = null
      applySnapshot(historyStack.value[historyIndex.value])
    }, 'undo')

    const redo = action((): void => {
      if (!canRedo.value) {
        return
      }
      historyIndex.value += 1
      lastCoalesceKey = null
      applySnapshot(historyStack.value[historyIndex.value])
    }, 'redo')

    function reset(): void {
      historyStack.value = []
      historyIndex.value = -1
      lastCoalesceKey = null
      lastCoalesceAt = 0
      pushHistory()
    }

    function beginPreview(): void {
      pushHistory()
      previewSessions.value.push({
        index: historyIndex.value,
        stack: [...historyStack.value],
      })
      reset()
    }

    function finishPreview(keep: boolean): void {
      const session = previewSessions.value.pop()
      if (!session) {
        return
      }
      historyStack.value = session.stack
      historyIndex.value = session.index
      lastCoalesceKey = null
      lastCoalesceAt = 0
      if (keep) {
        pushHistory()
      }
    }

    function beginTemporary(): void {
      if (temporarySession.value) {
        throw new Error('History session is busy')
      }

      temporarySession.value = {
        index: historyIndex.value,
        stack: [...historyStack.value],
      }
    }

    function finishTemporary(keep: boolean): void {
      const session = temporarySession.value
      if (!session) {
        return
      }

      historyStack.value = session.stack
      historyIndex.value = session.index
      temporarySession.value = null
      lastCoalesceKey = null
      lastCoalesceAt = 0
      if (keep) {
        pushHistory()
      }
    }

    return {
      beginPreview,
      beginTemporary,
      canRedo,
      canUndo,
      commit: pushHistory,
      finishPreview,
      finishTemporary,
      redo,
      reset,
      undo,
    }
  })()
}
