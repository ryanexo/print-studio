import { cloneDeep } from 'es-toolkit'

import type { ElementDefinition } from '../../core/element-registry'
import type { ElementNode, PageNode } from '../../core/types'
import type { EditorContext } from '../context/editor-context'
import type { PluginCanvas } from './plugin-contract'
import type { PluginScope } from './plugin-scope'
import type { PluginPermission } from './types'

import {
  addCanvasElement,
  beginCanvasElementEdit,
} from '../interactions/canvas-element'

/**
 * 插件画布适配器：提供元素注册、创建、编辑会话、页面与选中读取等画布能力，
 * 文档修改仍经过宿主 action。作为业务插件的 `canvas` 能力提供。
 *
 * @param host - 编辑器宿主上下文。
 * @param scope - 插件作用域，注册产出纳入其生命周期。
 * @param assert - 权限校验函数。
 */
export function createPluginCanvas(
  host: EditorContext,
  scope: PluginScope,
  assert: (permission?: PluginPermission) => void,
): PluginCanvas {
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
      addCanvasElement(host.store(), type, patch, pageId)
    },
    beginEdit(id: string) {
      assert('canvas')
      assert('document:write')
      const edit = beginCanvasElementEdit(host.store(), id)
      if (!edit) {
        return undefined
      }
      const release = scope.track(edit.cancel)
      return {
        cancel: release,
        finish() {
          assert('canvas')
          assert('document:write')
          edit.finish()
          release()
        },
        update(patch) {
          assert('canvas')
          assert('document:write')
          return edit.update(patch)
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
