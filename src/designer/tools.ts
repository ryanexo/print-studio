/**
 * 工具栏清单：静态工具（选择 / 抓手）+ 元素注册表生成的创建工具。
 * 新元素注册后自动出现在工具栏并获得快捷键。
 */

import { elementRegistry } from '@/core/element-registry'

export interface ToolItem {
  /** store.activeTool 的值：'select' | 'hand' | 'element:<type>' */
  id: string
  label: string
  icon: string
  shortcut?: string
  kind: 'select' | 'hand' | 'element'
  elementType?: string
}

let cache: ToolItem[] | null = null

export function buildToolList(): ToolItem[] {
  if (cache) {
    return cache
  }
  cache = [
    { id: 'select', label: '选择 / 移动 (V)', icon: 'select', shortcut: 'v', kind: 'select' },
    { id: 'hand', label: '抓手 / 平移 (H)', icon: 'hand', shortcut: 'h', kind: 'hand' },
    ...elementRegistry.toolItems().map(item => ({
      id: `element:${item.type}`,
      label: `${item.label}${item.shortcut ? ` (${item.shortcut.toUpperCase()})` : ''}`,
      icon: item.icon,
      shortcut: item.shortcut,
      kind: 'element' as const,
      elementType: item.type,
    })),
  ]
  return cache
}

export function findToolByShortcut(key: string): ToolItem | undefined {
  return buildToolList().find(tool => tool.shortcut === key)
}

export function findToolById(id: string): ToolItem | undefined {
  return buildToolList().find(tool => tool.id === id)
}
