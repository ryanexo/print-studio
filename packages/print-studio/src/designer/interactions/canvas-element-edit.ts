import type { ElementPatch } from '../../designer-types'

/** 画布元素临时编辑会话，供设计器工具和业务插件共用。 */
export interface CanvasElementEdit {
  /** 取消编辑并恢复会话开始时的状态。 */
  cancel(): void
  /** 结束会话；有属性变更时向历史提交一条记录。 */
  finish(): void
  /** 临时更新属性；会话失效或元素不可编辑时返回 `false`。 */
  update(patch: ElementPatch): boolean
}
