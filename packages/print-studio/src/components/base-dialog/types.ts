import type { DialogCloseContext, DialogProps } from 'tdesign-vue-next'

/**
 * `BaseDialog` 基础弹窗组件的 props 配置。
 *
 * 在 TDesign `Dialog` 基础上统一封装焦点捕获与还原、弹层层级（`useZIndex`）、键盘快捷键（`Escape` / `Enter` / `Tab`）及挂载容器。
 *
 * @example
 * ```vue
 * <BaseDialog
 *   v-model:visible="open"
 *   title="编辑属性"
 *   :width="520"
 *   @confirm="handleConfirm"
 * >
 *   <div>弹窗内容</div>
 * </BaseDialog>
 * ```
 */
export interface BaseDialogProps {
  /**
   * 弹窗关闭前的拦截回调；返回 `false` 阻止本次关闭，返回 `true` 则继续关闭并派发 `close` 与 `update:visible`。仅在 `closable` 为 `true` 时执行。
   *
   * @param context - 本次关闭触发上下文。
   */
  beforeClose?: (context: DialogCloseContext) => boolean
  /** 是否为内容区保留默认内边距（`12px 16px`）；传 `false` 时内容区贴边无内边距；缺省为 `true`。 */
  bodyPadding?: boolean
  /**
   * 取消按钮配置，透传至底层 TDesign `Dialog`。
   * 缺省渲染带关闭图标的本地化取消按钮；传字符串时替换按钮文案（保留默认图标），传对象时合并按钮属性，传 `null` 或渲染函数时按原值透传。
   */
  cancelBtn?: DialogProps['cancelBtn']
  /** 是否显示右上角关闭按钮并允许触发关闭（包含 `Escape` 与遮罩关闭）；缺省为 `true`。 */
  closable?: boolean
  /** 弹窗处于最上层且 `closable` 为 `true` 时，按下 `Escape` 键是否关闭弹窗；缺省为 `true`。 */
  closeOnEscKeydown?: boolean
  /** 点击外部遮罩层时是否触发关闭；缺省为 `false`。 */
  closeOnOverlayClick?: boolean
  /**
   * 确认按钮配置，透传至底层 TDesign `Dialog`。
   * 缺省渲染带勾选图标的本地化确定按钮；传字符串时替换按钮文案（保留默认图标），传对象时合并按钮属性，传 `null` 或渲染函数时按原值透传。
   */
  confirmBtn?: DialogProps['confirmBtn']
  /** 确认按钮是否处于加载态；为 `true` 时同时抑制 `confirmOnEnter` 的回车确认；缺省为 `false`。 */
  confirmLoading?: boolean
  /** 按下 `Enter` 键时是否派发 `confirm` 事件（仅在弹窗位于最上层、`confirmLoading` 为 `false` 且焦点不在多行文本框或可编辑区域内时生效）；缺省为 `false`。 */
  confirmOnEnter?: boolean
  /** 关闭弹窗后是否销毁内部内容节点；缺省为 `true`。 */
  destroyOnClose?: boolean
  /** 是否允许通过标题栏拖动弹窗；缺省为 `true`。 */
  draggable?: boolean
  /** 是否显示弹窗底部操作区（未提供 `footer` 插槽时渲染默认确认与取消按钮）；缺省为 `true`。 */
  footer?: boolean
  /** 弹窗面板高度（数字按 `px` 处理，字符串按 CSS 长度值透传）；缺省为 `'auto'`，并受视口最大高度限制。 */
  height?: number | string
  /** 弹窗标题文案，作为默认标题栏文本展示并用作对话框的 `aria-label` 无障碍名称（可通过 `header` 插槽自定义标题栏内容）。 */
  title: string
  /** 控制弹窗显示与隐藏的受控状态（支持 `v-model:visible`）；打开时自动管理焦点落入与层级置顶，关闭时恢复打开前焦点。 */
  visible: boolean
  /** 弹窗面板宽度（数字按 `px` 处理，字符串按 CSS 长度值透传）；缺省为 `460`。 */
  width?: number | string
  /** 显式指定弹窗的 `z-index` 层级；缺省时由 `useZIndex` 弹层层级服务自动分配。 */
  zIndex?: number
}
