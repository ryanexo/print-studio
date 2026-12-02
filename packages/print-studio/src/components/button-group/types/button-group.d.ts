import type {
  ButtonProps,
  DropdownOption,
  DropdownProps,
} from 'tdesign-vue-next'
import type { HTMLAttributes, Slots } from 'vue'

/**
 * 按钮组中的单个按钮配置。
 *
 * 继承 TDesign `ButtonProps`（剔除由本组件管理的 `content`、`default`、`size`）
 * 及原生 HTML 属性 `aria-label`、`class`、`style`、`title`（运行时经 attrs 透传至按钮根元素）。
 */
export interface ActionProps
  extends
    Omit<ButtonProps, 'content' | 'default' | 'size'>,
    Pick<HTMLAttributes, 'aria-label' | 'class' | 'style' | 'title'> {
  /**
   * 按钮关联的下拉菜单配置。
   * 传入选项数组时等价于 `{ options, trigger: 'click' }`；传入配置对象且未指定 `trigger` 时默认 `'click'`。
   * 点击菜单项（含子菜单）时先执行对象配置自带的 `onClick`，再冒泡为组级 `click` 事件并携带菜单项 `value`。
   */
  dropdown?: DropdownOption[] | DropdownProps
  /** 按钮唯一标识，用作列表 `key` 与组级 `click` 事件载荷的 `id`，并转为字符串透传为按钮根元素的 DOM `id`。 */
  id: number | string
  /** 透传给底层 TDesign `Button` 的插槽集合；当同时传入非空 `text` 时，`text` 作为 `default` 插槽内容优先渲染。 */
  slots?: Slots
  /** 按钮显示的纯文本文案；空字符串视为未提供，富内容可通过 `slots` 传入。 */
  text?: string
  /** 控制该按钮是否渲染；为 `false` 时从按钮组中过滤移除（适用权限控制），缺省或为 `true` 时正常渲染。 */
  visible?: boolean
}

/**
 * `ButtonGroup` 按钮组组件的 props 配置。
 *
 * @example
 * ```ts
 * const props: ButtonGroupProps = {
 *   actions: [
 *     { id: 'save', text: '保存', theme: 'primary' },
 *     { id: 'cancel', text: '取消', variant: 'outline' },
 *   ],
 *   gap: 2,
 *   onClick({ id }) {
 *     console.log('点击按钮:', id)
 *   },
 * }
 * ```
 */
export interface ButtonGroupProps extends ButtonGroupEvents {
  /** 按钮配置列表，按数组顺序渲染（`visible` 为 `false` 的项不渲染）。 */
  actions: ActionProps[]
  /**
   * 组级禁用开关；为 `true` 时强制禁用组内所有按钮，为 `false` 或缺省时保留各按钮自身的 `disabled` 配置。
   */
  disabled?: boolean
  /**
   * 按钮之间的水平与垂直间距，按 TDesign 4px 栅格单位换算（1 单位 = `0.25rem` = `4px`，如 `gap: 2` 对应 `0.5rem` / `8px`）；缺省为 `2`。
   */
  gap?: number
  /**
   * 组级加载状态开关；为 `true` 时强制将组内所有按钮置为加载中，为 `false` 或缺省时保留各按钮自身的 `loading` 配置。
   */
  loading?: boolean
  /** 组级统一按钮尺寸，透传给组内全部按钮；缺省时沿用底层按钮默认尺寸。 */
  size?: 'large' | 'medium' | 'small'
  /**
   * 容器空间不足时是否允许按钮自动换行；缺省为 `true`（适合弹窗页脚等窄容器），工具条单行排布场景可传 `false`。
   */
  wrap?: boolean
}

/**
 * `ButtonGroup` 派发 `click` 事件时携带的点击上下文。
 */
export type ButtonGroupClickContext = {
  /** 触发本次点击的原生鼠标事件对象。 */
  e: MouseEvent
  /** 被点击按钮或所属下拉菜单按钮对应的 {@link ActionProps.id}。 */
  id: number | string
  /** 被点击的是下拉菜单项时携带的菜单项 `value`；点击普通按钮或下拉触发按钮时不携带该字段。 */
  value?: DropdownOption['value']
}

/**
 * 内部 `Action` 子组件向 `ButtonGroup` 冒泡的点击上下文。
 */
export type ButtonGroupActionClickContext = {
  /** 触发本次点击的原生鼠标事件对象。 */
  e: MouseEvent
  /** 点击下拉菜单项时携带的菜单项 `value`；直接点击触发按钮时不携带该字段。 */
  value?: DropdownOption['value']
}

/**
 * `ButtonGroup` 组件支持的事件回调接口。
 */
export interface ButtonGroupEvents {
  /**
   * 组内任意按钮或下拉菜单项被点击时触发的回调。
   *
   * @param context - 本次点击的事件上下文。
   */
  onClick?: (context: ButtonGroupClickContext) => void
}
