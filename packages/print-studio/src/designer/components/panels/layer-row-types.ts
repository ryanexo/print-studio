import type { LayerGroup } from '../../../core/layer-groups'
import type { ElementNode } from '../../../core/types'

/** 图层列表中的节点位置，按当前可见行计算。 */
interface LayerRowPosition {
  /** 由外向内的可见祖先键。 */
  ancestorIds: string[]
  /** 从根级 0 开始的节点深度。 */
  depth: number
}

/** 图层面板行数据，表示图层组行或元素行。 */
export type LayerRowData = (
  | {
      /** 列表渲染用的唯一键值 */
      key: string
      /** 行类型标识，固定为 `'element'` */
      kind: 'element'
      /** 元素节点数据 */
      node: ElementNode
    }
  | {
      /** 图层组数据对象 */
      group: LayerGroup
      /** 列表渲染用的唯一键值 */
      key: string
      /** 行类型标识，固定为 `'group'` */
      kind: 'group'
    }
) &
  LayerRowPosition

/** 施加继承状态的组名，不代表本行自己的开关。 */
export interface LayerFlagSources {
  /** 导致该行不可见的组。 */
  hiddenBy?: string
  /** 导致该行不可编辑的组。 */
  lockedBy?: string
}

/**
 * 图层面板行交互处理器集合。
 *
 * 由图层面板注入，使用稳定引用以减少父组件更新引起的行渲染。
 */
export interface LayerRowApi {
  /** 清除当前的拖拽排序状态 */
  clearDragState(): void
  /** 提交当前正在进行的重命名输入 */
  commitRename(): void
  /** 执行指定 ID 的编辑器命令 */
  execute(id: string, ...args: unknown[]): void
  /** 查找施加隐藏或锁定状态的组。 */
  inheritedFlags(id: string): LayerFlagSources | undefined
  /** 处理拖拽经过图层行时的事件 */
  onDragOver(event: DragEvent, row: LayerRowData): void
  /** 处理开始拖拽图层行时的事件 */
  onDragStart(event: DragEvent, row: LayerRowData): void
  /** 处理在图层行上释放拖拽的事件 */
  onDrop(event: DragEvent, row: LayerRowData): void
  /** 处理右键打开图层组上下文菜单的事件 */
  onGroupContextMenu(event: MouseEvent, group: LayerGroup): void
  /** 处理点击重命名输入框时的事件 */
  onRenameClick(context: {
    /** 原生鼠标事件对象 */
    e: MouseEvent
  }): void
  /** 处理点击元素或组行的事件。 */
  onRowClick(event: MouseEvent, row: LayerRowData): void
  /** 处理右键打开元素行上下文菜单的事件 */
  onRowContextMenu(event: MouseEvent, node: ElementNode, rowKey: string): void
  /** 绑定重命名输入框的 DOM 或组件实例引用 */
  setRenameInput(element: unknown): void
  /** 进入指定图层行的重命名状态。 */
  startRename(row: LayerRowData): void
  /** 更新重命名输入框中的草稿文本 */
  updateRenameText(value: string): void
}
