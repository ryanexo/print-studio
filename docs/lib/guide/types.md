# 文档模型类型

本页汇总打印文档 JSON 模型的核心类型，是 `studio.document.data`、`initialDocument`、`loadJson` 与 `deserializeDocument` 操作的数据结构。类型从 `print-studio` 导入（个别标注的从 `print-studio/core` 导入）；单位约定统一为位置与尺寸 mm、字体 pt、旋转度，坐标原点为页面左上角。

## PrintDocument

```ts
interface PrintDocument {
  name: string
  version: string // DOCUMENT_VERSION，当前 '1.0'
  pages: PageNode[]
  dataSources?: DataSource[]
  templates?: PageTemplate[] // 含内置空白模板
  repeatGroups?: RepeatGroup[]
  followBlocks?: FollowBlock[]
}
```

可保存为 JSON 的完整模板模型。「模板」指这份整个文档；「页面模板」是其中 `templates` 内被多个页面复用的页眉、页脚、背景配置。

## PageNode

```ts
interface PageNode {
  id: string
  name: string
  width: number // mm
  height: number // mm
  background: string // 默认 '#ffffff'
  elements: ElementNode[] // 索引 0 在最底层
  guides: Guide[] // 编辑参考线，不参与打印
  margins?: PageMargins // { top, right, bottom, left }，mm
  templateId?: string // 缺省使用内置空白模板
}
```

内置页面尺寸预设 `PAGE_PRESETS`（`print-studio/core`）提供 A4 纵横、A5、Letter 与 80mm / 58mm 小票。

## ElementNode

```ts
interface ElementNode {
  id: string
  type: string // 对应 ElementDefinition.type，如 'text' / 'table'
  name: string // 图层面板显示名
  x: number
  y: number
  width: number
  height: number // mm
  rotation: number // 度，绕元素中心顺时针；点驱动元素恒为 0
  opacity: number // 0–1
  visible: boolean
  locked: boolean
  props: Record<string, unknown> // 元素类型专属属性
  bindings?: Record<string, string> // 结构化绑定，如 { rows: 'items' }
  points?: Point[] // 点驱动元素（如线条）的页面坐标顶点
  repeatOnEveryPage?: boolean // 文档展开为多页时是否每页重复
}
```

`props` 的可用字段由元素类型决定，见[内置元素](./elements)。更新元素请使用 `studio.page` 句柄或 `elements.update / updateProps`，直接修改快照不生效。

## DataSource

```ts
interface DataSource {
  key: string // 唯一根键，即绑定表达式首段（input 顶层键）
  label: string
  description?: string
  schema: DataSourceField[]
  sampleData?: unknown // 设计时预览与默认打印输入
}

interface DataSourceField {
  name: string
  type: 'array' | 'boolean' | 'date' | 'number' | 'object' | 'string'
  label?: string
  children?: DataSourceField[]
}
```

数据源声明数据结构与示例数据，不会主动请求业务接口。使用方式见[数据源与数据绑定](./data-binding)。

## PageTemplate

```ts
interface PageTemplate {
  id: string
  name: string
  page: PageNode // 模板内容容器；约定 page.id === 模板 id
  background?: string // 缺省时页面沿用自身背景
  baseTemplateId?: string // 模板继承
  builtin?: boolean // 内置空白模板不可删除
  facingPages?: boolean // 双面排版，奇偶页可不同
  evenPage?: PageNode
  oddPages?: boolean // 默认 true
  evenPages?: boolean // 默认 true
}
```

## RepeatGroup / FollowBlock

```ts
interface RepeatGroup {
  id: string
  name: string
  pageId: string
  elementIds: string[] // 同页成员元素
  collection: string // 绑定数组路径，如 'items'
  direction: 'vertical' | 'grid'
  columns: number // grid 方向的列数
  gapX: number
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

两者从 `print-studio/core` 导入类型（主入口导出其 Patch 类型）。创建与约束见[页面模板与布局](./layout)。

## DocumentStorage

```ts
interface DocumentStorage {
  get(): string | null
  set(document: string): void
}
```

本地草稿策略的契约，配置方式见[初始化工作区](./integration-studio)。

## 反序列化

解析外部 JSON（含未注册元素类型的宽容处理）使用 `print-studio/core` 的：

```ts
import { deserializeDocument, DOCUMENT_VERSION } from 'print-studio/core'

const { document, skippedTypes } = deserializeDocument(raw, elementRegistry)
```

`skippedTypes` 列出被剔除的未注册元素类型；无页面数据时抛出 `document.no-pages` 领域异常。完整用法见[纯输出渲染](./renderer)。
