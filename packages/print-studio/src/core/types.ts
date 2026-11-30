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
   * 结构化数据绑定（键为 props 键名，值为绑定路径）。
   * 字符串类绑定通常直接写在 prop 值里（内嵌 {{ 路径 }} 表达式），
   * 此映射用于无法用字符串表达的结构：如表格 rows 绑定数组 { rows: 'items' }。
   */
  bindings?: Record<string, string>
  height: number
  id: ElementId
  locked: boolean
  /** 图层名称（图层面板显示） */
  name: string
  /** 不透明度 0 - 1 */
  opacity: number
  /** 点驱动元素的顶点序列（页面坐标 mm）；普通元素不设置 */
  points?: Point[]
  /** 类型专属属性，由元素定义（ElementDefinition）解释 */
  props: Record<string, unknown>
  /** 旋转角度，绕元素中心，顺时针为正；点驱动元素恒为 0 */
  rotation: number
  /** 元素类型，对应元素注册中心中的 definition.type */
  type: string
  visible: boolean
  width: number
  /** 元素左上角在页面内的 x 坐标（mm） */
  x: number
  /** 元素左上角在页面内的 y 坐标（mm） */
  y: number
}

/**
 * 元素组（图层组）：容器内一组在叠放顺序上连续的元素，可嵌套。
 *
 * 只表达成员关系，不改变元素的扁平存储与渲染——解析器、分页、循环区块等
 * 继续只看 elements 数组。成员连续性与嵌套一致性由 core/element-group.ts 维护。
 */
export interface ElementGroup {
  /** 全部后代元素 id（含嵌套子组的元素），在所属容器 elements 中连续排列 */
  elementIds: ElementId[]
  id: string
  name: string
  /** 所属元素容器（页面 / 页面模板容器）id */
  pageId: string
  /** 父组 id；缺省 = 位于容器顶层 */
  parentId?: string
}

/** 元素布局更新条目：目标元素 id 与要应用的几何补丁。 */
export interface ElementLayoutPatch {
  id: ElementId
  patch: Partial<ElementNode>
}

/** 页面参考线：编辑时的对齐辅助线，不参与打印输出。 */
export interface Guide {
  id: string
  orientation: 'horizontal' | 'vertical'
  /** 距页面左（vertical）/ 上（horizontal）边缘的距离，mm */
  position: number
}

/** 页面页边距（mm）。 */
export interface PageMargins {
  bottom: number
  left: number
  right: number
  top: number
}

/** 单个打印页面：具有物理尺寸（mm）、背景、元素与参考线的打印单元。 */
export interface PageNode {
  /** 页面背景色（CSS 颜色值） */
  background: string
  /** 元素数组，索引顺序即叠放顺序：索引 0 在最底层 */
  elements: ElementNode[]
  /** 编辑参考线 */
  guides: Guide[]
  /** 页面高度（mm） */
  height: number
  id: string
  /** 页边距（mm）；缺省无边距 */
  margins?: PageMargins
  name: string
  /**
   * 页面（画板）左上角在画布全局空间的位置，mm；缺省 = 按排列方式自动布局。
   * 仅决定页面放置位置，元素 / 参考线坐标始终相对页面左上角，不随之改变。
   */
  position?: { x: number; y: number }
  /** 页面模板（PageTemplate，作用同 InDesign 主页）id；缺省 = 内置空白模板 */
  templateId?: string
  /** 页面宽度（mm） */
  width: number
}

/**
 * 页面模板：一组可被多个页面实时引用的页面内容（元素 / 参考线 / 背景），
 * 用于统一页眉页脚、背景等跨页面内容——与"文档即打印模板"（renderPrintTemplate）
 * 的 Template 概念不同，本类型只描述页面级母版。
 */
export interface PageTemplate {
  /** 模板背景色（实时作用于所有应用页）；缺省 = 沿用模板页面背景 */
  background?: string
  /** 基准模板 id：继承其元素与背景，形成模板继承链 */
  baseTemplateId?: string
  /** 内置空白模板：不可删除，页面缺省应用 */
  builtin?: boolean
  /** 偶数页模板页；启用双面布局后偶数页使用 */
  evenPage?: PageNode
  /** 偶数页是否应用本模板；缺省应用 */
  evenPages?: boolean
  /** 是否启用双面布局：奇偶页分别使用不同模板页 */
  facingPages?: boolean
  id: string
  name: string
  /** 奇数页是否应用本模板；缺省应用 */
  oddPages?: boolean
  /** 元素内部资源由所属元素管理，不进入普通模板目录。 */
  owner?: { elementId: string; purpose: string }
  /** 模板内容容器：复用 PageNode 以复用元素编辑与反序列化能力（约定 page.id === 模板 id） */
  page: PageNode
  /** 模板运行所必需的元素；统一约束删除、隐藏和类型修改。 */
  requiredElements?: { elementId: string; type: string }[]
}

/** 打印文档（设计器的输入与输出、解析器的输入）。 */
export interface PrintDocument {
  /** 模板级数据源：定义数据从哪里来、结构是什么（渲染时由 input 注入真实数据） */
  dataSources?: DataSource[]
  /** 元素组（图层组）：成员关系层，不参与渲染输出 */
  elementGroups?: ElementGroup[]
  /** 跟随块：成员元素跟随目标（元素 / 区块）排布的布局关系 */
  followBlocks?: FollowBlock[]
  name: string
  /** 页面数组；有效文档至少包含一页 */
  pages: PageNode[]
  /** 解析器版本标记；缺省使用初始版本 */
  parserVersion?: string
  /** 模板级循环区块：渲染时按绑定的数组展开为多副本 / 多页 */
  repeatGroups?: RepeatGroup[]
  /** 页面模板集合（含内置空白模板）；渲染时被页面实时引用 */
  templates?: PageTemplate[]
  /** 文档模型版本号 */
  version: string
}

/** 跟随块的目标引用：单个元素、循环区块或另一个跟随块。 */
export type LayoutTarget =
  | { id: string; kind: 'element' }
  | { id: string; kind: 'followBlock' }
  | { id: string; kind: 'repeatGroup' }

/**
 * 跟随块：一组元素始终排布在目标下方、与目标保持固定垂直间距的布局关系。
 * 目标可以是元素、循环区块或另一个跟随块。
 */
export interface FollowBlock {
  /** 区块成员元素 id（与目标同页） */
  elementIds: string[]
  /** 与目标的垂直间距（mm） */
  gap: number
  id: string
  name: string
  /** 所属页面 id */
  pageId: string
  /** 跟随的目标 */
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

/** 数据源字段树节点：object / array 通过 children 描述下级结构 */
export interface DataSourceField {
  /** object 子字段 / array 元素字段 */
  children?: DataSourceField[]
  /** 显示名（字段树与绑定选择器展示，可省略） */
  label?: string
  /** 字段名（取值键，绑定路径的最后一段） */
  name: string
  type: SchemaFieldType
}

/**
 * 数据源：模板级数据声明，`key` 对应打印输入（input）的顶层键。
 * 可提供示例数据（sampleData）供设计时预览，或仅以 schema 声明结构。
 */
export interface DataSource {
  description?: string
  /** 唯一根键，即绑定表达式的首段（input 的顶层键），如 data / customer / items */
  key: string
  label: string
  /** 示例数据：设计时数据预览与默认打印输入 */
  sampleData?: unknown
  /** 对象的字段或数组项的字段；标量不使用此项。 */
  schema?: DataSourceField[]
  /** 数据源根值类型 */
  type: SchemaFieldType
}

/**
 * 循环区块：一组扁平页面元素 + 绑定的数组路径。
 * 渲染时每个数组元素生成一份副本（copy #0 保持原位），按方向平铺，
 * 超出页高自动分页；非成员元素只保留在所属页面，跨页公共内容由页面模板提供。
 */
export interface RepeatGroup {
  /** 绑定的数组路径，如 'items' */
  collection: string
  /** 网格列数 */
  columns: number
  /** 副本排布：纵向、网格，或每条数据独占一页并保持设计位置 */
  direction: 'grid' | 'page' | 'vertical'
  /** 区块成员元素 id（同一页面上的扁平元素子集） */
  elementIds: string[]
  /** 网格列间距（mm） */
  gapX: number
  /** 副本垂直间距（mm） */
  gapY: number
  id: string
  name: string
  /** 所属页面 id */
  pageId: string
  positionMode?: 'fixed' | 'flow'
}

/** 纸张尺寸（mm）。 */
export interface PageSize {
  height: number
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
  boolean: true
  color: true
  image: true
  number: true
  select: true
  string: true
  table: true
  /** 表格边框组合控件（模式 + 外框/内线/四边独立，支持单边模式） */
  tableBorders: true
  tableContinuationLayout: true
  /** 表格数据预览（只读，按 bindings.rows 解析示例数据） */
  tableDataPreview: true
  tableInheritedStyle: true
  textarea: true
}

/** 属性面板字段控件类型，取值见 {@link InspectorFieldTypeRegistry}。 */
export type InspectorFieldType = keyof InspectorFieldTypeRegistry

/** 字段自定义取值访问器：字段的读取与写回改由 get / set 实现（返回元素补丁）。 */
export interface InspectorValueAccessor {
  get: (node: ElementNode) => unknown
  set: (node: ElementNode, value: unknown) => Partial<ElementNode>
}

/** 文本选区（字符下标区间，`end` 为排他边界）。 */
export interface InspectorTextSelection {
  end: number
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

/** `select` 字段的选项。 */
export interface InspectorFieldOption {
  label: string
  value: number | string
}

/**
 * 属性面板字段描述：由元素定义声明，属性面板与工具选项栏据此渲染编辑控件。
 */
export interface InspectorField {
  advanced?: boolean
  /** 多选同类型元素时是否允许批量编辑该字段。 */
  batchEditable?: boolean
  /** 该字段支持数据绑定：属性面板显示"绑定"按钮 */
  bindable?: boolean
  binding?: InspectorBinding
  controlProps?: Record<string, unknown>
  disabledIf?: (props: Record<string, unknown>) => boolean
  feedback?: (
    node: ElementNode,
    previousNode?: ElementNode,
  ) => { error?: string; help?: string; info?: string }
  /** 字段下方的灰色说明文字 */
  help?: string
  /** 对应 props 上的键名 */
  key: string
  label: string
  max?: number
  /** number 字段的约束 */
  min?: number
  multiline?: boolean
  /** select 字段的选项 */
  options?: InspectorFieldOption[]
  /** string / textarea 的占位提示 */
  placeholder?: string
  /** 复合字段分组：group 沿用外部对齐线，inset 使用独立边界与内部布局。 */
  presentation?: 'group' | 'inset'
  /** 动态显隐：返回 false 时该字段不渲染 */
  showIf?: (props: Record<string, unknown>) => boolean
  stacked?: boolean
  step?: number
  type: InspectorFieldType
  /** 显示单位后缀 */
  unit?: string
  value?: InspectorValueAccessor
}

/** 属性面板分区：一组字段的组织单元，由元素定义声明。 */
export interface InspectorSection {
  advanced?: boolean
  fields: InspectorField[]
  /** 表单外的区块说明，换行分隔各条提示。 */
  hint?: (node: ElementNode) => string
  /** 所属设置 tab 标题：声明后弹窗设置按 tab 分组渲染（属性面板保持平铺，不受影响） */
  tab?: string
  title: string
}
