import type {
  CheckboxGroupProps,
  DatePickerProps,
  DateRangePickerProps,
  InputNumberProps,
  InputProps,
  RadioGroupProps,
  SelectProps,
  SwitchProps,
  TextareaProps,
  TimePickerProps,
} from 'tdesign-vue-next'
import type { VNodeChild } from 'vue'

/**
 * 表单值对象，顶层键为字段名，点分路径（如 `'user.name'`、`'items.0.qty'`）对应嵌套对象或数组结构。
 */
export type SFormValues = Record<string, unknown>

/**
 * 透传给表单控件或外层表单项容器（如 `t-form-item`）的插槽配置映射，键为目标组件的插槽名。
 *
 * - 值为字符串：引用 `SForm` 上同名的外部插槽（缺失时在开发环境告警）。
 * - 值为函数：作为作用域插槽渲染函数直接传入目标组件。
 */
export type SFormSlotConfig = Record<
  string,
  ((params?: any) => VNodeChild) | string
>

/**
 * 声明式显隐解析函数，基于当前表单值返回节点是否隐藏，随表单值变化响应式重新计算。
 *
 * @param context - 包含实时表单值的求值上下文。
 * @returns 返回 `true` 时隐藏该字段或分组，返回 `false` 时显示。
 */
export type SFormHiddenResolver = (context: {
  /** 当前表单的实时值对象。 */
  values: SFormValues
}) => boolean

/* ------------------------------------------------------------------ */
/* 表单状态                                                            */
/* ------------------------------------------------------------------ */

/**
 * 字段校验展示状态，供手动状态覆盖（`status`）与状态层自动推导共用。
 *
 * - `'error'`：校验失败（阻塞提交）。
 * - `'warning'`：校验警告（仅提示，不阻塞提交）。
 * - `'validating'`：异步校验执行中。
 * - `'success'`：校验成功（通过手动设置 `status: 'success'` 启用）。
 */
export type SFormValidateStatus = 'error' | 'success' | 'validating' | 'warning'

/**
 * 单个字段的响应式交互与校验状态。
 */
export interface SFormFieldState {
  /** 当前字段的错误消息列表；非空时阻塞表单提交。 */
  errorMessages: string[]
  /** 字段是否已被用户通过控件输入操作过；仅在控件输入路径置为 `true`，程序化写入保持原值。 */
  touched: boolean
  /** 该字段的校验规则是否正在异步执行中。 */
  validating: boolean
  /** 当前字段的警告消息列表；仅用于展示提示，不阻塞表单提交。 */
  warningMessages: string[]
}

/**
 * 单个字段的校验消息集合，用于校验结果汇总与字段绑定输入。
 */
export interface SFormFieldMessages {
  /** 阻塞提交的错误消息列表。 */
  errorMessages: string[]
  /** 仅用于提示、不阻塞提交的警告消息列表。 */
  warningMessages: string[]
}

/**
 * 调用 `setFieldState` 时传入的字段状态增量对象。
 *
 * 传入 `errorMessages` 或 `warningMessages` 会覆盖对应消息列表（传空数组即清空），
 * 传入 `touched` 可显式设置或复位交互标记。
 */
export type SFormFieldStatePatch = Partial<
  Pick<SFormFieldState, 'errorMessages' | 'touched' | 'warningMessages'>
>

/**
 * `validate` 与 `validateFields` 的校验选项配置。
 */
export interface SFormValidateOptions {
  /** 为 `true` 时仅校验已被用户操作过（`touched` 为 `true`）的可见字段；缺省为 `false`。 */
  dirty?: boolean
  /** 指定待校验的字段路径列表；缺省时校验 schema 中全部可见字段。 */
  fields?: string[]
  /** 为 `true` 时仅执行规则并返回结果，不将消息写回字段状态与界面；缺省为 `false`。 */
  validateOnly?: boolean
}

/**
 * `validate` 与 `validateFields` 返回的结构化校验结果；`submit` 校验失败时以该对象 reject。
 */
export interface SFormValidateResult {
  /**
   * 参与本次规则校验的字段路径到消息集合的映射（按 schema 顺序排列，含 `validateOnly` 模式下的临时结果；未配置匹配规则的字段不包含在内）。
   */
  fields: Record<string, SFormFieldMessages>
  /**
   * 校验是否通过；当所有受检字段的 `errorMessages` 均为空时为 `true`，警告消息不阻塞通过。
   */
  valid: boolean
}

/* ------------------------------------------------------------------ */
/* 组件注册表（类型层，声明合并扩展点）                                   */
/* ------------------------------------------------------------------ */

/**
 * 已注册的表单控件类型标识到透传 props 类型的映射表。
 *
 * 默认内置 10 个 TDesign 控件，通过 TypeScript 声明合并与运行时 `registerSFormComponent` 配套扩展。
 * 注册表值既可以是 props 接口，也可以是组件构造类型（由 {@link SFormItemProps} 自动提取 `$props`）。
 *
 * @example
 * ```ts
 * import type { DeclareSFormComponent } from './types'
 *
 * declare module './types' {
 *   interface SFormComponentRegistry extends DeclareSFormComponent<
 *     'clickableTag',
 *     ClickableTagProps
 *   > {}
 * }
 * ```
 */
export interface SFormComponentRegistry {
  /** 多选框组控件（对应 TDesign `CheckboxGroup`）。 */
  checkbox: CheckboxGroupProps
  /** 日期选择器控件（对应经弹层容器包装的 TDesign `DatePicker`）。 */
  datePicker: DatePickerProps
  /** 日期范围选择器控件（对应经弹层容器包装的 TDesign `DateRangePicker`）。 */
  dateRangePicker: DateRangePickerProps
  /** 单行文本输入框控件（对应 TDesign `Input`）。 */
  input: InputProps
  /** 数字输入框控件（对应 TDesign `InputNumber`）。 */
  inputNumber: InputNumberProps
  /** 单选框组控件（对应 TDesign `RadioGroup`）。 */
  radioGroup: RadioGroupProps
  /** 下拉选择器控件（对应经弹层容器包装的 TDesign `Select`）。 */
  select: SelectProps
  /** 开关控件（对应 TDesign `Switch`）。 */
  switch: SwitchProps
  /** 多行文本域控件（对应 TDesign `Textarea`）。 */
  textarea: TextareaProps
  /** 时间选择器控件（对应经弹层容器包装的 TDesign `TimePicker`）。 */
  timePicker: TimePickerProps
}

/**
 * 已注册表单控件的类型标识联合类型，来源于 {@link SFormComponentRegistry} 的键集合。
 */
export type SFormComponentType = keyof SFormComponentRegistry

/**
 * 自定义表单控件须遵循的双向绑定 props 契约，用于约束 {@link DeclareSFormComponent} 的 props 类型。
 */
export type SFormControlProps = {
  /** 字段当前绑定的值，由 `SForm` 按字段路径自动注入。 */
  modelValue?: unknown
  /** 值更新回调，触发时同步写入表单值并调度字段校验。 */
  'onUpdate:modelValue'?: (...args: any[]) => void
}

/**
 * 声明合并辅助工具类型，将自定义控件类型标识 `K` 映射到符合 {@link SFormControlProps} 契约的 props 类型 `P`，供 `interface SFormComponentRegistry extends ...` 使用。
 */
export type DeclareSFormComponent<
  K extends string,
  P extends SFormControlProps,
> = { [Key in K]: P }

/**
 * 若注册表登记的是组件构造类型，则自动提取其 `$props`。
 */
type ResolveProps<T> = T extends new (...args: any[]) => { $props: infer P }
  ? P
  : T

/**
 * 根据控件类型标识 `K` 解析透传给该控件的 props 类型；若注册表值为组件构造类型，则自动提取 `$props`。
 */
export type SFormItemProps<K extends SFormComponentType> = ResolveProps<
  SFormComponentRegistry[K]
>

/* ------------------------------------------------------------------ */
/* 布局注册表（类型层，声明合并扩展点）                                   */
/* ------------------------------------------------------------------ */

/**
 * 按表单容器实际宽度分档的响应式列数配置。
 *
 * 按断点阈值由小到大匹配当前宽度下满足条件的最大断点；若当前宽度未命中任何断点，则回落至首个已配置断点值。
 */
export interface SFormResponsiveColumns {
  /** 大屏断点列数（容器宽度 ≥ 1200px）。 */
  lg?: number
  /** 中等断点列数（容器宽度 ≥ 992px）。 */
  md?: number
  /** 小屏断点列数（容器宽度 ≥ 768px）。 */
  sm?: number
  /** 超大断点列数（容器宽度 ≥ 1400px）。 */
  xl?: number
  /** 超小断点列数（容器宽度 ≥ 0px，常用于 < 768px 的兜底列数）。 */
  xs?: number
}

/**
 * 内置 `grid` 布局的容器级配置，配置到 `layout` 对象时与 `type: 'grid'` 平铺传入。
 */
export interface SFormGridLayoutProps {
  /** `maxRows` 生效且存在溢出项时是否显示展开/收起切换按钮；缺省为 `true`，传 `false` 时仅折叠隐藏。 */
  collapsible?: boolean
  /** 网格列数，支持固定正整数或按容器宽度断点响应的对象；缺省为 `1`。 */
  cols?: number | SFormResponsiveColumns
  /** 展开/收起按钮文案，格式为 `[展开文案, 收起文案]`；缺省使用当前语言包文案（中文为 `['展开更多', '收起']`）。 */
  expandText?: [string, string]
  /** 网格间距；传单个值时同时作用于水平与垂直间距，传二元组时依次表示 `[水平间距, 垂直间距]`（数字按 `px` 处理）。 */
  gap?: [number | string, number | string] | number | string
  /** 最大可见行数（须为正数）；超出项以 `display: none` 折叠隐藏，仍保持挂载并参与校验，定位错误字段时自动展开。 */
  maxRows?: number
}

/**
 * 内置 `grid` 布局下单个字段或分组节点的 `layoutConfig` 配置。
 */
export interface SFormGridItemLayout {
  /** 左侧空出的列数；缺省为 `0`。当前行剩余空间不足以容纳 `offset + span` 时换行并从行首起算，空位保持留白。 */
  offset?: number
  /** 占据的列数；缺省为 `1`，超出当前总列数时自动收敛至总列数。 */
  span?: number
}

/**
 * 内置 `flex` 布局的容器级配置，配置到 `layout` 对象时与 `type: 'flex'` 平铺传入。
 *
 * 容器固定为横向排列、自动换行、整体左对齐、行内顶对齐。
 */
export interface SFormFlexLayoutProps {
  /** `maxRows` 生效且存在溢出项时是否显示展开/收起切换按钮；缺省为 `true`。 */
  collapsible?: boolean
  /**
   * 逻辑列数，作为元素级 `span` 与 `offset` 宽度的换算基准，支持固定正整数或响应式断点对象；缺省为 `1`。
   * 按列换算时自动扣除水平间距，使元素边界与等分列对齐。
   */
  cols?: number | SFormResponsiveColumns
  /** 展开/收起按钮文案，格式为 `[展开文案, 收起文案]`；缺省使用当前语言包文案（中文为 `['展开更多', '收起']`）。 */
  expandText?: [string, string]
  /** 布局间距；传单个值时同时作用于水平与垂直间距，传二元组时依次表示 `[水平间距, 垂直间距]`（数字按 `px` 处理）。 */
  gap?: [number | string, number | string] | number | string
  /** 元素未声明 `width` 与 `span` 时的默认宽度（如 `240`、`'50%'`，数字按 `px` 处理）。 */
  itemWidth?: number | string
  /** 最大可见行数（须为正数），按各元素宽度占比模拟换行后计算；超出项以 `display: none` 折叠隐藏，仍保持挂载并参与校验。 */
  maxRows?: number
}

/**
 * 内置 `flex` 布局下单个字段或分组节点的 `layoutConfig` 配置。
 *
 * 宽度解析优先级：`width` > `span` > 容器 `itemWidth` > 默认 1 列。
 */
export interface SFormFlexItemLayout {
  /** 元素最大宽度 CSS 约束（数字按 `px` 处理）。 */
  maxWidth?: number | string
  /** 元素最小宽度 CSS 约束（数字按 `px` 处理）。 */
  minWidth?: number | string
  /** 左侧空出的逻辑列数（相对容器 `cols` 换算为 `margin-left`）；缺省为 `0`。 */
  offset?: number
  /** 占据的逻辑列数（相对容器 `cols` 换算宽度）；缺省为 `1`。 */
  span?: number
  /** 元素显式宽度（如 `240`、`'50%'`，数字按 `px` 处理），设置后优先于 `span` 与容器 `itemWidth`。 */
  width?: number | string
}

/**
 * 已注册布局的类型映射表，每个布局登记容器级（`container`）与元素级（`item`）两层配置类型。
 *
 * 默认内置 `flex` 与 `grid` 布局，通过 TypeScript 声明合并与运行时 `registerSFormLayout` 配套扩展。
 *
 * @example
 * ```ts
 * import type { DeclareSFormLayout } from './types'
 *
 * declare module './types' {
 *   interface SFormLayoutRegistry extends DeclareSFormLayout<
 *     'tabs',
 *     {
 *       container: { defaultTab?: string; tabs: Array<{ label: string; value: string }> }
 *       item: { tab: string }
 *     }
 *   > {}
 * }
 * ```
 */
export interface SFormLayoutRegistry {
  /** 内置弹性换行布局的类型映射。 */
  flex: {
    /** 容器级 `flex` 布局配置类型。 */
    container: SFormFlexLayoutProps
    /** 元素级 `flex` 布局配置（`layoutConfig`）类型。 */
    item: SFormFlexItemLayout
  }
  /** 内置网格布局的类型映射。 */
  grid: {
    /** 容器级 `grid` 布局配置类型。 */
    container: SFormGridLayoutProps
    /** 元素级 `grid` 布局配置（`layoutConfig`）类型。 */
    item: SFormGridItemLayout
  }
}

/**
 * 已注册布局的类型标识联合类型，来源于 {@link SFormLayoutRegistry} 的键集合。
 */
export type SFormLayoutType = keyof SFormLayoutRegistry

/**
 * 声明合并辅助工具类型，将自定义布局标识 `K` 映射到 `{ container, item }` 两层配置类型 `P`，供 `interface SFormLayoutRegistry extends ...` 使用。
 */
export type DeclareSFormLayout<K extends string, P> = { [Key in K]: P }

/**
 * schema 节点上 `layoutConfig` 的联合类型，聚合所有已注册布局的元素级配置，运行时由父级布局组件解释。
 */
export type SFormItemLayout = {
  [K in SFormLayoutType]: SFormLayoutRegistry[K]['item']
}[SFormLayoutType]

/**
 * 内置布局的类型标识联合类型；内置布局的容器参数平铺在布局配置对象顶层。
 */
export type SFormBuiltinLayoutType = 'flex' | 'grid'

/**
 * 表单根级或分组容器的布局配置对象。
 *
 * - 内置 `grid` / `flex` 布局：容器参数与 `type` 平铺在同一层级，如 `{ type: 'grid', cols: 2, maxRows: 4 }`。
 * - 自定义布局：容器参数收拢在 `params` 字段下，如 `{ type: 'tabs', params: { tabs: [...] } }`。
 */
export type SFormLayoutConfig =
  | {
      [K in Exclude<SFormLayoutType, SFormBuiltinLayoutType>]: {
        /** 自定义布局的容器级配置参数，运行时透传为布局组件的 props。 */
        params?: SFormLayoutRegistry[K]['container']
        /** 已在类型层声明的自定义布局类型标识。 */
        type: K
      }
    }[Exclude<SFormLayoutType, SFormBuiltinLayoutType>]
  | {
      [K in SFormBuiltinLayoutType]: {
        /** 内置布局类型标识。 */
        type: K
      } & SFormLayoutRegistry[K]['container']
    }[SFormBuiltinLayoutType]
  | {
      /** 动态自定义布局的容器级配置参数，运行时透传为布局组件的 props。 */
      params?: Record<string, unknown>
      /** 自定义布局类型标识。 */
      type: Exclude<string, SFormBuiltinLayoutType>
    }

/**
 * 表单字段 schema 条目的公共配置基类，定义字段路径、标签、显隐、校验规则、布局与透传属性。
 */
export interface SFormSchemaItemBase {
  /** 初始缺省值；挂载、schema 变更且对应路径值为 `undefined` 时自动写入，调用 `reset()` 时恢复。 */
  defaultValue?: unknown
  /**
   * 上游依赖字段路径列表；任一上游字段经用户输入变化后，本字段自动调度 `change` 校验（程序化 `setFieldValue` / `setValues` 不触发）。
   */
  dependencies?: string[]
  /**
   * 字段值路径，支持点分路径访问嵌套对象或数组元素（如 `'user.name'`、`'items.0.qty'`）；校验状态与错误定位均以 `field` 为键。
   */
  field: string
  /** 结构判别字段；普通字段条目保持缺省，用于与分组节点（{@link SFormGroupSchema}）区分。 */
  group?: never
  /**
   * 字段下方的手动帮助文案；设置后覆盖状态层校验消息展示。若同时配置了 `itemProps.help`，以 `itemProps.help` 为准。
   */
  help?: string
  /**
   * 声明式显隐控制，支持布尔值或基于实时表单值计算的函数。隐藏字段跳过渲染与校验，其值仍保留在内部表单状态中。
   */
  hidden?: boolean | SFormHiddenResolver
  /** 节点唯一标识，与同表单内所有字段及分组共享命名空间（重复时抛出错误）；缺省时取 `field` 值。 */
  id?: string
  /** 透传至外层表单项容器（如 `t-form-item`）的 props。 */
  itemProps?: Record<string, unknown>
  /** 透传至外层表单项容器（如 `t-form-item`）的插槽配置。 */
  itemSlots?: SFormSlotConfig
  /** 表单项标签文案的快捷配置；缺省时回落 `itemProps.label`。 */
  label?: string
  /** 该字段在父级布局中的位置与尺寸配置，由父级布局组件解释。 */
  layoutConfig?: SFormItemLayout
  /** 显式控制必填星号显示；缺省时在表单级 `requiredMark` 未固定且 `rules` 包含 `required: true` 规则时自动显示星号。 */
  required?: boolean
  /** 字段校验规则列表，格式与 TDesign `FormRule` 一致，由 `SForm` 状态层按 `change` / `blur` / 全量时机调度执行。 */
  rules?: Record<string, unknown>[]
  /**
   * 手动覆盖字段校验展示状态；缺省时由状态层按 `validating` → `error` → `warning` 优先级自动推导。
   */
  status?: SFormValidateStatus
}

/**
 * 单个表单字段的 schema 配置；`type` 字面量决定 `props` 的精确类型提示。
 */
export type SFormSchemaItem = {
  [K in SFormComponentType]: {
    /** 透传至表单控件的 props（含 `onBlur`、`onUpdate:modelValue` 等事件回调；值绑定与状态联动由 `SForm` 包装后合并调用）。 */
    props?: SFormItemProps<K>
    /** 透传至表单控件的插槽配置。 */
    slots?: SFormSlotConfig
    /** 已注册表单控件的类型标识。 */
    type: K
  } & SFormSchemaItemBase
}[SFormComponentType]

/**
 * 表单结构声明列表，由普通字段条目与嵌套分组节点组成。
 */
export type SFormSchema = SFormSchemaNode[]

/**
 * 分组节点，提供嵌套布局容器与整组显隐联动能力，以 `group` 对象作为结构判别标记。
 *
 * 分组仅作用于布局与显隐结构，不产生额外数据层级，子节点的 `field` 仍按全局路径读写表单值。
 */
export interface SFormGroupSchema {
  /** 分组内容与内部布局配置，同时作为区分分组节点与普通字段的判别属性。 */
  group: {
    /** 分组内的子节点列表，支持普通字段条目与多层嵌套分组。 */
    children: SFormSchemaNode[]
    /** 分组内部的布局配置对象或布局类型简写；缺省为 `{ type: 'grid' }`。 */
    layout?: SFormLayoutConfig | SFormLayoutType
  }
  /**
   * 声明式显隐控制，支持布尔值或基于实时表单值计算的函数。隐藏分组连同其所有子孙节点跳过渲染与校验，内部表单值保留。
   */
  hidden?: boolean | SFormHiddenResolver
  /** 分组唯一标识（必填），与表单内所有字段 `id` 共享同一命名空间，并用于嵌套布局的 `reveal` 定位链。 */
  id: string
  /** 该分组节点在父级布局中的位置与尺寸配置，由父级布局组件解释。 */
  layoutConfig?: SFormItemLayout
}

/**
 * 表单 schema 树中的单个节点，可为分组节点（{@link SFormGroupSchema}）或普通字段条目（{@link SFormSchemaItem}）。
 */
export type SFormSchemaNode = SFormGroupSchema | SFormSchemaItem

/* ------------------------------------------------------------------ */
/* 布局组件运行时契约                                                   */
/* ------------------------------------------------------------------ */

/**
 * 表单传递给布局组件 `items` prop 的单个待排布项描述。
 */
export interface SFormLayoutItem {
  /** 条目唯一标识；普通字段对应 `item.field`，分组节点对应 `group.id`。 */
  field: string
  /** 该条目的元素级布局配置，由当前布局组件解释。 */
  layoutConfig?: SFormItemLayout
  /** 渲染该条目的函数；处于隐藏状态时返回 `null`。 */
  render: () => VNodeChild
  /** 该条目当前是否可见；为 `false` 时布局组件跳过排布。 */
  visible: boolean
}

/**
 * 布局组件通过 `expose` 暴露给 `SForm` 的交互句柄。
 */
export interface SFormLayoutHandle {
  /**
   * 将目标字段或子分组展现到可视区域（如切换标签页、展开折叠区并滚动定位）。
   *
   * @param field - 目标字段路径或直接子分组的 `id`。
   * @returns 返回 `true` 表示当前层已处理定位；返回 `false` 或未实现时，`SForm` 回退为 DOM 滚动定位。
   */
  reveal?: (field: string) => boolean
}

/* ------------------------------------------------------------------ */
/* SForm 组件                                                          */
/* ------------------------------------------------------------------ */

/**
 * `SForm` 表单组件的 props 配置。
 *
 * @example
 * ```ts
 * const schema: SFormSchema = [
 *   {
 *     field: 'name',
 *     label: '名称',
 *     rules: [{ required: true }],
 *     type: 'input',
 *   },
 * ]
 * ```
 */
export interface SFormProps {
  /**
   * 表单级禁用开关；为 `true` 时级联禁用全部字段控件（含自定义控件），优先级高于字段级 `props.disabled`。
   * 缺省时回落 `formProps.disabled`；表单未禁用时各字段可单独控制禁用状态。
   */
  disabled?: boolean
  /** 透传至底层表单容器（如 `t-form`）的 props（如 `labelWidth`、`labelAlign`、`requiredMark`、`showErrorMessage`）；缺省为 `{}`。 */
  formProps?: Record<string, unknown>
  /** 表单根级布局配置对象或布局类型简写（如 `'grid'`、`{ type: 'flex', cols: 2 }`）；缺省为 `{ type: 'grid' }`。 */
  layout?: SFormLayoutConfig | SFormLayoutType
  /**
   * 表单受控值（支持 `v-model`）；缺省为 `{}`。
   * 外部值变化会整体同步进内部状态（含移除外部已删除的顶层键），内部编辑通过 `update:modelValue` 派发深拷贝快照。
   */
  modelValue?: SFormValues
  /**
   * 是否在 `getValues()`、`update:modelValue` 与 `submit` 输出快照中剔除当前隐藏字段（含隐藏分组下全部子字段）的值，并级联移除因此变空的普通对象父级；缺省为 `false`。
   * 内部状态始终保留隐藏字段值，字段重新显示时自动恢复原值。
   */
  omitHiddenValues?: boolean
  /**
   * 表单级只读开关；为 `true` 时级联为全部字段控件开启只读态，优先级高于字段级 `props.readonly`。
   * 缺省时回落 `formProps.readonly`。
   */
  readonly?: boolean
  /** 表单字段与分组结构声明列表。 */
  schema: SFormSchema
}

/**
 * `SForm` 组件通过模板 `ref` 暴露的实例方法集合。
 *
 * @example
 * ```ts
 * const formRef = ref<SFormInstance>()
 *
 * async function handleSave() {
 *   const values = await formRef.value?.submit()
 *   console.log(values)
 * }
 * ```
 */
export interface SFormInstance {
  /**
   * 清空指定字段的校验消息及底层表单校验状态；缺省 `fields` 时清空全部字段。
   *
   * @param fields - 待清空校验状态的字段路径列表。
   */
  clearValidate(fields?: string[]): void
  /**
   * 获取指定字段的错误消息列表副本；无错误时返回空数组。
   *
   * @param field - 目标字段路径。
   */
  getFieldError(field: string): string[]
  /**
   * 获取指定字段对应表单控件的组件实例或 DOM 引用；未挂载时返回 `undefined`。
   *
   * @param field - 目标字段路径。
   */
  getFieldRef(field: string): unknown
  /**
   * 批量获取字段错误消息映射（仅包含存在错误消息的字段）；缺省 `fields` 时遍历全部已有状态记录的字段。
   *
   * @param fields - 待查询的字段路径列表。
   */
  getFieldsError(fields?: string[]): Record<string, string[]>
  /**
   * 获取指定字段的响应式状态（含 `touched`、`validating`、`errorMessages`、`warningMessages`）；尚未建档的字段返回共享只读空态。
   *
   * @param field - 目标字段路径。
   */
  getFieldState(field: string): SFormFieldState
  /**
   * 获取指定字段的警告消息列表副本（警告不阻塞提交）；无警告时返回空数组。
   *
   * @param field - 目标字段路径。
   */
  getFieldWarnings(field: string): string[]
  /**
   * 获取当前表单值的深拷贝快照（与内部响应式状态断开引用）；开启 `omitHiddenValues` 时剔除隐藏字段值。
   */
  getValues(): SFormValues
  /**
   * 批量检查字段是否已被用户操作过；`fields` 缺省时检查 schema 全部字段。
   *
   * @param fields - 待检查的字段路径列表。
   * @param allTouched - 为 `true` 时要求目标字段全部被操作过才返回 `true`；缺省或为 `false` 时任一被操作即返回 `true`。
   */
  isFieldsTouched(fields?: string[], allTouched?: boolean): boolean
  /**
   * 判断指定字段是否已被用户通过控件输入操作过。
   *
   * @param field - 目标字段路径。
   */
  isFieldTouched(field: string): boolean
  /**
   * 清空当前表单值并按各字段 `defaultValue` 重新补齐，同时重置全部字段状态与校验结果，并派发 `update:modelValue`。
   */
  reset(): void
  /**
   * 手动将指定字段定位到可视区域；优先沿祖先分组与根布局委托 `reveal` 链，任一层未处理时回退为 DOM 平滑滚动定位。
   *
   * @param field - 目标字段路径。
   */
  revealField(field: string): void
  /**
   * 以增量方式手动写入字段的错误消息、警告消息或 `touched` 标记（传空数组清空对应消息）；不触发规则校验。
   *
   * @param field - 目标字段路径。
   * @param patch - 待合并的状态增量。
   */
  setFieldState(field: string, patch: SFormFieldStatePatch): void
  /**
   * 按字段路径设置单个字段的值，清除该路径及其子路径的已有校验消息，并派发 `update:modelValue`；不置位 `touched`。
   *
   * @param field - 目标字段路径（支持点分路径）。
   * @param value - 写入的新值。
   */
  setFieldValue(field: string, value: unknown): void
  /**
   * 批量写入多个字段的值（键支持点分路径），清除对应路径及其子路径的已有校验消息，并派发一次 `update:modelValue`；不置位 `touched`。
   *
   * @param partial - 字段路径到新值的映射对象。
   */
  setValues(partial: SFormValues): void
  /**
   * 执行全量校验；通过时派发 `submit` 事件并 resolve 当前值快照，失败时以 {@link SFormValidateResult} reject。
   */
  submit(): Promise<SFormValues>
  /**
   * 校验可见字段（匹配全部触发时机的规则）；失败时自动定位到按 schema 顺序排在首位的错误字段。表单未挂载时抛出错误。
   *
   * @param options - 校验范围与模式选项。
   */
  validate(options?: SFormValidateOptions): Promise<SFormValidateResult>
  /**
   * {@link validate} 的别名方法，参数与行为完全一致。
   *
   * @param options - 校验范围与模式选项。
   */
  validateFields(options?: SFormValidateOptions): Promise<SFormValidateResult>
}
