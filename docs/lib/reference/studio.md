# createPrintStudio()

`createPrintStudio()` 是 Lib 模式的核心入口：创建一个可编辑的打印工作区，返回 `DesignStudio` 实例，聚合文档、页面、元素、数据、输出与事件等全部业务 API。

```ts
import { createPrintStudio } from 'print-studio'
import type { DesignStudio, PrintStudioOptions } from 'print-studio'

const options: PrintStudioOptions = {
  storage: false,
  defaultElementType: 'text',
  rendering: { worker: false, workerTimeoutMs: 60000 },
}
const studio: DesignStudio = createPrintStudio(options)
```

`DesignStudio` 与 `PrintStudio` 是同一类型的两个名称。Vue 项目可改用 `usePrintStudio()`（见 [Vue 集成](./vue-designer)）；已有模板只输出不编辑时用 [`createPrintRenderer()`](./renderer)。

## 创建选项 PrintStudioOptions

<ApiTable
  label="选项"
  :defaults="true"
  :rows="[
    { name: 'initialDocument', type: 'PrintDocument', summary: '初始文档', description: '传入完整文档对象作为初始内容；自动草稿优先于该选项' },
    { name: 'createDocument', type: '() => PrintDocument', summary: '自定义新建文档工厂', description: '「新建文档」与无 initialDocument 且无存储文档时的初始文档工厂；两个场景均缺省时，新建为种子文档、初始为内置欢迎模板' },
    { name: 'storage', type: 'DocumentStorage | false', summary: '本地草稿存储', description: '默认写入 localStorage；传 false 关闭自动草稿（Playground 示例均如此）' },
    { name: 'onSave', type: '(json: string) => void | Promise<void>', summary: '保存回调', description: '配置后 document.save() 交给宿主处理（如上传服务端）' },
    { name: 'defaultElementType', type: 'string', summary: '默认元素类型', default: &quot;'text'&quot;, description: '画布点击创建的元素类型' },
    { name: 'errors', type: 'ErrorRuntime', summary: '错误运行时', description: '不传时自动创建独立实例' },
    { name: 'persistPreferences', type: 'boolean', summary: '是否持久化界面偏好', description: '视图布局等用户偏好' },
    { name: 'preferenceStorage', type: 'Storage', summary: '偏好存储实现', description: '自定义偏好读写位置' },
    { name: 'pluginPolicy', type: 'object', summary: '插件装载策略', description: '控制默认插件集合' },
    { name: 'strictInitialDocument', type: 'boolean', summary: '严格校验初始文档', description: 'true 时初始文档解析失败直接抛错' },
    { name: 'elements', type: 'ElementDefinition[]', summary: '自定义元素', description: '补充或覆盖同类型内置元素，经注册表生效' },
    { name: 'parsers', type: 'DocumentParser[]', summary: '自定义解析器', description: '补充或覆盖同 ID 解析器' },
    { name: 'rendering', type: '{ fonts?; worker; workerTimeoutMs }', summary: '渲染配置', description: 'worker 默认 false，workerTimeoutMs 默认 60000；fonts 见《输出选项》' },
  ]"
/>

## DesignStudio 成员总览

| 成员 | 类别 | 说明 |
| --- | --- | --- |
| `document` | 文档 | 新建 / 重命名 / 加载 / 保存，见 [studio.document](./document) |
| `page` | 页面 | 页面 CRUD 与活动页，见 [studio.page](./page) |
| `template` | 页面模板 | 母版创建 / 应用 / 解除，见 [页面模板与布局扩展](./template-page) |
| `page.elements` | 元素 | 元素增删改与图层，见 [元素操作 API](./element) |
| `edit` / `selection` | 编辑 | 对齐、分布、剪贴板、选区 |
| `history` | 历史 | 撤销 / 重做 / 提交 |
| `dataSource` | 数据 | 数据源 upsert / get / list / remove |
| `repeatGroup` | 布局 | 循环区块（标签平铺、批量） |
| `followBlock` | 布局 | 跟随区块（签字区联动） |
| `preview` / `print` | 输出 | 浏览器预览与打印，见 [预览 / 打印 / 导出](./output) |
| `toHTML` / `toPDF` | 输出 | 生成 HTML 字符串 / PDF Blob |
| `export` | 输出 | JSON / HTML / PDF 导出与下载 |
| `events` | 事件 | `events.on(type, handler)`，见 [事件 API](./events) |
| `state` | 状态 | 快照订阅，见下文 |
| `errors` | 错误 | 统一错误运行时 |
| `plugins` / `use` | 扩展 | 插件安装与管理，见 [插件与扩展](./plugins) |
| `mount` / `unmount` | 视图 | 挂载 / 卸载可视化设计器 |
| `dispose` | 生命周期 | 销毁工作区，联动卸载视图 |

## 通用实体句柄

页面、元素、页面模板、循环区块和跟随区块的查询都返回**句柄**：只读 `id`、`data` 快照，以及 `update(patch)`、`remove()`。约定：

- 集合 `get(ref)` 查询句柄（`ref` 为 ID 字符串或带只读 `id` 的对象），`list` 返回句柄数组（属性，不是函数）。
- 删除后句柄的 `data` 为 `undefined`；加载另一份文档后应重新查询句柄。
- `data` 是快照，直接修改快照不会生效，更新必须走句柄或集合方法。

## 选区与编辑

<ApiTable
  label="调用"
  :defaults="false"
  :rows="[
    { name: 'selection.ids / selection.nodes', type: 'string[] / ElementNode[]', summary: '选区 ID / 元素快照' },
    { name: 'selection.set(refs)', type: '(refs: ElementRef[]) => void', summary: '设置选区', description: '接收元素引用数组' },
    { name: 'selection.all() / selection.clear()', type: '() => void', summary: '全选 / 清空选区' },
    { name: 'edit.align(mode)', type: &quot;mode: 'left'|'right'|'top'|'bottom'|'hcenter'|'vcenter'&quot;, summary: '对齐选中元素' },
    { name: 'edit.distribute(axis)', type: &quot;axis: 'h'|'v'&quot;, summary: '等距分布' },
    { name: 'edit.distributeSpacing(axis)', type: &quot;axis: 'h'|'v'&quot;, summary: '按间距分布' },
    { name: 'edit.nudge(dx, dy)', type: '(dx: number, dy: number) => void', summary: '按 mm 移动选中元素' },
    { name: 'edit.sendTo(edge)', type: &quot;edge: 'front'|'back'&quot;, summary: '置顶 / 置底' },
    { name: 'edit.reorder(offset)', type: '(offset: number) => void', summary: '叠放索引增量调整' },
    { name: 'edit.copy() / edit.cut() / edit.paste()', type: '() => void', summary: '实例内剪贴板' },
    { name: 'edit.duplicate() / edit.delete()', type: '() => void', summary: '创建选区副本 / 删除选区' },
  ]"
/>

## 历史

<ApiTable
  label="调用"
  :defaults="false"
  :rows="[
    { name: 'history.canUndo / history.canRedo', type: 'boolean', summary: '当前可用性' },
    { name: 'history.commit()', type: '() => void', summary: '提交连续编辑结果' },
    { name: 'history.undo() / history.redo()', type: '() => void', summary: '撤销 / 重做' },
  ]"
/>

## 状态快照

<ApiTable
  label="调用"
  :defaults="false"
  :rows="[
    { name: 'state.getSnapshot()', type: '() => StudioSnapshot', summary: '只读快照', description: '包含活动页、历史可用性、dirty 与选区状态' },
    { name: 'state.subscribe(listener)', type: '(listener) => () => void', summary: '订阅状态变化', description: '同步通知，返回解绑函数；只需刷新外部 UI 时优先于事件总线' },
  ]"
/>

## 生命周期与挂载

<ApiTable
  label="调用"
  :defaults="false"
  :rows="[
    { name: 'mount(options)', type: '(options: StudioMountOptions) => Promise<void>', summary: '挂载可视化设计器', description: 'resolve 即界面与插件就绪；一个工作区同时只挂载一个设计器，重复挂载 reject' },
    { name: 'unmount()', type: '() => void', summary: '卸载设计器视图', description: '工作区与文档保留，可重复调用；就绪前调用返回 AbortError' },
    { name: 'dispose()', type: '() => void', summary: '销毁工作区', description: '联动 unmount 并释放资源；之后实例不可再用。没有 destroy 方法' },
  ]"
/>

```ts
// StudioMountOptions（extends DesignerOptions）
interface StudioMountOptions {
  /** 挂载容器元素或 CSS 选择器；容器需要有明确高度 */
  el: HTMLElement | string
  plugins?: PluginInput[]
  presets?: DesignerPresets // { dataSources?; pageTemplates? }
  settings?: Partial<DesignerSettings>
  ui?: { infoBar?; menuBar?; optionsBar?; panels?; toolBar? } // 全 boolean
  zIndex?: number
  onDirtyChange?: (dirty: boolean) => void
  onError?: (error: unknown) => void
}
```

设计器视图（iframe 隔离）按需加载：`mount()` 才会拉取视图模块，纯输出用法不进入设计器加载图。样式无需手动导入。

## 输出 API 签名

`studio.toHTML(input?, options?, execution?)` / `studio.toPDF(input?, options?, execution?)` / `studio.preview(input?, options?)` / `studio.print(input?, options?)` 的参数与结果类型详见 [预览 / 打印 / 导出](./output)。

## 使用示例

```ts
import { createPrintStudio } from 'print-studio'

const studio = createPrintStudio({ storage: false })
try {
  studio.document.rename('示例')
  const page = studio.page.active ?? studio.page.create()
  page.elements.add({
    type: 'text',
    x: 20,
    y: 30,
    width: 170,
    height: 12,
    props: { text: '你好，Print Studio' },
  })
  const { html, warnings } = await studio.toHTML({ customer: { name: '张女士' } })
  console.log(warnings, html.length)
} finally {
  studio.dispose()
}
```

在线运行：<PlaygroundEmbed example="quick-start" title="createPrintStudio 快速体验" :height="680" />
