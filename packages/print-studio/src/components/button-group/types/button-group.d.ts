import type {
  ButtonProps,
  DropdownOption,
  DropdownProps,
} from 'tdesign-vue-next'
import type { HTMLAttributes, Slots } from 'vue'

/**
 * 单个按钮配置：ButtonProps 透传 + 文案 / dropdown / 可见性扩展；
 * 额外放行 title / class / style / aria-label 等原生属性，
 * 运行时经 attrs 透传到按钮根元素（id 由本组件接管，不在放行之列）
 */
export interface ActionProps
  extends
    Omit<ButtonProps, 'content' | 'default' | 'size'>,
    Pick<HTMLAttributes, 'aria-label' | 'class' | 'style' | 'title'> {
  /**
   * 按钮的 dropdown；传数组时等价于 `{ options }`，
   * 未显式指定 `trigger` 时默认为 `'click'`；
   * 菜单项（含子菜单）点击会冒泡为组级 click 事件并携带菜单项 `value`
   */
  dropdown?: DropdownOption[] | DropdownProps
  /** 按钮标识，作为列表 key 与 click 事件的 id，同时透传为 DOM id（数字 id 自动字符串化） */
  id: number | string
  /** 透传给 Button 的插槽 */
  slots?: Slots
  /** 按钮文案（唯一文案入口；富内容通过 slots 传入，空字符串视为未提供） */
  text?: string
  /** false 时不渲染该按钮（适合权限过滤）；区别于 disabled 的置灰占位 */
  visible?: boolean
}

export interface ButtonGroupProps extends ButtonGroupEvents {
  actions: ActionProps[]
  /**
   * 组级禁用：仅强制置灰（true 优先生效），
   * false 或未传时保留各按钮自身的 disabled
   */
  disabled?: boolean
  /**
   * 按钮间距，按 TDesign 4px 栅格折算：1 单位 = 0.25rem = 4px，如 `gap: 2` 产生 8px 间距
   */
  gap?: number
  /**
   * 组级加载：仅强制进入 loading（true 优先生效），
   * false 或未传时保留各按钮自身的 loading
   */
  loading?: boolean
  size?: 'large' | 'medium' | 'small'
  /**
   * 是否允许按钮换行（默认 true，适合弹窗页脚等可压缩窄容器）；
   * 工具条等必须单行的场景传 false，避免被挤压时折叠成上下布局
   */
  wrap?: boolean
}

export type ButtonGroupClickContext = {
  e: MouseEvent
  id: number | string
  /** 被点击的是 dropdown 菜单项时的菜单项 value；触发按钮点击时不存在 */
  value?: DropdownOption['value']
}

/**
 * Action 向 ButtonGroup 冒泡的点击上下文：
 * 触发按钮点击仅携带 e；dropdown 菜单项点击额外携带 value
 */
export type ButtonGroupActionClickContext = {
  e: MouseEvent
  /** 被点击的 dropdown 菜单项 value */
  value?: DropdownOption['value']
}

export interface ButtonGroupEvents {
  onClick?: (context: ButtonGroupClickContext) => void
}
