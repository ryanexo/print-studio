import type { ElementGroup, ElementNode, RepeatGroup } from '../../../core/types'

/** 图层面板行数据：图层组行或元素行（与 layers-panel 的 displayList 条目一致） */
export type LayerRowData =
  | {
      depth: number
      group: ElementGroup
      key: string
      kind: 'group'
    }
  | {
      depth: number
      group: null | RepeatGroup
      key: string
      kind: 'element'
      node: ElementNode
    }

/**
 * 行交互处理器集合：由 layers-panel 注入（拖拽 / 重命名状态在面板内），
 * 使用稳定引用，减少父组件更新引起的行渲染。
 */
export interface LayerRowApi {
  clearDragState(): void
  commitRename(): void
  execute(id: string, ...args: unknown[]): void
  isGroupSelected(group: ElementGroup): boolean
  onDragOver(event: DragEvent, row: LayerRowData): void
  onDragStart(row: LayerRowData): void
  onGroupClick(event: MouseEvent, group: ElementGroup): void
  onGroupContextMenu(event: MouseEvent, group: ElementGroup): void
  onRenameClick(context: { e: MouseEvent }): void
  onRowClick(event: MouseEvent, node: ElementNode): void
  onRowContextMenu(event: MouseEvent, node: ElementNode): void
  setRenameInput(element: unknown): void
  startRename(node: ElementNode): void
  startRenameGroup(group: ElementGroup): void
  updateRenameText(value: string): void
}
