# 核心类型定义

本页汇总 Print Studio 常用公开 TypeScript 类型。单位统一约定：位置、尺寸、边距与线宽为 **mm**，字号为 **pt**，旋转为 **度**，原点位于页面左上角。

实例、文档、输出与扩展类型从 `@printstack/print-studio` 导入。纸张预设通过 `studio.page.presets` 读取。

## PrintDocument

```ts
interface PrintDocument {
  name: string
  version: string // DOCUMENT_VERSION = '1.0'
  pages: PageNode[]
  dataSources?: DataSource[]
  templates?: PageTemplate[] // 含内置空白模板
  repeatGroups?: RepeatGroup[]
  followBlocks?: FollowBlock[]
  elementGroups?: ElementGroup[] // 普通图层组，包含成员关系与可选的组级展示状态
  parserVersion?: string // 省略时默认 INITIAL_PARSER_VERSION ('1.0.0')
}
```

## PageNode

```ts
interface PageNode {
  id: string
  name: string
  width: number // mm
  height: number // mm；width > height 即横版
  background: string // 默认 '#ffffff'
  elements: ElementNode[] // 索引 0 在最底层
  guides: Guide[] // 编辑参考线，不参与输出
  margins?: PageMargins // { top, right, bottom, left }，单位 mm
  position?: { x: number; y: number } // 页面在画布空间位置（mm，非负保留两位小数）
  templateId?: string // 缺省使用内置空白模板；'template-none' 表示不使用模板
}
```

## ElementNode

```ts
interface ElementNode {
  id: string
  type: string // 对应 ElementDefinition.type，如 'text' | 'table' | 'pen-path'
  name: string // 图层面板名称
  x: number // mm
  y: number // mm
  width: number // mm
  height: number // mm
  rotation: number // 度，绕中心顺时针；点驱动线条恒为 0
  opacity: number // 0–1
  visible: boolean
  locked: boolean
  props: Record<string, unknown> // 元素专属属性，见内置元素参考
  bindings?: Record<string, string> // 结构化绑定，如 { rows: 'items' }
  points?: Point[] // 点驱动元素（如线条）的页面坐标顶点
}
```

## 通过示例数据推断数据源结构

```ts
function inferSourceSchema(value: unknown): {
  schema: DataSourceField[] | undefined
  type: SchemaFieldType
}
```

函数根据示例值推断根类型与嵌套字段结构，返回结果不包含数据源 `key`、`label` 或 `sampleData`。设计器实例也通过 `studio.dataSource.infer(value)` 提供相同能力。

## DataSource

```ts
type SchemaFieldType =
  'array' | 'boolean' | 'date' | 'number' | 'object' | 'string'

interface DataSource {
  key: string // 绑定表达式首段 = input 顶层键
  label: string
  description?: string
  type: SchemaFieldType // 根值类型；object / array 时通过 schema 描述结构
  schema?: DataSourceField[]
  sampleData?: unknown
}

interface DataSourceField {
  name: string
  type: SchemaFieldType
  label?: string
  children?: DataSourceField[]
}
```

## PageTemplate

```ts
interface PageTemplate {
  id: string
  name: string
  page: PageNode // 模板内容容器，约定 page.id === template.id
  background?: string
  baseTemplateId?: string // 母版继承链
  builtin?: boolean // 内置空白模板不可删除
  facingPages?: boolean // 双面排版开关
  evenPage?: PageNode
  oddPages?: boolean // 默认 true
  evenPages?: boolean // 默认 true
  owner?: { elementId: string; purpose: string } // purpose: 'overflow' 用于表尾溢出延续
  requiredElements?: Array<{ elementId: string; type: string }>
}
```

## RepeatGroup 与 FollowBlock

```ts
interface RepeatGroup {
  id: string
  name: string
  pageId: string
  elementIds: string[]
  collection: string // 裸数组路径
  direction: 'grid' | 'page' | 'vertical'
  columns: number
  gapX: number // mm
  gapY: number // mm
  positionMode?: 'fixed' | 'flow'
}

interface FollowBlock {
  id: string
  name: string
  pageId: string
  elementIds: string[]
  target: LayoutTarget
  gap: number // mm
}

type LayoutTarget =
  | { id: string; kind: 'element' }
  | { id: string; kind: 'followBlock' }
  | { id: string; kind: 'repeatGroup' }
```

## 句柄、渲染字体与存储契约

```ts
type EntityReference = string | { readonly id: string }

interface TemplatePageHandle {
  readonly id: string
  readonly data: PageNode | undefined
  readonly elements: ElementsFacade
  update(patch: TemplatePagePatch): void
}

interface PrintFont {
  family: string // 必填，须与元素 fontFamily 精确匹配
  url: string // 必填
  style?: string // 默认 'normal'
  weight?: string // 默认 'normal'
}

interface DocumentStorage {
  get(): string | null
  set(document: string): void
}

interface PreferenceStorage {
  get(key: string): string | null
  set(key: string, value: string): void
}
```

## InspectorField

属性面板字段 `InspectorField` 可选声明 `presentation: 'group' | 'inset'`：`'group'` 以标题加全宽子字段展示复合控件；`'inset'` 增加独立边框以区分多层嵌套配置；缺省时沿用默认行布局。

`type: 'iconChoice'` 将 `options` 渲染为单选按钮组。选项的 `icon` 使用设计器图标名，`label` 用于悬停提示和无障碍名称；不提供 `icon` 时显示文案按钮。

`iconChoiceInheritance` 在选项组外显示独立的继承按钮。点击按钮写入指定的 `value`（字符串或数字），缺省时以 `undefined` 清除覆盖。当前值为空缺或等于该值时，用 `getEffectiveValue(node)` 标出继承结果；返回 `undefined` 或批量编辑目标的生效值不一致时，不高亮任何方向。

`number` 字段只接受有限数值，并校验可选的 `min` / `max`。`feedback(candidate, previous)` 返回 `error` 时，属性面板和工具选项栏拒绝该输入；批量编辑中任一目标校验失败，整批保持原值。`help` 和 `info` 用于展示提示，不阻止编辑。

`type: 'opacity'` 使用 0%～100% 的滑块编辑 0～1 的数值。

`panelToggle` 将没有绑定、继承或复合布局的独立字段在右侧属性面板显示为快捷开关：`active` 指定按下态的原始值，`label` 指定开关名称，提供 `icon` 时显示图标并将名称用于悬停提示和无障碍标签，`on` / `off` 指定写入同一字段的值。完整元素设置仍使用原控件。

`panelCompact: true` 允许短选项的 `select` 在侧栏卡片中与相邻的紧凑控件并排，空间不足时折行。`toolLabel: 'tooltip'` 让选项栏的 `select` 在当前值匹配选项时用悬停提示代替可见标签，保留无障碍名称。`toolLabel: 'hidden'` 始终隐藏选项栏的可见标签。`numberPresets` 给 `number` 字段提供可选数值，不限制手动输入为预设项。

## InspectorSection

`panel.primary` 按字段键声明单选属性面板的主任务卡片及字段顺序，可提升高级字段，但仍遵守 `showIf` 和受管承载元素的字段限制。`panel.title` 可覆盖侧栏卡片标题；`panel.columns: 3` 可为足够宽的侧栏启用三列短控件。未提升的普通字段排在变换卡片之后；可用 `panel.secondary: { id, title }` 将多个分区的剩余字段合并到同一张侧栏卡片。同一 `id` 使用首张可见卡片的位置和标题。不影响元素设置和批量编辑。
