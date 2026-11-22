# 元素操作 API

页面与页面模板的内容容器都暴露 `elements` 集合（`pageHandle.elements` / `templateHandle.page.elements`）。内置元素的 `props` 字段见各元素页：[text](./element-text) / [rect](./element-rect) / [ellipse](./element-ellipse) / [line](./element-line) / [image](./element-image) / [barcode](./element-barcode) / [qrcode](./element-qrcode) / [table](./element-table)；钢笔路径（`pen-path`）见[创建钢笔路径](../tutorial/elements#钢笔路径-pen-path)。

<ApiParams
  label="成员"
  :rows="[
    { name: 'elements.add(options?)', type: '(options?: ElementOptions) => EntityHandle<ElementNode, ElementPatch>', description: '添加元素；type 缺省为 defaultElementType，props 按元素定义补全默认值' },
    { name: 'elements.list', type: 'EntityHandle<ElementNode, ElementPatch>[]', description: '本容器元素句柄；属性，不是函数，按叠放顺序排列，索引 0 在最底层' },
    { name: 'elements.get(ref)', type: '(ref: EntityReference) => EntityHandle<ElementNode, ElementPatch> | undefined', description: '查询元素句柄' },
    { name: 'elements.update(ref, patch, options?)', type: '(ref: EntityReference, patch: ElementPatch, options?: MutationOptions) => void', description: '更新元素字段；options 传 transient: true 标记连续操作中间态（不入历史）' },
    { name: 'elements.updateProps(ref, patch, options?)', type: '(ref: EntityReference, patch: Record<string, unknown>, options?: MutationOptions) => void', description: '更新元素 props；部分属性键，数组属性整体提交新数组' },
    { name: 'elements.rename(ref, name)', type: '(ref: EntityReference, name: string) => void', description: '更新元素名称' },
    { name: 'elements.toggleFlag(ref, flag)', type: &quot;(ref: EntityReference, flag: 'locked' | 'visible') => void&quot;, description: '切换锁定或显隐' },
    { name: 'elements.move(ref, displayIndex)', type: '(ref: EntityReference, displayIndex: number) => void', description: '移动到图层显示索引' },
    { name: 'elements.duplicate(ref)', type: '(ref: EntityReference) => (EntityHandle<ElementNode, ElementPatch> | undefined)[]', description: '创建副本' },
    { name: 'elements.remove(ref)', type: '(ref: EntityReference) => void', description: '删除元素' },
    { name: 'elements.clear()', type: '() => void', description: '清空当前容器元素' },
  ]"
/>

## ElementOptions

```ts
interface ElementOptions {
  id?: string
  type?: string // 元素类型标识，如 'text' / 'table'
  name?: string // 图层显示名
  x?: number // mm，默认 0
  y?: number // mm，默认 0
  width?: number // mm，默认为元素 defaultSize
  height?: number // mm，默认为元素 defaultSize
  rotation?: number // 度，绕中心顺时针
  opacity?: number // 0–1
  locked?: boolean
  visible?: boolean
  points?: Point[] // 点驱动元素（如线条）的页面坐标顶点
  props?: Record<string, unknown> // 类型专属属性
  bindings?: Record<string, string> // 结构化绑定，如 { rows: 'items' }
}
```

`ElementOptions` 为 `ElementNode` 的部分字段（`Partial<ElementNode>`）；`ElementPatch` 不包含 `id / type`。坐标为 mm、角度为度、不透明度 0–1。

## 纯函数创建

不经实例构造文档（Worker、服务端组装等场景）时，`@printstack/print-studio/core` 提供框架无关的文档模型函数：

```ts
import {
  createElement,
  createPage,
  createTemplate,
} from '@printstack/print-studio/core'

const node = createElement('barcode', {
  x: 5,
  y: 5,
  props: { value: '6901234' },
})
// node.id 自动生成，props 按元素定义补全默认值
```

注意：`core` 入口的 `elementRegistry` 不依赖模块加载副作用，不保证包含内置元素。需要独立 Core 注册表时调用 `createBuiltinElementRegistry()`；经 `createPrinter()` 或 `createDesigner()` 实例操作元素无需关心这一细节。

## 自定义元素

通过插件 `context.canvas.registerElement(definition, { replace? })` 注册，见 [插件与扩展](./plugins)。

## 钢笔路径几何

从 `@printstack/print-studio` 导入 `readPenPath(props)` 读取钢笔路径的锚点、控制点和视框；`penPointToPage(node, point)` 将路径局部坐标按元素的位置、尺寸和旋转转换为页面坐标。
