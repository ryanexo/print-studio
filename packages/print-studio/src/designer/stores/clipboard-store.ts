import { cloneDeep } from 'es-toolkit'
import { defineStore } from 'pinia'
import { computed, ref, toRefs } from 'vue'

import type { ElementRegistry } from '../../core/element-registry'
import type { Point } from '../../core/geometry'
import type { LayoutReferences } from '../../core/layout-references'
import type { ElementNode, PageTemplate } from '../../core/types'
import type { PastePosition } from '../../designer-types'
import type { createDocumentStore } from './document-store'
import type { createElementStore } from './element-store'
import type { createHistoryStore } from './history-store'
import type { createLayoutStore } from './layout-store'
import type { createScopeStore } from './scope-store'
import type { createSelectionStore } from './selection-store'
import type { createUiStore } from './ui-store'
import type { createViewStore } from './view-store'

import {
  cloneElement,
  createId,
  iterateElementContainers,
} from '../../core/document-model'
import { elementRegistry } from '../../core/element-registry'
import { translateNodePatch } from '../../core/geometry'
import {
  getLayerGroups,
  layerGroupKey,
  remapLayerSelection,
} from '../../core/layer-groups'
import {
  captureLayoutReferences,
  copyLayoutReferences,
} from '../../core/layout-references'
import { copyPageExtensions } from '../../core/page-extensions'
import { trans } from '../../locales/runtime'
import { resolvePastePlacement } from '../interactions/paste-position'

/**
 * 剪贴板领域 store：元素的复制、剪切与粘贴。
 *
 * 复制（`copy`）捕获元素快照及其页面扩展、布局关系（元素组 / 循环区块 /
 * 跟随块）和源页面位置；粘贴（`paste`）按落点策略换算偏移后写入选定页面，
 * 新元素获得新 id，可一并还原布局关系，并把选区切到粘贴结果。
 *
 * 落点策略（`position` 参数，见 {@link PastePosition}）：
 * - `'viewport'`：当前视口中心（缺省）；
 * - `'cursor'`：当前鼠标光标位置；
 * - `'in-place'`：复制时元素的原始位置；
 * - `'same-page-position'`：源元素在其所在页面中的相同坐标。
 *
 * 经 `store.clipboard.*` 命名空间访问：
 *
 * @example
 * ```ts
 * const editor = useEditorStore()
 * editor.clipboard.copy()
 * editor.clipboard.paste('cursor')
 * ```
 */
export function createClipboardStore(deps: {
  document: Pick<ReturnType<typeof createDocumentStore>, 'data'>
  element: Pick<ReturnType<typeof createElementStore>, 'removeSelected'>
  elements?: ElementRegistry
  history: Pick<ReturnType<typeof createHistoryStore>, 'commit'>
  layout: Pick<ReturnType<typeof createLayoutStore>, 'apply'>
  scope: Pick<
    ReturnType<typeof createScopeStore>,
    'activate' | 'active' | 'pages'
  >
  selection: Pick<
    ReturnType<typeof createSelectionStore>,
    'groups' | 'set' | 'setTargets' | 'unlockedNodes'
  >
  ui: Pick<ReturnType<typeof createUiStore>, 'toast'>
  view: Pick<
    ReturnType<typeof createViewStore>,
    'cursorContent' | 'originOf' | 'viewportCenter'
  >
}) {
  return defineStore('editor-clipboard', ({ action }) => {
    const { unlockedNodes: selectedNodes } = toRefs(deps.selection)
    const toast = deps.ui.toast
    const removeSelection = deps.element.removeSelected
    const { active: activePage } = toRefs(deps.scope)
    const pushHistory = deps.history.commit

    const clipboard = ref<ElementNode[]>([])
    const pageExtensions = ref<PageTemplate[]>([])
    const references = ref<LayoutReferences>({
      elementGroups: [],
      followBlocks: [],
      repeatGroups: [],
    })

    const groupTargets = ref<string[]>([])
    const sourceOrigins = ref(new Map<string, Point>())

    function captureSourceOrigins(nodes: ElementNode[]): Map<string, Point> {
      const ids = new Set(nodes.map((node) => node.id))
      const origins = new Map<string, Point>()
      for (const page of iterateElementContainers(deps.document.data)) {
        const origin = deps.view.originOf(page.id) ?? page.position
        if (!origin) {
          continue
        }
        for (const node of page.elements) {
          if (ids.has(node.id)) {
            origins.set(node.id, { ...origin })
          }
        }
      }
      return origins
    }

    const copySelection = action((): void => {
      const nodes = selectedNodes.value
      if (nodes.length === 0) {
        return
      }
      groupTargets.value = deps.selection.groups.map((group) => group.id)
      sourceOrigins.value = captureSourceOrigins(nodes)
      clipboard.value = nodes.map((node) => cloneElement(node))
      pageExtensions.value = cloneDeep(deps.document.data.templates ?? [])
      references.value = captureLayoutReferences(
        deps.document.data,
        nodes.map((node) => node.id),
      )
      toast(
        trans('designer.clipboardStore.selectionCopiedMessage', {
          count: nodes.length,
        }),
      )
    }, 'copy')

    const cutSelection = action((): void => {
      copySelection()
      removeSelection()
    }, 'cut')

    const pasteClipboard = action(
      (position: PastePosition = 'viewport', cursor?: Point): void => {
        if (clipboard.value.length === 0) {
          return
        }
        const active = activePage.value
        if (!active) {
          return
        }

        const { offsetOf, page } = resolvePastePlacement({
          active,
          cursor: cursor ?? deps.view.cursorContent,
          nodes: clipboard.value,
          originOf: deps.view.originOf,
          pages: deps.scope.pages,
          position,
          sourceOrigins: sourceOrigins.value,
          viewportCenter: deps.view.viewportCenter,
        })

        const created: string[] = []
        const mapping = new Map<string, string>()
        for (const source of clipboard.value) {
          const clone = cloneElement(source)
          clone.id = createId('el')
          const { x, y } = offsetOf(source.id)
          if (x !== 0 || y !== 0) {
            Object.assign(clone, translateNodePatch(clone, x, y))
          }
          copyPageExtensions(
            deps.document.data,
            source,
            clone,
            deps.elements ?? elementRegistry,
            { ...deps.document.data, templates: pageExtensions.value },
          )
          page.elements.push(clone)
          created.push(clone.id)
          mapping.set(source.id, clone.id)
        }
        const copiedGroups = copyLayoutReferences(
          deps.document.data,
          references.value,
          mapping,
          page.id,
          createId,
          { keepExternalTargets: groupTargets.value.length > 0 },
        )
        if (page.id !== active.id) {
          deps.scope.activate(page.id)
        }
        if (groupTargets.value.length) {
          deps.layout.apply(created)
          deps.selection.setTargets(
            remapLayerSelection(
              groupTargets.value,
              created,
              copiedGroups,
              getLayerGroups(deps.document.data, page.id),
            ),
          )
        } else {
          deps.selection.set(created)
        }
        pushHistory()
        toast(
          trans('designer.clipboardStore.selectionPastedMessage', {
            count: created.length,
          }),
          'success',
        )
        if (
          groupTargets.value.length &&
          references.value.followBlocks.some(
            (block) =>
              !copiedGroups.has(layerGroupKey('followBlock', block.id)),
          )
        ) {
          toast(trans('designer.clipboardStore.followTargetNotCopied'))
        }
      },
      'paste',
    )
    return {
      copy: copySelection,
      cut: cutSelection,
      isEmpty: computed(() => clipboard.value.length === 0),
      nodes: clipboard,
      paste: pasteClipboard,
    }
  })()
}
