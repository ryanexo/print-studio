# 元素操作 API

页面与页面模板的内容容器都暴露 `elements` 集合（`pageHandle.elements` / `templateHandle.page.elements`）。八种内置元素的 `props` 字段见各元素页：[text](./element-text) / [rect](./element-rect) / [ellipse](./element-ellipse) / [line](./element-line) / [image](./element-image) / [barcode](./element-barcode) / [qrcode](./element-qrcode) / [table](./element-table)。

<ApiTable
  label="成员"
  :defaults="false"
  :rows="[
    { name: 'elements.add(options?)', type: '(options?: ElementOptions) => ElementHandle', summary: '添加元素', description: 'type 缺省为 defaultElementType；props 按元素定义补全默认值' },
    { name: 'elements.list', type: 'ElementHandle[]', summary: '本容器元素句柄', description: '按叠放顺序排列，索引 0 在最底层' },
    { name: 'elements.get(ref)', type: '(ref) => ElementHandle | undefined', summary: '查询元素句柄' },
    { name: 'elements.update(ref, patch, options?)', type: '(ref, patch: ElementPatch, options?) => void', summary: '更新元素字段', description: 'options 传 transient: true 标记连续操作中间态' },
    { name: 'elements.updateProps(ref, patch, options?)', type: '(ref, patch: Partial<props>, options?) => void', summary: '更新元素 props', description: '部分属性键；数组属性整体提交新数组' },
    { name: 'elements.rename(ref, name)', type: '(ref, name: string) => void', summary: '更新元素名称' },
    { name: 'elements.toggleFlag(ref, flag)', type: &quot;(ref, flag: 'locked' | 'visible') => void&quot;, summary: '切换锁定或显隐' },
    { name: 'elements.move(ref, displayIndex)', type: '(ref, displayIndex: number) => void', summary: '移动到图层显示索引' },
    { name: 'elements.duplicate(ref)', type: '(ref) => (ElementHandle | undefined)[]', summary: '创建副本' },
    { name: 'elements.remove(ref)', type: '(ref) => void', summary: '删除元素' },
    { name: 'elements.clear()', type: '() => void', summary: '清空当前容器元素' },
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
  points?: Point[] // 点驱动元素（line / pen-path）的几何真身
  props?: Record<string, unknown> // 类型专属属性
  bindings?: Record<string, string> // 结构化绑定，如 { rows: 'items' }
}
```

`ElementPatch` 不包含 `id / type`。坐标为 mm、角度为度、不透明度 0–1。

## 纯函数创建（不经工作区）

`print-studio/core` 提供框架无关的文档模型函数，适合在 Worker 或服务端构造文档：

```ts
import { createElement, createPage, createTemplate } from 'print-studio/core'

const node = createElement('barcode', { x: 5, y: 5, props: { value: '6901234' } })
// node.id 自动生成（el-<uuidv7>），props 经 createProps + normalizeProps 补全
```

注意：`core` 入口不自带内置元素定义，`elementRegistry` 需主入口模块加载后才包含 8 种内置元素。工作区路径（`studio.page...elements.add`）无需关心这一细节。

## 自定义元素

通过插件 `context.canvas.registerElement(definition, { replace? })` 注册，见 [插件与扩展](./plugins)。
