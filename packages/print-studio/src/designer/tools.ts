import type { ElementDefinition } from '@/core/element-registry'
import type { EditorStore } from '@/designer/stores/editor-store'

import { elementRegistry } from '@/core/element-registry'
/**
 * 工具栏清单：静态工具（选择 / 抓手）+ 元素注册表生成的创建工具。
 * 未禁用创建工具的元素注册后自动出现在工具栏并获得快捷键。
 */
import { trans } from '@/locales/runtime'

export interface ToolItem {
  elementType?: string
  hints?: ElementDefinition['toolHints']
  icon: string
  /** store.view.activeTool 的值：'select' | 'hand' | 'element:<type>' */
  id: string
  kind: 'element' | 'hand' | 'select'
  label: string
  shortcut?: string
}

export function buildToolList(registry = elementRegistry): ToolItem[] {
  return [
    {
      icon: 'select',
      id: 'select',
      kind: 'select',
      get label() {
        return trans('designer.tools.selectToolLabel')
      },
      shortcut: 'v',
    },
    {
      icon: 'hand',
      id: 'hand',
      kind: 'hand',
      get label() {
        return trans('designer.tools.handToolLabel')
      },
      shortcut: 'h',
    },
    ...registry.listCreatable().map((item) => {
      return {
        elementType: item.type,
        hints: item.toolHints,
        icon: item.icon,
        id: `element:${item.type}`,
        kind: 'element' as const,
        get label() {
          if (!item.shortcut) {
            return item.label
          }
          return trans('designer.tools.toolShortcutLabel', {
            shortcut: item.shortcut.toUpperCase(),
            toolName: item.label,
          })
        },
        shortcut: item.shortcut,
      }
    }),
  ]
}

export function findToolById(
  id: string,
  registry = elementRegistry,
): ToolItem | undefined {
  return buildToolList(registry).find((tool) => tool.id === id)
}

export function finishElementCreation(store: EditorStore, type: string): void {
  if (
    !store.view.settings.clickToCreate &&
    store.view.activeTool === `element:${type}`
  ) {
    store.view.setTool('select')
  }
}

/**
 * 元素创建工具是否对同类型可编辑元素开放内联交互
 * （文本类工具对齐 PS / AI 文字工具：元素保持可拖动，双击进入内联编辑，
 * 空白处仍是创建）。数据预览模式下画布展示的是解析后的副本，
 * 内联编辑会把示例值写回模板，一律排除。
 */
export function toolOwnsInlineEdit(
  activeTool: string,
  nodeType: string,
  previewWithData: boolean,
  registry = elementRegistry,
): boolean {
  if (previewWithData || activeTool !== `element:${nodeType}`) {
    return false
  }
  return Boolean(registry.get(nodeType)?.inlineEditable)
}
