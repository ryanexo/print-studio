import { cloneDeep } from 'es-toolkit'

import type { ElementDefinition } from '@/core/element-registry'
import type { ElementNode, PageNode } from '@/core/types'
import type { ElementPatch } from '@/designer-types'
import type { EditorContext } from '@/designer/context/editor-context'

import { cloneElementDefinition } from '@/core/element-registry'
import { finishElementCreation } from '@/designer/tools'

import type { PluginScope } from './plugin-scope'
import type { PluginPermission } from './types'

export interface PluginElementEdit {
  cancel(): void
  finish(): void
  update(patch: ElementPatch): boolean
}

/** 插件画布适配器：几何交互由插件实现，文档修改仍经过宿主 action。 */
export function createPluginCanvas(
  host: EditorContext,
  scope: PluginScope,
  assert: (permission?: PluginPermission) => void,
) {
  function registerElement(
    definition: ElementDefinition,
    options: { replace?: boolean } = {},
  ): () => void {
    assert('canvas')
    assert('document:write')
    return scope.track(
      host.elements.registerScoped(definition, options.replace),
    )
  }

  return {
    activate(pageId: string): void {
      assert('canvas')
      host.store().scope.activate(pageId)
    },
    get activeTool(): string {
      assert('canvas')
      return host.store().view.activeTool
    },
    add(type: string, patch: Partial<ElementNode>, pageId: string): void {
      assert('canvas')
      assert('document:write')
      const node = host.store().element.add(type, cloneDeep(patch), pageId)
      if (node) {
        host.store().selection.set([node.id])
        finishElementCreation(host.store(), type)
      }
    },
    beginEdit(id: string): PluginElementEdit | undefined {
      assert('canvas')
      assert('document:write')
      const store = host.store()
      const node = store.element.get(id)
      if (
        !node ||
        node.locked ||
        !node.visible ||
        store.view.settings.previewWithData
      ) {
        return undefined
      }
      const original = cloneDeep(node)
      const changedKeys = new Set<keyof ElementPatch>()
      let active = true

      function isCurrentEdit(): boolean {
        return active && store.element.get(id) === node
      }

      const release = scope.track(() => {
        if (isCurrentEdit()) {
          const patch = Object.fromEntries(
            [...changedKeys].map((key) => [key, cloneDeep(original[key])]),
          ) as ElementPatch
          store.element.update(id, patch, { transient: true })
        }
        active = false
      })

      return {
        cancel: release,
        finish() {
          assert('canvas')
          assert('document:write')
          if (isCurrentEdit() && changedKeys.size > 0) {
            store.history.commit()
          }
          active = false
          release()
        },
        update(patch) {
          assert('canvas')
          assert('document:write')
          if (!isCurrentEdit() || node.locked || !node.visible) {
            return false
          }
          for (const key of Object.keys(patch) as (keyof ElementPatch)[]) {
            changedKeys.add(key)
          }
          store.element.update(id, cloneDeep(patch), { transient: true })
          return true
        },
      }
    },
    getToolProps(type: string): Record<string, unknown> {
      assert('canvas')
      return host.store().element.getToolProps(type)
    },
    get pages(): PageNode[] {
      assert('canvas')
      return cloneDeep(host.store().scope.pages)
    },
    get panning(): boolean {
      assert('canvas')
      return host.store().view.spacePanning
    },
    get previewing(): boolean {
      assert('canvas')
      return host.store().view.settings.previewWithData
    },
    get pxPerMm(): number {
      assert('canvas')
      return host.store().view.pxPerMm
    },
    registerElement,
    registerElementPreview(type: string, component: unknown): () => void {
      assert('canvas')
      assert('document:write')
      const previous = host.elements.get(type)
      if (!previous || previous.previewComponent !== undefined) {
        return () => {}
      }

      const definition = cloneElementDefinition(previous, {
        previewComponent: component,
      })
      return registerElement(definition, { replace: true })
    },
    registerElementTool(type: string): () => void {
      assert('canvas')
      assert('document:write')
      return scope.track(host.elements.enableTool(type))
    },
    get selection(): ElementNode[] {
      assert('canvas')
      return cloneDeep(host.getSelection().nodes)
    },
    setTool(id: string): void {
      assert('canvas')
      host.store().view.setTool(id)
    },
    surface(pageId: string, root?: HTMLElement): HTMLElement | undefined {
      assert('canvas')
      return Array.from(
        (host.root?.() ?? root)?.querySelectorAll<HTMLElement>(
          '[data-page-surface]',
        ) ?? [],
      ).find((surface) => surface.dataset.pageSurface === pageId)
    },
  }
}

export type PluginCanvas = ReturnType<typeof createPluginCanvas>
