import type { ElementDefinition } from '../core/element-registry'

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
