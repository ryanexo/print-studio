import type {
  ElementGroup,
  ElementNode,
  RepeatGroup,
} from '../../../core/types'

/** 图层面板行数据，表示图层组行或元素行（与图层面板展示列表条目一致）。 */
export type LayerRowData =
  | {
      /** 嵌套层级深度（从 0 开始） */
      depth: number
      /** 元素所属的循环区块；未归属循环区块时为 `null` */
      group: null | RepeatGroup
      /** 列表渲染用的唯一键值 */
      key: string
      /** 行类型标识，固定为 `'element'` */
      kind: 'element'
      /** 元素节点数据 */
      node: ElementNode
    }
  | {
      /** 嵌套层级深度（从 0 开始） */
      depth: number
      /** 图层组数据对象 */
      group: ElementGroup
      /** 列表渲染用的唯一键值 */
      key: string
      /** 行类型标识，固定为 `'group'` */
      kind: 'group'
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
  /** 判断指定图层组是否处于选中状态 */
  isGroupSelected(group: ElementGroup): boolean
  /** 处理拖拽经过图层行时的事件 */
  onDragOver(event: DragEvent, row: LayerRowData): void
  /** 处理开始拖拽图层行时的事件 */
  onDragStart(row: LayerRowData): void
  /** 处理点击图层组行的事件 */
  onGroupClick(event: MouseEvent, group: ElementGroup): void
  /** 处理右键打开图层组上下文菜单的事件 */
  onGroupContextMenu(event: MouseEvent, group: ElementGroup): void
  /** 处理点击重命名输入框时的事件 */
  onRenameClick(context: {
    /** 原生鼠标事件对象 */
    e: MouseEvent
  }): void
  /** 处理点击元素行的事件 */
  onRowClick(event: MouseEvent, node: ElementNode): void
  /** 处理右键打开元素行上下文菜单的事件 */
  onRowContextMenu(event: MouseEvent, node: ElementNode): void
  /** 绑定重命名输入框的 DOM 或组件实例引用 */
  setRenameInput(element: unknown): void
  /** 进入指定元素的重命名状态 */
  startRename(node: ElementNode): void
  /** 进入指定图层组的重命名状态 */
  startRenameGroup(group: ElementGroup): void
  /** 更新重命名输入框中的草稿文本 */
  updateRenameText(value: string): void
}
