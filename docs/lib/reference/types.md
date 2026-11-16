# TypeScript 类型定义

核心类型从 `@printstack/print-studio` 导入（标注的从 `@printstack/print-studio/core` 导入）。单位约定：位置与尺寸 mm、字体 pt、旋转度，坐标原点为页面左上角。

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
  elementGroups?: ElementGroup[] // 图层组，仅成员关系不参与渲染
  parserVersion?: string
}
```

可保存为 JSON 的完整模板模型。「打印模板」指这份整个文档；「页面模板」是其中 `templates` 内被多个页面复用的页眉、页脚、背景配置。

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
  position?: { x: number; y: number } // 页面在画布全局空间的位置（mm）；缺省按排列方式自动布局
  templateId?: string // 缺省使用内置空白模板
}
```

`position` 只决定页面在画布上的放置位置；元素与参考线坐标始终相对页面左上角，移动页面（`store.page.move(pageId, position)`）不改变它们。坐标限制为非负毫米并保留两位小数；传入 `null` 恢复自动布局。位置随文档保存、加载及撤销、重做恢复；加载时无效位置回退到自动布局。

页面尺寸预设 `PAGE_PRESETS`（`@printstack/print-studio/core`）：A4 纵横、A5、Letter、收银纸 80×200、收银纸 58×160。条目为 `{ height, label, width }`（`label` 随语言变化的 getter），按尺寸匹配取用，不能按字符串索引。方向没有独立字段，`width > height` 即横版。

## InspectorField

属性字段 `InspectorField` 可声明 `presentation: 'group' | 'inset'`：`group` 将复合控件显示为标题与全宽子字段，子字段沿用普通字段的对齐；`inset` 增加独立边界，适用于包含多层设置的控件。两者均使用通用字段组组件；未声明时沿用 `stacked` 与默认行布局。

## ElementNode

```ts
interface ElementNode {
  id: string
  type: string // 对应 ElementDefinition.type，如 'text' / 'table'
  name: string // 图层面板显示名
  x: number // mm
  y: number // mm
  width: number // mm
  height: number // mm
  rotation: number // 度，绕中心顺时针；点驱动元素恒为 0
  opacity: number // 0–1
  visible: boolean
  locked: boolean
  props: Record<string, unknown> // 元素类型专属属性
  bindings?: Record<string, string> // 结构化绑定，如 { rows: 'items' }
  points?: Point[] // 点驱动元素（如线条）的页面坐标顶点
}
```

`props` 可用字段由元素类型决定，见[内置元素](./element-text)。更新元素走句柄或 `elements.update / updateProps`，直接修改快照不生效。

## 文本内容内核

以下类型与函数从 `@printstack/print-studio/core` 导入。提供内容契约、安全 HTML 渲染与共享行布局，输入控件只接收内容字符串。下述结构化解析和逐字行布局供表格及自定义绘制使用；内置文本元素的富文本渲染在白名单过滤后使用浏览器原生盒模型，设计预览、HTML 与 PDF 的样式范围见 [text 文本元素](./element-text#富文本与分页)。

```ts
interface TextContent {
  format: 'plain' | 'rich'
  value: string
}

const content: TextContent = {
  format: 'rich',
  value: '<p><strong>内容</strong></p>',
}
const html = renderTextContentHtml(content)
```

`parseRichTextHtml(html)` 将 HTML 字符串转换为渲染使用的 `RichTextDocument`；持久化内容仍为原始字符串。解析不依赖 DOM，可在浏览器、Worker 和服务端使用。支持 `p`、`span`、`div`、`h1`–`h6`、`ul/ol/li`、`br`、`a`、`strong/b`、`em/i`、`sup`、`sub`、`u`、`s/strike/del`。`RICH_TEXT_STYLE_ALLOWLIST` 中的字体、颜色、字号、对齐、装饰、首行缩进、行高、字距、空白、断词和换行属性进入共享行布局；长度支持 `pt`、`px`、`mm`、`cm`、`in`，字体族只取第一个安全字体名。`background-color` 用作文本高亮，`vertical-align` 支持 `baseline`、`super`、`sub`。

`img` 支持安全的相对 URL、HTTP(S)、blob 和 PNG/JPEG/GIF/WebP/AVIF base64 data URL；图片作为原子行内片段参与行高、自动高度和分页。`width/height` 属性按 CSS px 解析；style 支持物理长度（`pt/px/mm/cm/in`）及最小/最大约束，宽度及其约束还支持相对内容宽度的百分比。`object-fit` 支持 `contain`（默认）、`cover`、`fill`、`none`、`scale-down`；`object-position` 支持方位关键字及一至两个百分比，默认居中。内部 `RichTextImage` 的长度单位为 mm，百分比宽度保存为字符串，`objectPosition` 为水平、垂直百分比二元组。

图片未声明尺寸时预留 300 × 150 CSS px 的固定框；只声明一个尺寸时按 2:1 补齐另一尺寸，不以图片自然尺寸重新排版。结构化行布局中，超出内容宽度时图片框等比收缩；文本元素的原生 HTML 中受最大宽度约束。单张图片独占行在续页高度不足时等比缩小，图片内容按 `object-fit/object-position` 在框内绘制。结构化图片布局不保留盒模型和边框；文本元素的原生 HTML 渲染保留白名单中的这些样式。

PDF 图片加载默认等待至多 15 秒，每次布局绘制按 URL 去重、最多并发加载 4 张；打印/预览 iframe 对富文本图片也使用 15 秒加载期限。失败或超时在原位置保留占位框、显示 `alt`（缺省为失败提示）并通过现有告警回调报告，继续输出其他内容。导出的独立 HTML 使用浏览器原生图片加载与 `alt`；慢网络不会改变共享行布局计算的分页。脚本、样式表和嵌入资源不参与渲染，其他未知标签保留其文字；不在白名单中的 style 属性及不合法值会被忽略。

`RichTextDocument.children` 支持段落、1–6 级标题、有序与无序列表。列表包含 `list-item`，每项包含块节点，可嵌套列表；有序列表可设置正整数 `start`。段落和标题可设置 `align`。行内节点支持文本、换行、图片和链接；链接可包含图片，不能嵌套链接。

文本标记包括 `bold`、`italic`、`underline`、`strike`；上下标使用 `verticalAlign: super/sub` 并参与共享行高与基线布局。内部颜色与背景使用 `#RGB`、`#RRGGBB`、`transparent`；HTML 输入还接受 RGB/RGBA、带 alpha 的十六进制及常用命名颜色（black、white、red、green、blue、gray/grey、orange、purple、yellow），alpha 颜色按白底合成。字号 `fontSize` 为 4–300 pt。链接只输出 HTTP、HTTPS、mailto、tel 或页内锚点，其他链接保留文字。

`isRichTextDocument(value)` 完整校验结构；超过 32 层或 100000 个节点的内容不接受。`renderRichTextHtml(document)` 转义文本和属性，只输出支持的标签，结构无效时抛出 `DesignerException`。`richTextToPlainText(document)` 提取检索和资源收集所需的文本，不替代 PDF 富文本渲染。

### 共享行布局与分页片段

```ts
const options = {
  color: '#111111',
  fontFamily: 'Arial',
  fontSize: 12, // pt
  lineHeight: 1.4, // 至少 1
  width: 80, // mm，内容区域宽度
}
const fonts = collectTextContentFonts(content, options)
// 宿主准备好 fonts 后再测量，避免字体替换改变分页。
const layout = layoutTextContent(content, options)
const fragments = paginateRichTextLayout(layout, (index) =>
  index === 0 ? 30 : 100,
)
const fragmentHtml = renderRichTextLayoutHtml(fragments[0])
```

`RichTextLayout` 包含毫米坐标的 `width`、`height`、`lines`；每行保存高度与带样式的 `runs`。换行按词边界处理，长词按 grapheme 分割，显式换行和空行保留。不同字号共享行内基线；段落支持对齐，非末行可按空白两端对齐。列表编号与缩进在布局阶段生成。

浏览器测量生成的布局还包含安全 XHTML `html`、片段纵向偏移 `htmlOffset`（mm）和裁剪标识 `htmlClip`；`renderRichTextLayoutHtml` 据此缩放和裁剪原始盒模型，`paginateRichTextLayout` 保留并更新片段偏移。

默认空白模式保持 `pre-wrap`，可通过 `white-space` 使用 `normal`、`nowrap`、`pre`、`pre-line`、`pre-wrap` 或 `break-spaces`；`word-break` 支持 `normal`、`break-all`、`keep-all`，`overflow-wrap` 支持 `normal`、`break-word`、`anywhere`。固定 `line-height` 以及倍数行高都会在上下标和混合字号出现时扩大行盒，避免字形裁切；行内的 `line-height: normal` 恢复宿主默认倍数。

`options.letterSpacing` 单位 pt；`options.measure(text, style)` 可注入返回毫米宽度的测量函数，缺省使用 Canvas。当前按 grapheme 独立定位，不能保证阿拉伯文连写、双向文本及跨字符连字的排版正确。单个字符或列表缩进超过可用宽度时抛出领域异常。

`paginateRichTextLayout` 按已排好的行切片，不重新按续页宽度换行；调用方应保持各片内容宽度一致。首片高度不足时返回空首片以表达移至下一页；续页仍放不下一行时，单张图片独占行等比缩小并保留对齐，其他行抛出领域异常。此函数只生成布局片段，尚不生成 `PrintDocument` 页面。

`renderRichTextLayoutHtml(layout, pxPerMm?)` 使用绝对坐标输出，缩放密度缺省为 `96 / 25.4`。`PdfDraw.richText(layout, { x, y, width, height }, imageOptions?)` 为元素输出提供 300 DPI Canvas 绘制，保留颜色、字号、标记、背景和图片裁剪；HTTP/HTTPS 链接带 PDF 注释。该路径为图片，文字不可选中；其他链接暂不生成 PDF 注释。HTML 与 PDF 共用布局坐标，字形仍由各自宿主绘制。

含图片时 `PdfDraw.richText` 返回 `Promise<void>`，调用方必须 `await` 后再序列化 PDF；无图片时仍同步绘制。`imageOptions` 接受 `signal`、`onWarning(message)`、`imageLoadTimeoutMs`；取消向上传播，图片加载或绘制失败在图片框内降级。

## DataSource

```ts
interface DataSource {
  key: string // 绑定表达式首段 = input 顶层键
  label: string
  description?: string
  schema: DataSourceField[]
  sampleData?: unknown
}

interface DataSourceField {
  name: string
  type: 'array' | 'boolean' | 'date' | 'number' | 'object' | 'string'
  label?: string
  children?: DataSourceField[]
}
```

## PageTemplate

```ts
interface PageTemplate {
  id: string
  name: string
  page: PageNode // 模板内容容器；约定 page.id === 模板 id
  background?: string
  baseTemplateId?: string // 模板继承链
  builtin?: boolean // 内置空白模板不可删除
  facingPages?: boolean // 双面排版
  evenPage?: PageNode
  oddPages?: boolean // 默认 true
  evenPages?: boolean // 默认 true
  owner?: { elementId: string; purpose: string } // 元素所属模板，purpose 约定 'overflow'（表尾溢出延续）
  requiredElements?: Array<{ elementId: string; type: string }>
}
```

## RepeatGroup / FollowBlock

```ts
interface RepeatGroup {
  id: string
  name: string
  pageId: string
  elementIds: string[]
  collection: string // 绑定数组路径
  direction: 'grid' | 'page' | 'vertical' // grid 网格平铺；page 每条数据独占一页并保持设计位置；vertical 纵向平铺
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

## 实例与输出类型

```ts
// DesignStudio（主名；另有别名 PrintStudio）——实例类型；成员见各参考页
interface DesignStudio {
  /* document/page/elements/edit/... */
}
interface PrintStudioOptions {
  /* 创建选项，见 createDesigner() */
}
interface StudioMountOptions extends DesignerOptions {
  el: HTMLElement | string
  onDirtyChange?: (dirty: boolean) => void
  onError?: (error: unknown) => void
}

// 实体引用：ID 字符串或带只读 id 的对象（页面 / 元素 / 页面模板等查询与更新共用）
type EntityReference = string | { readonly id: string }

// 页面模板内容句柄（TemplateHandle.page / TemplateHandle.evenPage）
interface TemplatePageHandle {
  readonly data: PageNode | undefined // 模板删除后为 undefined
  readonly elements: ElementsFacade
  readonly id: string
  update(patch: TemplatePagePatch): void
}

// 输出结果
interface HtmlResult {
  html: string
  warnings: string[]
  execution: RenderExecution
}
interface PdfResult {
  blob: Blob
  warnings: string[]
  execution: RenderExecution
}
interface PreviewHandle {
  element: HTMLIFrameElement
  warnings: string[]
  close(): void
}

// 渲染字体
interface PrintFont {
  family: string // 必填，与元素 fontFamily 匹配
  url: string // 必填
  style?: string // 默认 'normal'
  weight?: string // 默认 'normal'
}
```

## DocumentStorage / PreferenceStorage

```ts
interface DocumentStorage {
  get(): string | null
  set(document: string): void
}

interface PreferenceStorage {
  get(key: string): string | null
  set(key: string, value: string): void
}
```

自动草稿与界面偏好的存储契约：`storage: false` 关闭自动草稿，`preferenceStorage` 仅在 `persistPreferences: true` 时使用（缺省为 localStorage 实现），用于保存主题、画布背景与面板布局偏好。

## 反序列化

```ts
import {
  deserializeDocument,
  DOCUMENT_VERSION,
  elementRegistry,
} from '@printstack/print-studio/core'

const { document, skippedTypes } = deserializeDocument(raw, elementRegistry)
```

宽容校验 + 字段补全 + 剔除未注册元素类型；无 pages 时抛 `document.no-pages` 领域异常（`DesignerException`，从 `@printstack/print-studio/core` 导入）。仅从 `@printstack/print-studio/core` 获取的 `elementRegistry` 不保证包含内置元素；需要时调用 `createBuiltinElementRegistry()`，见 [元素操作 API](./element)。
