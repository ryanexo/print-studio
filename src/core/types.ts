/**
 * 文档模型类型定义。
 *
 * 设计器的全部状态都以这组纯数据结构表达，解析器（HTML / PDF / 任意自定义）
 * 只依赖这组结构，不依赖任何 UI 代码。
 */

export type ElementId = string

/** 元素节点，坐标与尺寸单位一律为毫米（mm），角度为度（deg） */
export interface ElementNode {
  id: ElementId
  /** 元素类型，对应元素注册中心中的 definition.type */
  type: string
  /** 图层名称（图层面板显示） */
  name: string
  /** 元素左上角在页面内的 x 坐标（mm） */
  x: number
  y: number
  width: number
  height: number
  /** 旋转角度，绕元素中心，顺时针为正 */
  rotation: number
  /** 不透明度 0 - 1 */
  opacity: number
  visible: boolean
  locked: boolean
  /** 类型专属属性，由元素定义（ElementDefinition）解释 */
  props: Record<string, unknown>
  /**
   * 结构化数据绑定（键为 props 键名，值为绑定路径）。
   * 字符串类绑定通常直接写在 prop 值里（内嵌 {{ 路径 }} 表达式），
   * 此映射用于无法用字符串表达的结构：如表格 rows 绑定数组 { rows: 'items' }。
   */
  bindings?: Record<string, string>
}

export interface Guide {
  id: string
  orientation: 'horizontal' | 'vertical'
  /** 距页面左（vertical）/ 上（horizontal）边缘的距离，mm */
  position: number
}

/** 单个打印页面 */
export interface PageNode {
  id: string
  name: string
  width: number
  height: number
  background: string
  /** 元素数组，索引顺序即叠放顺序：索引 0 在最底层 */
  elements: ElementNode[]
  guides: Guide[]
}

/** 打印文档（设计器的输入与输出、解析器的输入） */
export interface PrintDocument {
  version: string
  name: string
  pages: PageNode[]
  /** 模板级数据源：定义数据从哪里来、结构是什么（渲染时由 input 注入真实数据） */
  dataSources?: DataSource[]
  /** 模板级循环区块：渲染时按绑定的数组展开为多副本 / 多页 */
  repeatGroups?: RepeatGroup[]
}

/* ------------------------------------------------------------------ */
/* 数据源（Data Source）：模板级，与具体组件无关。                      */
/* 数据源既可提供真实示例数据（sampleData），也可只声明结构（schema），  */
/* 保证没有真实订单数据时设计器依然知道有哪些字段可供绑定。              */
/* ------------------------------------------------------------------ */

export type SchemaFieldType = 'string' | 'number' | 'boolean' | 'date' | 'object' | 'array'

/** 数据源字段树节点：object / array 通过 children 描述下级结构 */
export interface DataSourceField {
  /** 字段名（取值键，绑定路径的最后一段） */
  name: string
  /** 显示名（字段树与绑定选择器展示，可省略） */
  label?: string
  type: SchemaFieldType
  /** object 子字段 / array 元素字段 */
  children?: DataSourceField[]
}

export interface DataSource {
  /** 唯一根键，即绑定表达式的首段（input 的顶层键），如 data / customer / items */
  key: string
  label: string
  description?: string
  /** 结构声明（可独立于真实数据存在） */
  schema: DataSourceField[]
  /** 示例数据：设计时数据预览与默认打印输入；结构须与 schema 对应 */
  sampleData?: unknown
}

/**
 * 循环区块：一组扁平页面元素 + 绑定的数组路径。
 * 渲染时每个数组元素生成一份副本（copy #0 保持原位），按方向平铺，
 * 超出页高自动分页——静态元素（标题 / 表头等非成员）在每个输出页上重复。
 */
export interface RepeatGroup {
  id: string
  name: string
  /** 所属页面 id */
  pageId: string
  /** 绑定的数组路径，如 'items' */
  collection: string
  /** 区块成员元素 id（同一页面上的扁平元素子集） */
  elementIds: string[]
  /** 副本排布方向：纵向堆叠（每个明细一个区块）或网格（每个商品一张标签） */
  direction: 'vertical' | 'grid'
  /** 副本垂直间距（mm） */
  gapY: number
  /** 网格列间距（mm） */
  gapX: number
  /** 网格列数 */
  columns: number
}

export interface PageSize {
  width: number
  height: number
}

export type HorizontalAlign = 'left' | 'center' | 'right'
export type VerticalAlign = 'top' | 'middle' | 'bottom'
export type DashStyle = 'solid' | 'dashed' | 'dotted'

/** 常用纸张预设，页面设置对话框使用；允许运行时扩展 */
export const PAGE_PRESETS: { label: string, width: number, height: number }[] = [
  { label: 'A4 纵向', width: 210, height: 297 },
  { label: 'A4 横向', width: 297, height: 210 },
  { label: 'A5 纵向', width: 148, height: 210 },
  { label: 'Letter', width: 215.9, height: 279.4 },
  { label: '热敏小票 80mm', width: 80, height: 200 },
  { label: '热敏小票 58mm', width: 58, height: 160 },
]

/* ------------------------------------------------------------------ */
/* 属性面板（Inspector）的 Schema 类型：控制栏完全由 Schema 驱动，       */
/* 新元素只需声明字段即可获得完整的属性编辑能力，无需编写任何面板代码。   */
/* ------------------------------------------------------------------ */

export type InspectorFieldType =
  | 'number'
  | 'string'
  | 'textarea'
  | 'select'
  | 'color'
  | 'boolean'
  | 'image'
  | 'table'

export interface InspectorFieldOption {
  label: string
  value: string | number
}

export interface InspectorField {
  /** 对应 props 上的键名 */
  key: string
  label: string
  type: InspectorFieldType
  /** number 字段的约束 */
  min?: number
  max?: number
  step?: number
  /** 显示单位后缀 */
  unit?: string
  /** select 字段的选项 */
  options?: InspectorFieldOption[]
  /** string / textarea 的占位提示 */
  placeholder?: string
  multiline?: boolean
  /** table 字段：编辑列定义还是行数据 */
  tableMode?: 'columns' | 'rows'
  /** 该字段支持数据绑定：属性面板显示"绑定"按钮 */
  bindable?: boolean
  /** 动态显隐：返回 false 时该字段不渲染 */
  showIf?: (props: Record<string, unknown>) => boolean
  /** 字段下方的灰色说明文字 */
  help?: string
}

export interface InspectorSection {
  title: string
  fields: InspectorField[]
}
