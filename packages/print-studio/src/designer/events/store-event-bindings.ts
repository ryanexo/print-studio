/**
 * Store 状态通过 watch 派生事件，动作通过类型化领域映射派生语义事件。
 * 映射在动作前捕获所需数据，返回的回调在动作成功后执行。
 */

import type { StoreGeneric } from 'pinia'

import { watch } from 'vue'

import type { ElementRegistry } from '../../core/element-registry'
import type { DesignerEventMap, TypedEventBus } from '../../core/events'
import type { FollowBlock, RepeatGroup } from '../../core/types'
import type { EditorStore } from '../stores/editor-store'
import type { MutationOptions } from '../stores/types'

import { getEventBus } from '../../core/events'

type EventBus = TypedEventBus<DesignerEventMap>
/** 仅依赖 `$onAction` 的结构化子 store 类型：按实际所需能力收窄。 */
type ActionEmitter = Pick<StoreGeneric, '$onAction'>
/**
 * 动作 → 事件的绑定映射：键为子域 action 名，值为在动作执行前捕获数据的函数，
 * 返回的回调在动作成功后执行（用于发射语义事件）。未绑定的动作只发泛化事件。
 */
type ActionEventBindings<Domain> = {
  [
    Name in keyof Domain as Domain[Name] extends (...args: never[]) => unknown
      ? Name
      : never
  ]?: Domain[Name] extends (...args: infer Args) => infer Result
    ? (...args: Args) => (result: Awaited<Result>) => void
    : never
}
/** 擦除泛型后供运行时索引的绑定签名。 */
type RuntimeActionBinding = (...args: unknown[]) => (result: unknown) => void

/** 订阅元素注册表变化：任何增删改发射 `elements:changed`。返回取消订阅函数。 */
export function bindElementRegistryEvents(
  registry: ElementRegistry,
  bus: EventBus,
): () => void {
  return registry.subscribe(() => {
    bus.emit('elements:changed', {})
  })
}

/**
 * 把编辑器 store 的状态与动作绑定到事件总线：
 * 各子 store 的 action 经 `$onAction` 按绑定表派生 `action:<子域>.<动作>` 泛化事件
 * 与对应语义事件，状态（对话框、选中集、悬停、视图设置等）经 watch 派生事件。
 * store 自身保持零事件感知；返回统一取消函数。
 *
 * @example
 * ```ts
 * const dispose = bindStoreEvents(store, bus)
 * const off = bus.on('selection:changed', (payload) => console.log(payload.ids))
 * dispose()
 * off()
 * ```
 */
export function bindStoreEvents(
  store: EditorStore,
  bus: EventBus = getEventBus(),
): () => void {
  const stopWatches = bindStateEvents(store, bus)
  const captureRemovedBlocks = createBlockRemovalCapture(store, bus)
  const domains = {
    canvas: store.canvas,
    clipboard: store.clipboard,
    config: store.config,
    dataSource: store.dataSource,
    document: store.document,
    element: store.element,
    elementGroup: store.elementGroup,
    followBlock: store.followBlock,
    guide: store.guide,
    history: store.history,
    layout: store.layout,
    navigation: store.navigation,
    page: store.page,
    panel: store.panel,
    plugin: store.plugin,
    rendering: store.rendering,
    repeatGroup: store.repeatGroup,
    scope: store.scope,
    selection: store.selection,
    template: store.template,
    tutorial: store.tutorial,
    ui: store.ui,
    view: store.view,
    zIndex: store.zIndex,
  }
  const bindings = {
    canvas: {},
    clipboard: createClipboardBindings(store, bus),
    config: {},
    dataSource: createDataSourceBindings(bus),
    document: createDocumentBindings(bus),
    element: createElementBindings(store, bus, captureRemovedBlocks),
    elementGroup: createElementGroupBindings(bus),
    followBlock: createFollowBlockBindings(store, bus, captureRemovedBlocks),
    guide: createGuideBindings(bus),
    history: createHistoryBindings(store, bus),
    layout: {
      apply: () => (patches) => {
        for (const { id, patch } of patches) {
          bus.emit('element:updated', {
            node: store.element.get(id) ?? null,
            patch,
            transient: true,
          })
        }
      },
    },
    navigation: {},
    page: createPageBindings(store, bus, captureRemovedBlocks),
    panel: {},
    plugin: createPluginBindings(bus),
    rendering: {},
    repeatGroup: createRepeatGroupBindings(bus, captureRemovedBlocks),
    scope: {},
    selection: {},
    template: createTemplateBindings(bus),
    tutorial: {},
    ui: createUiBindings(bus),
    view: {},
    zIndex: {},
  } satisfies {
    [Domain in keyof typeof domains]: ActionEventBindings<
      (typeof domains)[Domain]
    >
  }

  const runtimeBindings = bindings as Record<
    string,
    Record<string, RuntimeActionBinding>
  >
  const unsubscribes = Object.entries(domains).map(([domain, child]) =>
    bindActionEvents(domain, child, runtimeBindings[domain], bus),
  )

  return () => {
    for (const dispose of [...stopWatches, ...unsubscribes]) {
      dispose()
    }
  }
}

/**
 * 构造区块移除捕获器：调用时快照当前循环区块与跟随块，动作成功后对被移除者
 * 各发射一次 removed 事件（同一对象只发一次）；`deleteElements` 透传给 `repeat-group:removed`。
 */
function createBlockRemovalCapture(store: EditorStore, bus: EventBus) {
  const emittedGroups = new WeakSet<RepeatGroup>()
  const emittedBlocks = new WeakSet<FollowBlock>()

  return (deleteElements = false) => {
    const groups = [...store.repeatGroup.list]
    const blocks = [...store.followBlock.list]

    return () => {
      for (const group of groups) {
        if (!store.repeatGroup.find(group.id) && !emittedGroups.has(group)) {
          emittedGroups.add(group)
          bus.emit('repeat-group:removed', { deleteElements, id: group.id })
        }
      }
      for (const block of blocks) {
        if (!store.followBlock.find(block.id) && !emittedBlocks.has(block)) {
          emittedBlocks.add(block)
          bus.emit('follow-block:removed', { id: block.id })
        }
      }
    }
  }
}

type BlockRemovalCapture = ReturnType<typeof createBlockRemovalCapture>

/**
 * 为单个子 store 订阅 `$onAction`：动作成功后先执行绑定表的语义事件回调，
 * 再发 `action:<子域>.<动作>` 泛化事件；动作抛错发 `action:failed`。返回取消订阅。
 */
function bindActionEvents(
  domain: string,
  child: ActionEmitter,
  bindings: Record<string, RuntimeActionBinding>,
  bus: EventBus,
): () => void {
  return child.$onAction(({ after, args, name: actionName, onError }) => {
    const prepareEvent = Object.hasOwn(bindings, actionName)
      ? bindings[actionName]
      : undefined
    const emitSemanticEvent = prepareEvent?.(...args)
    const name = `${domain}.${actionName}`

    onError((error) => {
      bus.emit('action:failed', { args, error, name, result: undefined })
    })

    after((result) => {
      emitSemanticEvent?.(result)
      bus.emit(`action:${name}`, { args, name, result })
    })
  }, true)
}

/** 用 watch 把 store 状态派生为 UI / 文档类事件（对话框、选中集、视图设置等），返回各 watch 的停止函数。 */
function bindStateEvents(store: EditorStore, bus: EventBus): (() => void)[] {
  return [
    watch(
      () => store.ui.activeDialog,
      (dialog, previous) => {
        if (previous.name) {
          bus.emit('dialog:closed', {})
        }
        if (dialog.name) {
          bus.emit('dialog:opened', { dialog: { ...dialog } })
        }
      },
      { flush: 'sync' },
    ),
    watch(
      () => [
        store.page.active?.id,
        store.history.canRedo,
        store.history.canUndo,
        store.selection.targetIds,
        store.selection.ids,
      ],
      () => bus.emit('state:changed', {}),
      { flush: 'sync' },
    ),
    watch(
      () => store.document.dirty,
      () => bus.emit('state:changed', {}),
    ),
    watch(
      [() => store.selection.targetIds, () => store.selection.ids],
      ([targetIds, ids]) => {
        bus.emit('selection:changed', {
          ids: [...ids],
          nodes: store.selection.nodes,
          targetIds: [...targetIds],
        })
      },
    ),
    watch(
      () => store.selection.hoverId,
      (id) => {
        bus.emit('hover:changed', { id })
      },
    ),
    watch(
      () => store.selection.editingId,
      (id) => {
        bus.emit('editing:changed', { id })
      },
    ),
    watch(
      () => store.template.editingId,
      (templateId) => {
        bus.emit('template:edit-changed', { templateId })
      },
    ),
    watch(
      () => store.view.activeTool,
      (tool) => {
        bus.emit('tool:changed', { tool })
      },
    ),
    watch(
      () => store.view.zoom,
      (zoom) => {
        bus.emit('zoom:changed', { zoom })
      },
    ),
    watch(
      () => {
        return { ...store.view.settings }
      },
      (settings) => {
        bus.emit('settings:changed', { settings })
      },
    ),
    watch(
      () => store.view.canvasBackground,
      (color) => {
        bus.emit('canvas:background-changed', {
          color,
          preset: store.view.canvasBackgroundPreset,
        })
      },
    ),
    watch(
      () => store.document.data,
      () => {
        bus.emit('document:changed', {})
      },
      { deep: true },
    ),
  ]
}

function createClipboardBindings(
  store: EditorStore,
  bus: EventBus,
): ActionEventBindings<EditorStore['clipboard']> {
  return {
    copy() {
      const nodes = [...store.selection.nodes]
      return () => bus.emit('clipboard:copied', { nodes })
    },
    cut() {
      const nodes = [...store.selection.nodes]
      return () => bus.emit('clipboard:cut', { nodes })
    },
    paste: () => () =>
      bus.emit('clipboard:pasted', { nodes: store.selection.nodes }),
  }
}

/** 元素动作 → `element:*` 事件；更新类动作统一发 `element:updated`（含 transient 标记）。 */
function createElementBindings(
  store: EditorStore,
  bus: EventBus,
  captureRemovedBlocks: BlockRemovalCapture,
): ActionEventBindings<EditorStore['element']> {
  function emitUpdated(
    id: string,
    patch: Record<string, unknown>,
    options?: MutationOptions,
  ): () => void {
    return () =>
      bus.emit('element:updated', {
        node: store.element.get(id) ?? null,
        patch: patch ?? {},
        transient: Boolean(options?.transient),
      })
  }

  function emitReordered(): () => void {
    return () => bus.emit('element:reordered', {})
  }

  function emitFlagsChanged(id: string): void {
    const node = store.element.get(id)
    if (node) {
      bus.emit('element:flags-changed', {
        id: node.id,
        locked: node.locked,
        visible: node.visible,
      })
    }
  }

  return {
    add: (_type, _overrides, pageId) => (node) => {
      if (node) {
        bus.emit('element:added', {
          node,
          pageId: pageId ?? store.page.activeId,
        })
      }
    },
    align: (mode) => () => bus.emit('element:aligned', { mode }),
    commitDraft: () => {
      // 映射在动作前捕获：draftPageId 尚未被 commitDraft 清空（模板编辑态为容器 id）
      const pageId = store.element.draftPageId || store.page.activeId
      return (node) => {
        if (node) {
          bus.emit('element:added', { node, pageId })
        }
      }
    },
    distribute: (mode) => () => bus.emit('element:distributed', { mode }),
    distributeSpacing: (direction) => () =>
      bus.emit('element:spacingDistributed', { direction }),
    duplicate(ids) {
      const sourceNodes = store.element.getMany(ids)
      return () =>
        bus.emit('element:duplicated', { sourceIds: ids, sourceNodes })
    },
    moveByDisplayIndex: (pageId, nodeId) => () =>
      bus.emit('element:reordered', { nodeId, pageId }),
    nudge: (deltaX, deltaY) => () =>
      bus.emit('element:nudged', { deltaX, deltaY }),
    removeIds(ids) {
      const nodes = store.element.getMany(ids)
      const emitRemovedBlocks = captureRemovedBlocks()

      return () => {
        bus.emit('element:removed', { ids, nodes })
        emitRemovedBlocks()
      }
    },
    rename: (id, name) => () => bus.emit('element:renamed', { id, name }),
    reorder: emitReordered,
    sendTo: emitReordered,
    setFlag: (ids, flag, value) => {
      const changed = store.element
        .getMany([...new Set(ids)])
        .filter((node) => node[flag] !== value)
      return () => {
        for (const { id } of changed) {
          emitFlagsChanged(id)
        }
      }
    },
    toggleFlag: (id) => () => emitFlagsChanged(id),
    update: emitUpdated,
    updateMany: (patches, options) => () => {
      for (const { id, patch } of patches) {
        emitUpdated(id, patch, options)()
      }
    },
    updateProps: emitUpdated,
  }
}

function createGuideBindings(
  bus: EventBus,
): ActionEventBindings<EditorStore['guide']> {
  return {
    add: (pageId) => (guide) => {
      if (guide) {
        bus.emit('guide:added', { guide, pageId })
      }
    },
    clear: (pageId) => () => bus.emit('guide:cleared', { pageId }),
    move: (pageId, guideId, position) => () =>
      bus.emit('guide:moved', { guideId, pageId, position }),
    remove: (pageId, guideId) => () =>
      bus.emit('guide:removed', { guideId, pageId }),
  }
}

function createHistoryBindings(
  store: EditorStore,
  bus: EventBus,
): ActionEventBindings<EditorStore['history']> {
  function emitChanged(): () => void {
    return () =>
      bus.emit('history:changed', {
        canRedo: store.history.canRedo,
        canUndo: store.history.canUndo,
      })
  }

  return {
    commit: () => () =>
      bus.emit('history:pushed', {
        canRedo: store.history.canRedo,
        canUndo: store.history.canUndo,
      }),
    redo: emitChanged,
    undo: emitChanged,
  }
}

/** 页面动作 → `page:*` 事件；删页时连带发被移除元素的 `element:removed` 与区块 removed。 */
function createPageBindings(
  store: EditorStore,
  bus: EventBus,
  captureRemovedBlocks: BlockRemovalCapture,
): ActionEventBindings<EditorStore['page']> {
  return {
    add: () => () => bus.emit('page:added', { pageId: store.page.activeId }),
    copy: (sourcePageId) => () =>
      bus.emit('page:copied', { newPageId: store.page.activeId, sourcePageId }),
    remove(pageId) {
      const page = store.page.get(pageId)
      const nodes = [...(page?.elements ?? [])]
      const emitRemovedBlocks = captureRemovedBlocks(true)

      return () => {
        if (!page || store.page.get(pageId)) {
          return
        }
        if (nodes.length > 0) {
          bus.emit('element:removed', {
            ids: nodes.map((node) => node.id),
            nodes,
          })
        }
        emitRemovedBlocks()
        bus.emit('page:removed', { pageId })
      }
    },
    setActive: (pageId) => () => {
      if (store.page.has(pageId)) {
        bus.emit('page:activated', { pageId })
      }
    },
    update: (pageId, patch) => () =>
      bus.emit('page:updated', { pageId, patch: patch ?? {} }),
  }
}

function createDataSourceBindings(
  bus: EventBus,
): ActionEventBindings<EditorStore['dataSource']> {
  return {
    remove: (key) => () => bus.emit('datasource:removed', { key }),
    upsert: (source) => () => bus.emit('datasource:upserted', { source }),
  }
}

function createDocumentBindings(
  bus: EventBus,
): ActionEventBindings<EditorStore['document']> {
  return {
    create: () => () => bus.emit('document:new', {}),
    loadJson: () => () => bus.emit('document:loaded', {}),
    rename: (name) => () => bus.emit('document:renamed', { name }),
  }
}

function createPluginBindings(
  bus: EventBus,
): ActionEventBindings<EditorStore['plugin']> {
  return {
    add: (name) => () => bus.emit('plugin:registered', { name }),
    remove: (name) => () => bus.emit('plugin:disposed', { name }),
    transition: (name, status) => () =>
      bus.emit('plugin:state-changed', { name, status }),
  }
}

function createElementGroupBindings(
  bus: EventBus,
): ActionEventBindings<EditorStore['elementGroup']> {
  return {
    create: () => (group) => {
      if (group) {
        bus.emit('element-group:created', { group })
      }
    },
    remove: (id, deleteElements) => () =>
      bus.emit('element-group:removed', {
        deleteElements: Boolean(deleteElements),
        id,
      }),
    rename: (id, name) => () =>
      bus.emit('element-group:updated', { id, patch: { name } }),
    ungroup: (id) => () =>
      bus.emit('element-group:removed', { deleteElements: false, id }),
  }
}

/** 循环区块动作 → `repeat-group:*` 事件；移除 / 应用到选区时经移除捕获器补发被移除区块的事件。 */
function createRepeatGroupBindings(
  bus: EventBus,
  captureRemovedBlocks: BlockRemovalCapture,
): ActionEventBindings<EditorStore['repeatGroup']> {
  return {
    applyToSelection: () => {
      const emitRemoved = captureRemovedBlocks(false)
      return (group) => {
        emitRemoved()
        if (group) {
          bus.emit('repeat-group:created', { group })
        }
      }
    },
    create: () => (group) => {
      if (group) {
        bus.emit('repeat-group:created', { group })
      }
    },
    remove: (_id, deleteElements) =>
      captureRemovedBlocks(Boolean(deleteElements)),
    update: (id, patch) => () =>
      bus.emit('repeat-group:updated', { id, patch: patch ?? {} }),
  }
}

/** 跟随块动作 → `follow-block:*` 事件；移除成员与同步间距按前后差异补发 updated / removed。 */
function createFollowBlockBindings(
  store: EditorStore,
  bus: EventBus,
  captureRemovedBlocks: BlockRemovalCapture,
): ActionEventBindings<EditorStore['followBlock']> {
  return {
    addMembers: (id) => (saved) => {
      const block = store.followBlock.find(id)
      if (saved && block) {
        bus.emit('follow-block:updated', {
          id,
          patch: { elementIds: [...block.elementIds] },
        })
      }
    },
    create: () => (block) => {
      if (block) {
        bus.emit('follow-block:created', { block })
      }
    },
    remove: () => captureRemovedBlocks(),
    removeMembers: () => {
      const previous = new Map(
        store.followBlock.list.map((block) => [
          block.id,
          [...block.elementIds],
        ]),
      )
      return () => {
        for (const [id, members] of previous) {
          const block = store.followBlock.find(id)
          if (!block) {
            bus.emit('follow-block:removed', { id })
          } else if (block.elementIds.length !== members.length) {
            bus.emit('follow-block:updated', {
              id,
              patch: { elementIds: [...block.elementIds] },
            })
          }
        }
      }
    },
    syncGaps() {
      const gaps = new Map(
        store.followBlock.list.map((block) => [block.id, block.gap]),
      )

      return () => {
        for (const block of store.followBlock.list) {
          if (gaps.has(block.id) && gaps.get(block.id) !== block.gap) {
            bus.emit('follow-block:updated', {
              id: block.id,
              patch: { gap: block.gap },
            })
          }
        }
      }
    },
    update: (id, patch) => (saved) => {
      if (saved) {
        bus.emit('follow-block:updated', { id, patch })
      }
    },
  }
}

function createTemplateBindings(
  bus: EventBus,
): ActionEventBindings<EditorStore['template']> {
  return {
    applyToPages: (pageIds, templateId) => () =>
      bus.emit('template:applied', { pageIds: [...pageIds], templateId }),
    create: () => (template) => {
      if (template) {
        bus.emit('template:added', { template })
      }
    },
    createFromPage: () => (template) => {
      if (template) {
        bus.emit('template:added', { template })
      }
    },
    remove: (id) => () => bus.emit('template:removed', { id }),
    rename: (id, name) => () =>
      bus.emit('template:updated', { id, patch: { name } }),
    update: (id, patch) => () =>
      bus.emit('template:updated', { id, patch: patch ?? {} }),
  }
}

function createUiBindings(
  bus: EventBus,
): ActionEventBindings<EditorStore['ui']> {
  return {
    closeContextMenu: () => () => bus.emit('context-menu:closed', {}),
    openContextMenu: (x, y) => () => bus.emit('context-menu:opened', { x, y }),
    toast: (text, kind) => () =>
      bus.emit('toast:shown', { kind: kind ?? 'info', text }),
  }
}
