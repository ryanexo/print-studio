/**
 * store → 事件总线绑定层（零侵入事件源）：
 * editor-store 本身一行不改，全部事件在此模块通过两种机制派生——
 *
 * 1. watch 派生「状态类」事件：selection / hover / editing / tool / zoom /
 *    settings / document。直接赋值（如框选拖拽中写 store.selectionIds）也能触发。
 * 2. store.$onAction 派生「动作类」事件：携带 action 实参与返回值组成语义 payload；
 *    未显式映射的 action 自动发泛化 `action:<函数名>` 事件，未来新增 action 零维护。
 *
 * 返回解绑函数，由 builtinEventsPlugin 持有，插件卸载时全部解除。
 */

import { getEventBus, type DesignerEventMap, type DesignerToastKind, type TypedEventBus } from '@/core/events'
import type { DataSource, ElementNode, Guide, RepeatGroup } from '@/core/types'
import { useEditorStore, type AlignMode } from '@/designer/stores/editor-store'
import { watch } from 'vue'

export type EditorStore = ReturnType<typeof useEditorStore>

export function bindStoreEvents(
  store: EditorStore,
  bus: TypedEventBus<DesignerEventMap> = getEventBus(),
): () => void {
  /* ---------------- 状态类事件：watch 派生 ---------------- */

  const stopWatches = [
    watch(() => [...store.selectionIds], (ids) => {
      bus.emit('selection:changed', { ids, nodes: store.selectedNodes })
    }),
    watch(() => store.hoverId, (id) => {
      bus.emit('hover:changed', { id })
    }),
    watch(() => store.editingId, (id) => {
      bus.emit('editing:changed', { id })
    }),
    watch(() => store.activeTool, (tool) => {
      bus.emit('tool:changed', { tool })
    }),
    watch(() => store.zoom, (zoom) => {
      bus.emit('zoom:changed', { zoom })
    }),
    watch(() => ({ ...store.settings }), (settings) => {
      bus.emit('settings:changed', { settings })
    }),
    watch(() => store.document, () => {
      bus.emit('document:changed', {})
    }, { deep: true }),
  ]

  /* ---------------- 动作类事件：$onAction 派生 ---------------- */

  const unsubscribe = store.$onAction(({ name, args, after }) => {
    // 回调体在 action 执行前运行：此处可捕获"执行前"状态（如待删除元素、复制源）
    let removedNodes: ElementNode[] = []
    let copiedNodes: ElementNode[] = []
    let duplicatedSourceNodes: ElementNode[] = []
    const captureNodes = (ids: string[]) => ids
      .map(id => store.getNodeById(id)?.node)
      .filter((node): node is ElementNode => node != null)
    if (name === 'removeIds') {
      removedNodes = captureNodes(args[0] as string[])
    }
    if (name === 'copySelection' || name === 'cutSelection') {
      copiedNodes = [...store.selectedNodes]
    }
    if (name === 'duplicateNodes') {
      duplicatedSourceNodes = captureNodes(args[0] as string[])
    }

    after((result) => {
      emitActionEvent(bus, store, name, args, result, { removedNodes, copiedNodes, duplicatedSourceNodes })
      // 泛化兜底：任意 action 自动发 action:<name> 事件（含未来新增的 action）
      bus.emit(`action:${name}`, { name, args, result })
    })
  }, true)

  return () => {
    for (const stop of stopWatches) {
      stop()
    }
    unsubscribe()
  }
}

function emitActionEvent(
  bus: TypedEventBus<DesignerEventMap>,
  store: EditorStore,
  name: string,
  args: unknown[],
  result: unknown,
  captured: { removedNodes: ElementNode[], copiedNodes: ElementNode[], duplicatedSourceNodes: ElementNode[] },
): void {
  switch (name) {
    /* 元素 */
    case 'addElement':
      if (result) {
        bus.emit('element:added', { node: result as ElementNode, pageId: (args[2] as string | undefined) ?? store.activePageId })
      }
      break
    case 'commitDraft':
      if (result) {
        bus.emit('element:added', { node: result as ElementNode, pageId: store.activePageId })
      }
      break
    case 'updateNode':
    case 'updateProps':
      bus.emit('element:updated', {
        node: store.getNodeById(args[0] as string)?.node ?? null,
        patch: (args[1] as Record<string, unknown>) ?? {},
        transient: !(args[2] as { history?: boolean } | undefined)?.history,
      })
      break
    case 'removeIds':
      bus.emit('element:removed', { ids: args[0] as string[], nodes: captured.removedNodes })
      break
    case 'duplicateNodes':
      bus.emit('element:duplicated', { sourceIds: args[0] as string[], sourceNodes: captured.duplicatedSourceNodes })
      break
    case 'renameElement':
      bus.emit('element:renamed', { id: args[0] as string, name: args[1] as string })
      break
    case 'toggleNodeFlag': {
      const node = store.getNodeById(args[0] as string)?.node
      if (node) {
        bus.emit('element:flags-changed', { id: node.id, visible: node.visible, locked: node.locked })
      }
      break
    }
    case 'reorderSelection':
    case 'sendSelectionTo':
      bus.emit('element:reordered', {})
      break
    case 'moveElementByDisplayIndex':
      bus.emit('element:reordered', { pageId: args[0] as string, nodeId: args[1] as string })
      break
    case 'alignSelection':
      bus.emit('element:aligned', { mode: args[0] as AlignMode })
      break
    case 'distributeSelection':
      bus.emit('element:distributed', { axis: args[0] as 'h' | 'v' })
      break
    case 'nudgeSelection':
      bus.emit('element:nudged', { deltaX: args[0] as number, deltaY: args[1] as number })
      break

    /* 页面 */
    case 'setActivePage':
      bus.emit('page:activated', { pageId: args[0] as string })
      break
    case 'addPage':
      bus.emit('page:added', { pageId: store.activePageId })
      break
    case 'copyPage':
      bus.emit('page:copied', { sourcePageId: args[0] as string, newPageId: store.activePageId })
      break
    case 'removePage':
      bus.emit('page:removed', { pageId: args[0] as string })
      break
    case 'updatePage':
      bus.emit('page:updated', { pageId: args[0] as string, patch: (args[1] ?? {}) as any })
      break

    /* 参考线 */
    case 'addGuide':
      if (result) {
        bus.emit('guide:added', { pageId: args[0] as string, guide: result as Guide })
      }
      break
    case 'moveGuide':
      bus.emit('guide:moved', { pageId: args[0] as string, guideId: args[1] as string, position: args[2] as number })
      break
    case 'removeGuide':
      bus.emit('guide:removed', { pageId: args[0] as string, guideId: args[1] as string })
      break
    case 'clearGuides':
      bus.emit('guide:cleared', { pageId: args[0] as string | undefined })
      break

    /* 历史 */
    case 'pushHistory':
      bus.emit('history:pushed', { canUndo: store.canUndo, canRedo: store.canRedo })
      break
    case 'undo':
    case 'redo':
      bus.emit('history:changed', { canUndo: store.canUndo, canRedo: store.canRedo })
      break

    /* 剪贴板 */
    case 'copySelection':
      bus.emit('clipboard:copied', { nodes: captured.copiedNodes })
      break
    case 'cutSelection':
      bus.emit('clipboard:cut', { nodes: captured.copiedNodes })
      break
    case 'pasteClipboard':
      bus.emit('clipboard:pasted', { nodes: store.selectedNodes })
      break

    /* 文档 */
    case 'newDocument':
      bus.emit('document:new', {})
      break
    case 'loadDocumentJson':
      bus.emit('document:loaded', {})
      break
    case 'renameDocument':
      bus.emit('document:renamed', { name: args[0] as string })
      break

    /* 数据 */
    case 'upsertDataSource':
      bus.emit('datasource:upserted', { source: args[0] as DataSource })
      break
    case 'removeDataSource':
      bus.emit('datasource:removed', { key: args[0] as string })
      break
    case 'createRepeatGroup':
      if (result) {
        bus.emit('repeat-group:created', { group: result as RepeatGroup })
      }
      break
    case 'updateRepeatGroup':
      bus.emit('repeat-group:updated', { id: args[0] as string, patch: (args[1] ?? {}) as any })
      break
    case 'removeRepeatGroup':
      bus.emit('repeat-group:removed', { id: args[0] as string, deleteElements: Boolean(args[1]) })
      break

    /* UI */
    case 'openDialog':
      bus.emit('dialog:opened', { dialog: { ...store.activeDialog } })
      break
    case 'closeDialog':
      bus.emit('dialog:closed', {})
      break
    case 'openContextMenu':
      bus.emit('context-menu:opened', { x: args[0] as number, y: args[1] as number })
      break
    case 'closeContextMenu':
      bus.emit('context-menu:closed', {})
      break
    case 'toast':
      bus.emit('toast:shown', { text: args[0] as string, kind: (args[1] as DesignerToastKind | undefined) ?? 'info' })
      break
  }
}
