# 元素通用操作

<ApiDoc name="page.elements" kind="object">
  每个页面（<code>pageHandle.elements</code>）与页面模板容器（<code>templateHandle.page.elements</code>）均暴露统一的元素集合操作接口，用于元素的增删改、图层排序、锁定显隐与属性更新。
</ApiDoc>

九种内置元素的专属 `props` 参考：[文本](./elements/text) · [矩形](./elements/rect) · [圆形与椭圆](./elements/ellipse) · [线条](./elements/line) · [钢笔路径](./elements/pen-path) · [图片](./elements/image) · [条形码](./elements/barcode) · [二维码](./elements/qrcode) · [表格](./elements/table)。

## 集合成员

<ApiParams
  label="成员"
  :rows="[
    { name: 'elements.add(options?)', type: '(options?: ElementOptions) => EntityHandle<ElementNode, ElementPatch>', description: '添加元素；type 省略时取 defaultElementType，props 自动按元素定义补全默认值' },
    { name: 'elements.list', type: 'EntityHandle<ElementNode, ElementPatch>[]', description: '当前容器的全部元素句柄（只读属性，按叠放顺序排列，索引 0 在最底层）' },
    { name: 'elements.get(ref)', type: '(ref: EntityReference) => EntityHandle<ElementNode, ElementPatch> | undefined', description: '按 ID 或句柄对象查询元素句柄' },
    { name: 'elements.update(ref, patch, options?)', type: '(ref: EntityReference, patch: ElementPatch, options?: MutationOptions) => void', description: '更新元素通用字段；options.transient = true 标记连续拖拽中间态（不入撤销历史）' },
    { name: 'elements.updateProps(ref, patch, options?)', type: '(ref: EntityReference, patch: Record<string, unknown>, options?: MutationOptions) => void', description: '局部合并更新元素 props；数组类属性必须整体提交新数组' },
    { name: 'elements.rename(ref, name)', type: '(ref: EntityReference, name: string) => void', description: '修改图层显示名称' },
    { name: 'elements.toggleFlag(ref, flag)', type: &quot;(ref: EntityReference, flag: 'locked' | 'visible') => void&quot;, description: '切换元素锁定或显隐状态' },
    { name: 'elements.move(ref, displayIndex)', type: '(ref: EntityReference, displayIndex: number) => void', description: '移动到指定图层显示索引' },
    { name: 'elements.duplicate(ref)', type: '(ref: EntityReference) => (EntityHandle<ElementNode, ElementPatch> | undefined)[]', description: '创建元素副本' },
    { name: 'elements.remove(ref)', type: '(ref: EntityReference) => void', description: '删除指定元素' },
    { name: 'elements.clear()', type: '() => void', description: '清空当前容器内全部元素' },
  ]"
/>

## ElementOptions 与 ElementPatch

```ts
interface ElementOptions {
  id?: string
  type?: string // 元素类型标识，如 'text' | 'table' | 'pen-path'
  name?: string // 图层面板名称
  x?: number // mm，默认 0
  y?: number // mm，默认 0
  width?: number // mm，缺省为元素 defaultSize.width
  height?: number // mm，缺省为元素 defaultSize.height
  rotation?: number // 度，绕中心顺时针；点驱动线条恒为 0
  opacity?: number // 0–1，默认 1
  locked?: boolean
  visible?: boolean
  points?: Point[] // 点驱动元素（如线条）的页面坐标端点
  props?: Record<string, unknown> // 元素专属属性
  bindings?: Record<string, string> // 结构化绑定，如 { rows: 'items' }
}

type ElementPatch = Partial<Omit<ElementOptions, 'id' | 'type'>>
```

## 无实例纯函数创建

脱离设计器实例组装文档（如迁移转换脚本或纯输出拼装）时，使用 `@printstack/print-studio/core` 的纯函数工厂：

```ts
import {
  createBuiltinElementRegistry,
  createElement,
  createPage,
} from '@printstack/print-studio/core'

const registry = createBuiltinElementRegistry()
const page = createPage(210, 297, '示例页')
const barcode = createElement(
  'barcode',
  {
    x: 10,
    y: 10,
    props: { value: '6901234567890' },
  },
  registry,
)
page.elements.push(barcode)
```

::: warning 注册表显式传入
`@printstack/print-studio/core` 导出的默认 `elementRegistry` 不依赖模块加载副作用，不保证已预装内置元素。在纯函数环境使用时，应通过 `createBuiltinElementRegistry()` 创建独立注册表并传入 `createElement()` / `deserializeDocument()`。
:::

## 钢笔路径几何辅助函数

`@printstack/print-studio` 额外导出两条用于处理 `pen-path` 路径几何的工具函数：

<ApiParams
  label="函数"
  :rows="[
    { name: 'readPenPath(props)', type: '(props: Record<string, unknown>) => PenPath', description: '读取并校验钢笔路径锚点、控制柄、closed 与视口尺寸（非法视口回退为 1 × 1 mm）' },
    { name: 'penPointToPage(node, point)', type: '(node: ElementNode, point: Point) => Point', description: '将路径局部视口坐标按元素的 x/y/width/height 与旋转角度换算为页面毫米坐标' },
  ]"
/>

详细属性见 [钢笔路径元素](./elements/pen-path)；扩展自定义元素类型见 [插件与扩展接口](./plugins#自定义元素)。
