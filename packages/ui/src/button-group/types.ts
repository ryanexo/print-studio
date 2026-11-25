import type {
  ButtonProps,
  DropdownOption,
  DropdownProps,
} from 'tdesign-vue-next'
import type { HTMLAttributes, Slots } from 'vue'

/** 描述一个按钮及可选的下拉菜单。 */
export interface ActionProps
  extends
    Omit<ButtonProps, 'content' | 'default' | 'size'>,
    Pick<HTMLAttributes, 'aria-label' | 'class' | 'style' | 'title'> {
  /** 下拉选项或 TDesign 下拉配置。 */
  dropdown?: DropdownOption[] | DropdownProps
  /** 按钮标识，同时作为 DOM id 和点击事件 id。 */
  id: number | string
  /** 透传给按钮的插槽。 */
  slots?: Slots
  /** 按钮文案；空字符串使用插槽。 */
  text?: string
  /** 为 false 时不渲染该按钮。 */
  visible?: boolean
}

/** 按钮组的排列和统一状态配置。 */
export interface ButtonGroupProps extends ButtonGroupEvents {
  actions: ActionProps[]
  /** 为 true 时强制禁用所有按钮。 */
  disabled?: boolean
  /** 按钮间距，单位为 0.25rem。 */
  gap?: number
  /** 为 true 时强制所有按钮进入加载状态。 */
  loading?: boolean
  size?: 'large' | 'medium' | 'small'
  /** 是否允许换行，默认允许。 */
  wrap?: boolean
}

/** 按钮或下拉选项的组级点击信息。 */
export type ButtonGroupClickContext = {
  e: MouseEvent
  id: number | string
  /** 仅下拉选项点击时包含选项值。 */
  value?: DropdownOption['value']
}

/** 单个按钮向按钮组传递的点击信息。 */
export type ButtonGroupActionClickContext = {
  e: MouseEvent
  value?: DropdownOption['value']
}

/** 按钮组支持的事件。 */
export interface ButtonGroupEvents {
  onClick?: (context: ButtonGroupClickContext) => void
}
