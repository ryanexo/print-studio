/**
 * 工具栏清单：静态工具（选择 / 抓手）+ 元素注册表生成的创建工具。
 * 新元素注册后自动出现在工具栏并获得快捷键。
 */

import { elementRegistry } from '@/core/element-registry'

export interface ToolItem {
  elementType?: string
  icon: string
  /** store.view.activeTool 的值：'select' | 'hand' | 'element:<type>' */
  id: string
  kind: 'element' | 'hand' | 'select'
  label: string
  shortcut?: string
}

let cache: null | ToolItem[] = null

export function buildToolList(): ToolItem[] {
  if (cache) {
    return cache
  }
  cache = [
    {
      icon: 'select',
      id: 'select',
      kind: 'select',
      label: '选择 / 移动 (V)',
      shortcut: 'v',
    },
    {
      icon: 'hand',
      id: 'hand',
      kind: 'hand',
      label: '抓手 / 平移 (H)',
      shortcut: 'h',
    },
    ...elementRegistry.toolItems().map((item) => {
      return {
        elementType: item.type,
        icon: item.icon,
        id: `element:${item.type}`,
        kind: 'element' as const,
        label: `${item.label}${item.shortcut ? ` (${item.shortcut.toUpperCase()})` : ''}`,
        shortcut: item.shortcut,
      }
    }),
  ]
  return cache
}

export function findToolByShortcut(key: string): ToolItem | undefined {
  return buildToolList().find((tool) => tool.shortcut === key)
}

export function findToolById(id: string): ToolItem | undefined {
  return buildToolList().find((tool) => tool.id === id)
}
