import type { Point } from './geometry'
/**
 * 文档模型类型定义。
 *
 * 设计器的全部状态都以这组纯数据结构表达，解析器（HTML / PDF / 任意自定义）
 * 只依赖这组结构，不依赖任何 UI 代码。
 */

import { trans } from '../locales/runtime'

/** 元素节点的唯一标识。 */
export type ElementId = string

/**
 * 元素节点，坐标与尺寸单位一律为毫米（mm），角度为度（deg）。
 *
 * 几何以「定界框」或「点集」两种方式之一表达：
 * - 普通元素：x/y/width/height + rotation（绕中心旋转）；
 * - 点驱动元素（线 / 钢笔路径等，见 ElementDefinition.pointBased）：
 *   points 为页面坐标顶点序列（真身），x/y/width/height 恒等于点集的
 *   轴对齐包围盒，rotation 恒为 0（方向由点集自身表达）。
 */
export interface ElementNode {
  /**
   * 结构化数据绑定（键为 `props` 键名，值为绑定路径）。
   * 字符串类绑定直接写在属性值中（内嵌 `{{ 路径 }}` 表达式），
   * 此映射用于结构化数据绑定，如表格行数据 `{ rows: 'items' }`。
   */
  bindings?: Record<string, string>
  /** 元素高度（mm）；点驱动元素为点集包围盒高度。 */
  height: number
  /** 元素在文档内的唯一标识。 */
  id: ElementId
  /** 是否锁定；锁定时禁止在画布上选中拖动与编辑。 */
  locked: boolean
  /** 图层名称，在图层面板中显示。 */
  name: string
  /** 不透明度，取值范围 `0`（完全透明）至 `1`（完全不透明）。 */
  opacity: number
  /** 点驱动元素的顶点序列（页面坐标，单位 mm）；定界框元素省略此项。 */
  points?: Point[]
  /** 类型专属属性，由对应 {@link ElementDefinition} 解释与归一化。 */
  props: Record<string, unknown>
  /** 旋转角度（°），绕元素中心顺时针为正；点驱动元素恒为 `0`。 */
  rotation: number
  /** 元素类型标识，对应元素注册表中的 `ElementDefinition.type`。 */
  type: string
  /** 是否可见；为 `false` 时在画布与打印输出中均隐藏。 */
  visible: boolean
  /** 元素宽度（mm）；点驱动元素为点集包围盒宽度。 */
  width: number
  /** 元素左上角相对所属页面左上角的 X 坐标（mm）。 */
  x: number
  /** 元素左上角相对所属页面左上角的 Y 坐标（mm）。 */
  y: number
}

/** 三类组共用的展示与编辑状态。 */
export interface GroupPresentation {
  /** 图层面板颜色标签（CSS 十六进制色值）。 */
  color?: string
  /** 组级锁定，不改写成员自身的锁定状态。 */
  locked?: boolean
  /** 组级显隐，不改写成员自身的可见状态。 */
  visible?: boolean
}

/** 容器内叠放连续、可嵌套的普通图层组；元素保持扁平存储。 */
export interface ElementGroup extends GroupPresentation {
  /** 全部后代元素 ID（含嵌套子组的元素），在所属容器 `elements` 中连续排列。 */
  elementIds: ElementId[]
  /** 图层组唯一标识。 */
  id: string
  /** 图层组显示名称。 */
  name: string
  /** 所属元素容器（页面或页面模板容器）ID。 */
  pageId: string
  /** 父图层组 ID；省略时位于容器顶层。 */
  parentId?: string
}

/** 元素布局更新条目：目标元素 ID 与要应用的几何补丁。 */
export interface ElementLayoutPatch {
  /** 目标元素 ID。 */
  id: ElementId
  /** 要应用到该元素的属性补丁。 */
  patch: Partial<ElementNode>
}

/** 页面参考线：编辑时的对齐辅助线，不参与打印输出。 */
export interface Guide {
  /** 参考线唯一标识。 */
  id: string
  /** 参考线方向：`'horizontal'` 为水平线，`'vertical'` 为垂直线。 */
  orientation: 'horizontal' | 'vertical'
  /** 距页面左边缘（`vertical`）或上边缘（`horizontal`）的距离（mm）。 */
  position: number
}

/** 页面页边距（mm）。 */
export interface PageMargins {
  /** 下边距（mm）。 */
  bottom: number
  /** 左边距（mm）。 */
  left: number
  /** 右边距（mm）。 */
  right: number
  /** 上边距（mm）。 */
  top: number
}

/** 单个打印页面：具有物理尺寸（mm）、背景、元素与参考线的打印单元。 */
export interface PageNode {
  /** 页面背景色（CSS 颜色值）。 */
  background: string
  /** 元素数组，索引顺序即叠放顺序，索引 `0` 在最底层。 */
  elements: ElementNode[]
  /** 页面上的编辑参考线列表。 */
  guides: Guide[]
  /** 页面高度（mm）。 */
  height: number
  /** 页面唯一标识。 */
  id: string
  /** 页面页边距（mm）；省略时表示无边距。 */
  margins?: PageMargins
  /** 页面显示名称。 */
  name: string
  /**
   * 页面左上角在画布全局空间中的位置（mm）；省略时按画布排列方式自动布局。
   * 仅决定页面放置位置，元素与参考线坐标始终相对页面左上角。
   */
  position?: {
    /** 页面左上角在画布全局空间中的 X 坐标（mm）。 */
    x: number
    /** 页面左上角在画布全局空间中的 Y 坐标（mm）。 */
    y: number
  }
  /** 关联的页面模板（{@link PageTemplate}）ID；省略时应用内置空白模板。 */
  templateId?: string
  /** 页面宽度（mm）。 */
  width: number
}

/**
 * 页面模板：一组可被多个页面实时引用的页面内容（元素 / 参考线 / 背景），
 * 用于统一页眉页脚、背景等跨页面内容——与"文档即打印模板"（renderPrintTemplate）
 * 的 Template 概念不同，本类型只描述页面级母版。
 */
export interface PageTemplate {
  /** 模板背景色（实时作用于所有应用页）；省略时沿用模板页面背景。 */
  background?: string
  /** 基准模板 ID：继承其元素与背景，形成模板继承链。 */
  baseTemplateId?: string
  /** 是否为内置空白模板；内置模板不可删除，页面缺省应用。 */
  builtin?: boolean
  /** 偶数页模板页；启用双面布局（`facingPages`）后偶数页使用。 */
  evenPage?: PageNode
  /** 偶数页是否应用本模板；省略时默认应用。 */
  evenPages?: boolean
  /** 是否启用双面布局：奇偶页分别使用 `page` 与 `evenPage`。 */
  facingPages?: boolean
  /** 页面模板唯一标识。 */
  id: string
  /** 页面模板显示名称。 */
  name: string
  /** 奇数页是否应用本模板；省略时默认应用。 */
  oddPages?: boolean
  /** 元素内部资源归属声明：标明该模板由特定元素托管，不进入普通模板目录。 */
  owner?: {
    /** 托管该模板的源元素 ID。 */
    elementId: string
    /** 模板用途标识（如表格延续页）。 */
    purpose: string
  }
  /** 模板内容容器：复用 {@link PageNode} 表达元素与参考线，约定 `page.id === template.id`。 */
  page: PageNode
  /** 模板运行所必需的元素清单，统一约束删除、隐藏与类型修改。 */
  requiredElements?: {
    /** 必需元素的 ID。 */
    elementId: string
    /** 必需元素允许的元素类型标识。 */
    type: string
  }[]
}

/** 打印文档（设计器的输入与输出、解析器的输入）。 */
export interface PrintDocument {
  /** 模板级数据源声明列表，描述可供绑定的数据结构与示例数据。 */
  dataSources?: DataSource[]
  /** 图层组集合，组织成员并控制其组级显隐。 */
  elementGroups?: ElementGroup[]
  /** 跟随块集合，描述跟随目标元素或区块动态排布的布局关系。 */
  followBlocks?: FollowBlock[]
  /** 文档名称。 */
  name: string
  /** 页面列表；有效文档至少包含一页。 */
  pages: PageNode[]
  /** 解析器版本标记；省略时使用初始版本。 */
  parserVersion?: string
  /** 循环区块集合，渲染时按绑定的数组数据展开为多副本或多页。 */
  repeatGroups?: RepeatGroup[]
  /** 页面模板集合（含内置空白模板），渲染时被页面实时引用。 */
  templates?: PageTemplate[]
  /** 文档模型版本号。 */
  version: string
}

/** 跟随块的目标引用：单个元素、循环区块或另一个跟随块。 */
export type LayoutTarget =
  | {
      /** 目标元素 ID。 */
      id: string
      /** 目标种类：单个元素。 */
      kind: 'element'
    }
  | {
      /** 目标循环区块 ID。 */
      id: string
      /** 目标种类：循环区块。 */
      kind: 'repeatGroup'
    }
  | {
      /** 目标跟随块 ID。 */
      id: string
      /** 目标种类：另一个跟随块。 */
      kind: 'followBlock'
    }

/**
 * 跟随块：一组元素始终排布在目标下方、与目标保持固定垂直间距的布局关系。
 * 目标可以是元素、循环区块或另一个跟随块。
 */
export interface FollowBlock extends GroupPresentation {
  /** 区块成员元素 ID 列表（与目标位于同一页面）。 */
  elementIds: string[]
  /** 与目标底部的垂直间距（mm）。 */
  gap: number
  /** 跟随块唯一标识。 */
  id: string
  /** 跟随块显示名称。 */
  name: string
  /** 所属页面 ID。 */
  pageId: string
  /** 跟随的布局目标。 */
  target: LayoutTarget
}

/* ------------------------------------------------------------------ */
/* 数据源（Data Source）：模板级，与具体组件无关。                      */
/* 数据源既可提供真实示例数据（sampleData），也可只声明结构（schema），  */
/* 保证没有真实订单数据时设计器依然知道有哪些字段可供绑定。              */
/* ------------------------------------------------------------------ */

/** 数据源字段类型清单。 */
export const SCHEMA_FIELD_TYPES = [
  'string',
  'number',
  'boolean',
  'date',
  'object',
  'array',
] as const

/** 数据源字段类型，取值见 {@link SCHEMA_FIELD_TYPES}。 */
export type SchemaFieldType = (typeof SCHEMA_FIELD_TYPES)[number]

/** 数据源字段树节点：`object` 与 `array` 通过 `children` 描述下级结构。 */
export interface DataSourceField {
  /** `object` 的子字段列表或 `array` 的元素字段列表。 */
  children?: DataSourceField[]
  /** 字段显示名称（用于字段树与绑定选择器展示）；省略时直接显示 `name`。 */
  label?: string
  /** 字段键名，对应绑定路径中的当前段。 */
  name: string
  /** 字段值类型。 */
  type: SchemaFieldType
}

/**
 * 数据源：模板级数据声明，`key` 对应打印输入（`input`）的顶层键。
 * 可提供示例数据（`sampleData`）供设计时数据预览，或仅以 `schema` 声明字段结构。
 */
export interface DataSource {
  /** 数据源补充说明文案。 */
  description?: string
  /** 唯一根键，即绑定表达式的首段（打印输入 `input` 的顶层键），如 `'order'`、`'items'`。 */
  key: string
  /** 数据源显示名称，在数据源管理与绑定选择器中展示。 */
  label: string
  /** 示例数据，用于设计时数据预览与打印预览默认输入。 */
  sampleData?: unknown
  /** 对象的子字段或数组项字段树；标量类型省略此项。 */
  schema?: DataSourceField[]
  /** 数据源根值类型。 */
  type: SchemaFieldType
}

/**
 * 循环区块：一组扁平页面元素 + 绑定的数组路径。
 * 渲染时每个数组元素生成一份副本（copy #0 保持原位），按方向平铺，
 * 超出页高自动分页；非成员元素只保留在所属页面，跨页公共内容由页面模板提供。
 */
export interface RepeatGroup extends GroupPresentation {
  /** 绑定的数组路径（不含 `{{ }}`），如 `'items'`。 */
  collection: string
  /** 网格模式下的列数。 */
  columns: number
  /**
   * 副本排布方向：
   * - `'vertical'`：纵向依次排列；
   * - `'grid'`：按 `columns` 网格平铺；
   * - `'page'`：每条数据独占一页并保持设计位置。
   */
  direction: 'grid' | 'page' | 'vertical'
  /** 区块成员元素 ID 列表（同一页面上的扁平元素子集）。 */
  elementIds: string[]
  /** 网格模式下的列间距（mm）。 */
  gapX: number
  /** 副本间的垂直间距（mm）。 */
  gapY: number
  /** 循环区块唯一标识。 */
  id: string
  /** 循环区块显示名称。 */
  name: string
  /** 所属页面 ID。 */
  pageId: string
  /**
   * 跨页续排时的起始纵坐标模式；缺省为 `'fixed'`。
   * - `'fixed'`：延续页回到设计时的原始起始 Y；
   * - `'flow'`：延续页从页面内容区顶部（上页边距之后）开始续排。
   */
  positionMode?: 'fixed' | 'flow'
}

/** 纸张尺寸（mm）。 */
export interface PageSize {
  /** 纸张高度（mm）。 */
  height: number
  /** 纸张宽度（mm）。 */
  width: number
}

/** 水平对齐方式。 */
export type HorizontalAlign = 'center' | 'left' | 'right'
/** 垂直对齐方式。 */
export type VerticalAlign = 'bottom' | 'middle' | 'top'
/** 描边样式：实线、虚线或点线。 */
export type DashStyle = 'dashed' | 'dotted' | 'solid'

/** 常用纸张预设，页面设置对话框使用；允许运行时扩展 */
export const PAGE_PRESETS: { height: number; label: string; width: number }[] =
  [
    {
      height: 297,
      get label() {
        return trans('core.types.a4Portrait')
      },
      width: 210,
    },
    {
      height: 210,
      get label() {
        return trans('core.types.a4Landscape')
      },
      width: 297,
    },
    {
      height: 210,
      get label() {
        return trans('core.types.a5Portrait')
      },
      width: 148,
    },
    {
      height: 279.4,
      get label() {
        return trans('core.types.letter')
      },
      width: 215.9,
    },
    {
      height: 200,
      get label() {
        return trans('core.types.receipt80mm')
      },
      width: 80,
    },
    {
      height: 160,
      get label() {
        return trans('core.types.receipt58mm')
      },
      width: 58,
    },
  ]

/* ------------------------------------------------------------------ */
/* 属性面板（Inspector）的 Schema 类型：控制栏完全由 Schema 驱动，       */
/* 新元素只需声明字段即可获得完整的属性编辑能力。                        */
/* ------------------------------------------------------------------ */

/** 属性面板支持的控件类型注册表，键名即 {@link InspectorFieldType}。 */
export interface InspectorFieldTypeRegistry {
  /** 布尔开关控件。 */
  boolean: true
  /** 颜色选择控件。 */
  color: true
  /** 图标单选控件。 */
  iconChoice: true
  /** 图片上传与预览控件。 */
  image: true
  /** 数值输入控件。 */
  number: true
  /** 以百分比显示 0 到 1 的不透明度滑块。 */
  opacity: true
  /** 下拉单选控件。 */
  select: true
  /** 单行文本输入控件（支持变量绑定）。 */
  string: true
  /** 表格列与结构配置控件。 */
  table: true
  /** 表格边框组合控件（模式 + 外框/内线/四边独立，支持单边模式）。 */
  tableBorders: true
  /** 表格溢出延续页的布局设置控件。 */
  tableContinuationLayout: true
  /** 表格数据预览控件（只读，按 `bindings.rows` 解析示例数据）。 */
  tableDataPreview: true
  /** 表格继承样式覆盖控件（控制字体、字号、对齐等覆盖项）。 */
  tableInheritedStyle: true
  /** 表格单元格内边距，支持统一、分轴和四边设置。 */
  tablePadding: true
  /** 多行文本输入控件（支持变量绑定）。 */
  textarea: true
}

/** 属性面板字段控件类型，取值见 {@link InspectorFieldTypeRegistry}。 */
export type InspectorFieldType = keyof InspectorFieldTypeRegistry

/** 字段自定义取值访问器：覆盖字段从 `node.props[key]` 读写时的默认逻辑。 */
export interface InspectorValueAccessor {
  /** 从元素节点读取当前字段值。 */
  get: (node: ElementNode) => unknown
  /** 将新值转换为应用于元素节点的更新补丁。 */
  set: (node: ElementNode, value: unknown) => Partial<ElementNode>
}

/** 文本选区（字符下标区间，`end` 为排他边界）。 */
export interface InspectorTextSelection {
  /** 选区结束字符下标（不含该位置）。 */
  end: number
  /** 选区起始字符下标（含该位置）。 */
  start: number
}

/** 字段的数据绑定策略：定制绑定路径的读写与提示；未声明时使用默认表达式绑定。 */
export interface InspectorBinding {
  /** 是否允许把绑定表达式追加到现有值；缺省整值替换 */
  appendable?: boolean
  /** 把绑定路径格式化为提示文案 */
  formatHint?: (path: string) => string
  /** 判断元素上该字段当前是否存在绑定 */
  isBound?: (node: ElementNode, field: InspectorField) => boolean
  /** 绑定选择器的选择模式：字段（缺省）或集合 */
  mode?: 'collection' | 'field'
  /** 读取元素上该字段的主绑定路径 */
  read?: (node: ElementNode, field: InspectorField) => string
  /** 读取元素上该字段的全部绑定路径 */
  readPaths?: (node: ElementNode, field: InspectorField) => string[]
  /** 把绑定路径写回元素并返回元素补丁；`mode: 'append'` 时在选区处追加 */
  write?: (
    node: ElementNode,
    field: InspectorField,
    path: string,
    mode: 'append' | 'replace',
    selection?: InspectorTextSelection,
  ) => Partial<ElementNode>
}

/** 属性面板单选控件的选项。 */
export interface InspectorFieldOption {
  /** 图标单选控件使用的设计器图标名；省略时显示选项文案。 */
  icon?: string
  /** 选项显示文案。 */
  label: string
  /** 选项对应的实际值。 */
  value: number | string
}

/**
 * 属性面板字段描述：由元素定义声明，属性面板与工具选项栏据此渲染编辑控件。
 */
export interface InspectorField {
  /** 是否为高级字段；为 `true` 时在右侧属性面板折叠隐藏，在元素设置弹窗中展示。 */
  advanced?: boolean
  /** 多选同类型元素时是否允许批量编辑该字段。 */
  batchEditable?: boolean
  /** 是否支持数据绑定；为 `true` 时属性面板显示绑定按钮。 */
  bindable?: boolean
  /** 自定义数据绑定读写策略；省略时使用默认绑定表达式机制。 */
  binding?: InspectorBinding
  /** 透传给底层表单控件的额外 props。 */
  controlProps?: Record<string, unknown>
  /** 动态禁用条件：返回 `true` 时控件呈禁用态。 */
  disabledIf?: (props: Record<string, unknown>) => boolean
  /**
   * 动态计算字段反馈。编辑时以候选节点和当前节点调用；返回 `error` 会拒绝此次输入。
   * 属性面板也使用它展示当前节点的错误、帮助或变更提示。
   */
  feedback?: (
    node: ElementNode,
    previousNode?: ElementNode,
  ) => {
    /** 错误提示文案。 */
    error?: string
    /** 辅助说明文案。 */
    help?: string
    /** 状态信息文案。 */
    info?: string
  }
  /** 字段下方的灰色说明文字。 */
  help?: string
  /** 图标单选字段的独立继承操作；缺少统一的生效值时不高亮方向。 */
  iconChoiceInheritance?: {
    getEffectiveValue: (node: ElementNode) => number | string | undefined
    label: string
    /** 选择继承时写入的值，缺省写入 `undefined`。 */
    value?: number | string
  }
  /** 对应元素 `props` 上的键名。 */
  key: string
  /** 字段显示标签。 */
  label: string
  /** `number` 类型字段允许的最大值。 */
  max?: number
  /** `number` 类型字段允许的最小值。 */
  min?: number
  /** 文本类字段是否允许换行显示（如多行变量文本输入）。 */
  multiline?: boolean
  /** 数值输入可选的预设值，仍允许录入范围内的其他值。 */
  numberPresets?: readonly number[]
  /** `select` 类型字段的可选列表。 */
  options?: InspectorFieldOption[]
  /** 短选项下拉框可与相邻紧凑字段并排显示在侧栏卡片中。 */
  panelCompact?: boolean
  /** 独立字段的侧栏快捷开关：读写同一字段，完整设置保留原控件。 */
  panelToggle?: {
    active: readonly (number | string)[]
    icon?: string
    label: string
    off: number | string
    on: number | string
  }
  /** `string` / `textarea` 类型字段的占位提示文案。 */
  placeholder?: string
  /** 复合字段分组外观：`'group'` 沿用外部对齐线，`'inset'` 使用独立边界与内部布局。 */
  presentation?: 'group' | 'inset'
  /** 动态显隐条件：返回 `false` 时该字段不渲染。 */
  showIf?: (props: Record<string, unknown>) => boolean
  /** 标签与控件是否上下堆叠排布；省略时仅 `textarea` 默认堆叠。 */
  stacked?: boolean
  /** `number` 类型字段的步进值。 */
  step?: number
  /** 选项栏标签：`hidden` 始终隐藏，`tooltip` 在下拉框有匹配项时用悬停提示代替。 */
  toolLabel?: 'hidden' | 'tooltip'
  /** 控件类型，决定渲染哪种编辑组件。 */
  type: InspectorFieldType
  /** 显示在数值输入右侧的单位后缀（如 `'mm'`、`'pt'`、`'°'`）。 */
  unit?: string
  /** 自定义取值访问器；省略时直接读写 `node.props[key]`。 */
  value?: InspectorValueAccessor
}

/** 属性面板分区：一组字段的组织单元，由元素定义声明。 */
export interface InspectorSection {
  /** 是否为高级分区；为 `true` 时整个分区归入高级配置，默认在元素设置弹窗展示。 */
  advanced?: boolean
  /** 分区内包含的字段列表。 */
  fields: InspectorField[]
  /** 表单外的区块说明，换行分隔各条提示。 */
  hint?: (node: ElementNode) => string
  /** 单选侧栏卡片布局。 */
  panel?: {
    columns?: 2 | 3
    /** 主任务字段键按展示顺序排列，可显式提升高级字段。 */
    primary?: readonly string[]
    /** 同一 id 的分区将其余可见字段合并到同一张侧栏卡片。 */
    secondary?: { id: string; title: string }
    title?: string
  }
  /** 所属元素设置弹窗的 Tab 标题；省略时归入基础 Tab。 */
  tab?: string
  /** 分区标题。 */
  title: string
  /** 卡片工作区的稳定分组、预览区域及搜索别名。 */
  workspace?: {
    choices?: { key: string; options: { label: string; value: string }[] }
    group: string
    /** 在卡片标题栏展示的紧凑字段键；仍在 fields 中声明和参与搜索。 */
    headerFields?: string[]
    id?: string
    keywords?: string[]
    region?: string
  }
}
