import type { ElementDefinition } from '@/core/element-registry'
import type { EditorStore } from '@/designer/stores/editor-store'

import { elementRegistry } from '@/core/element-registry'
import { trans } from '@/locales/runtime'

/** 工具栏单个工具项：静态工具或元素创建工具。 */
export interface ToolItem {
  /** 工具对应的元素类型；静态工具为空。 */
  elementType?: string
  /** 元素创建工具的操作提示文案。 */
  hints?: ElementDefinition['toolHints']
  /** 图标名称。 */
  icon: string
  /** 工具标识，即 `store.view.activeTool` 的值：`'select'` | `'hand'` | `'element:<type>'`。 */
  id: string
  /** 工具种类：元素创建、抓手或选择。 */
  kind: 'element' | 'hand' | 'select'
  /** 展示名称（含快捷键提示）。 */
  label: string
  /** 激活工具的快捷键。 */
  shortcut?: string
}

/**
 * 构建工具栏清单：静态工具（选择 / 抓手）+ 元素注册表生成的创建工具。
 * 未禁用创建工具的元素注册后自动出现在工具栏并获得快捷键。
 *
 * @param registry - 元素注册表；缺省使用全局 `elementRegistry`。
 * @returns 工具项列表，顺序为选择、抓手、各元素创建工具。
 */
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

/** 按工具 ID（如 `'select'` 或 `'element:text'`）查找工具项。 */
export function findToolById(
  id: string,
  registry = elementRegistry,
): ToolItem | undefined {
  return buildToolList(registry).find((tool) => tool.id === id)
}

/** 元素创建完成后收回创建工具：未开启点击创建时切回选择工具。 */
export function finishElementCreation(store: EditorStore, type: string): void {
  if (
    !store.view.settings.clickToCreate &&
    store.view.activeTool === `element:${type}`
  ) {
    store.view.setTool('select')
  }
}

/**
 * 判断当前元素创建工具是否对同类型可编辑元素开放内联交互
 * （文本类工具对齐 PS / AI 文字工具：元素保持可拖动，双击进入内联编辑，
 * 空白处仍是创建）。数据预览模式下画布展示解析后的副本，
 * 内联编辑会把示例值写回模板，一律排除。
 *
 * @param activeTool - 当前激活工具 ID（`store.view.activeTool`）。
 * @param nodeType - 元素类型。
 * @param previewWithData - 是否处于数据预览模式。
 * @param registry - 元素注册表；缺省使用全局 `elementRegistry`。
 * @returns 该工具下双击元素应进入内联编辑时为 `true`。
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
