# facade API 速查

本页覆盖 `createPrintStudio()` 返回的完整 facade。`PrintStudio` 与 `DesignStudio` 均可作为其类型，从 `print-studio` 导入。下文 `Ref` 表示 ID 字符串或带只读 `id` 的对象，创建返回的句柄可直接作为引用。

## 创建选项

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

| 选项 | 类型与用途 |
| --- | --- |
| `initialDocument` | `PrintDocument`，初次加载的文档 |
| `createDocument` | `() => PrintDocument`，新建文档工厂 |
| `defaultElementType` | 字符串，`elements.add()` 默认类型，缺省 `text` |
| `onSave` | `(document: PrintDocument) => Promise<void>`，业务保存回调 |
| `storage` | `false` 或 `{ get(): string \| null; set(json: string): void }`，本地草稿策略；默认关闭 |
| `errors` | `ErrorRuntime`，统一错误处理对象 |
| `rendering` | `{ worker?: boolean; workerTimeoutMs?: number }`，输出执行配置 |
| `elements` / `parsers` | 可选的扩展能力配置；本指南以默认元素与 HTML / PDF 输出为例 |

`createPrintStudio` 创建并拥有编辑运行时；`dispose()` 同时释放 facade 和运行时。Vue 使用 `usePrintStudio(options)`，在当前作用域自动清理；复用已有上下文时仅释放 facade，运行时选项不重新应用。详见[上下文复用与资源所有权](./designer#上下文复用与资源所有权)。

`print-studio/runtime` 的 `createPrintRenderer` 是独立的纯输出入口，选项、类型与调用参数见[纯输出 API](./renderer#api-速查)。

## 通用实体句柄

页面、元素、页面模板、循环区块和跟随区块均有只读 `id`、`data` 快照，以及 `update(patch)`、`remove()`。删除后 `data` 为 `undefined`。集合 `get(ref)` 查询句柄，`list` 返回句柄数组，`update/remove` 接收引用。`list` 是属性，不是函数。

`dataSource` 按 `key` 管理，返回数据快照。模板内部页面提供 `id/data/elements/update`，没有独立删除方法。

## 文档

| 调用 / 属性               | 参数、结果与行为                     |
| ------------------------- | ------------------------------------ |
| `document.data`           | 当前 `PrintDocument` 快照            |
| `document.dirty`          | 是否不同于已保存基准                 |
| `document.create()`       | 新建文档                             |
| `document.rename(name)`   | 更新文档名                           |
| `document.load(document)` | 加载 `PrintDocument`，重置历史       |
| `document.loadJson(json)` | 加载 JSON 字符串，重置历史           |
| `document.save()`         | `Promise<void>`，执行配置的 `onSave` |

## 页面

| 调用 / 属性               | 参数、结果与行为             |
| ------------------------- | ---------------------------- |
| `page.active`             | 当前页面句柄或 `undefined`   |
| `page.list`               | 全部页面句柄                 |
| `page.create(options?)`   | 返回 `PageHandle`            |
| `page.get(ref)`           | `PageHandle \| undefined`    |
| `page.setActive(ref)`     | 设置活动页                   |
| `page.update(ref, patch)` | 更新页面配置                 |
| `page.duplicate(ref)`     | 返回新页面句柄或 `undefined` |
| `page.remove(ref)`        | 删除页面                     |

`PageOptions` 为可选 `id/name/width/height/background/margins/templateId`；`PagePatch` 不包含 `id`。`margins` 为 `{ top, right, bottom, left }`。句柄具有 `elements` 集合。

## 元素集合

以下 `elements` 代指 `pageHandle.elements` 或模板页面的 `elements`。

| 调用 / 属性 | 参数、结果与行为 |
| --- | --- |
| `elements.add(options?)` | `ElementOptions`（部分元素字段），返回元素句柄 |
| `elements.list` | 本容器元素句柄 |
| `elements.get(ref)` | 元素句柄或 `undefined` |
| `elements.update(ref, patch, options?)` | `ElementPatch`，可选 `{ transient: true }` |
| `elements.updateProps(ref, patch, options?)` | 部分属性键，支持 transient |
| `elements.rename(ref, name)` | 更新元素名称 |
| `elements.toggleFlag(ref, flag)` | `locked` 或 `visible` |
| `elements.move(ref, displayIndex)` | 移动到图层显示索引 |
| `elements.duplicate(ref)` | 返回 `(元素句柄 \| undefined)[]` |
| `elements.remove(ref)` | 删除元素 |
| `elements.clear()` | 清空当前容器元素 |

`ElementOptions` 可配置 `id/type/name/x/y/width/height/rotation/opacity/locked/visible/points/props/bindings`；`ElementPatch` 不包含 `id/type`。props 按[元素示例](./elements)配置；坐标为 mm，角度为度，不透明度 `0–1`。

## 选区与编辑

| 调用 / 属性 | 参数、结果与行为 |
| --- | --- |
| `selection.ids` / `selection.nodes` | 选区 ID / 元素快照 |
| `selection.set(refs)` | 元素引用数组 |
| `selection.all()` / `selection.clear()` | 全选 / 清空选区 |
| `edit.align(mode)` | `left/right/top/bottom/hcenter/vcenter` |
| `edit.distribute(axis)` | `h/v` |
| `edit.nudge(dx, dy)` | 按 mm 移动选中元素 |
| `edit.sendTo(edge)` | `front/back` |
| `edit.reorder(offset)` | 叠放索引增量 |
| `edit.copy()` / `edit.cut()` / `edit.paste()` | 实例内复制 / 剪切 / 粘贴 |
| `edit.duplicate()` / `edit.delete()` | 创建选区副本 / 删除选区 |

## 页面模板

| 调用 / 属性 | 参数、结果与行为 |
| --- | --- |
| `template.list` / `template.get(ref)` | 全部模板 / 单个或 `undefined` |
| `template.create(options?)` | 可选 `{ id, name }`，返回 `TemplateHandle` |
| `template.import(source)` | `PageTemplate`，返回模板句柄 |
| `template.update(ref, patch)` | `TemplatePatch` |
| `template.apply(ref, pages)` | 模板引用与页面引用数组 |
| `template.detach(pageRef)` | 解除指定页面关联并复制模板主页面元素 |
| `template.remove(ref)` | 删除模板 |
| `templateHandle.page` | 主模板页面句柄 |
| `templateHandle.evenPage` | 偶数页句柄或 `undefined` |
| `templatePage.update(patch)` | `name/width/height/background/margins` |

`TemplatePatch` 为部分 `name/background/baseTemplateId/facingPages/oddPages/evenPages`。解除和删除规则见[模板指南](./layout)。

## 数据源

| 调用 / 属性 | 参数、结果与行为 |
| --- | --- |
| `dataSource.list` | `DataSource[]` 快照 |
| `dataSource.get(keyOrObject)` | 字符串或 `{ key }`，返回 `DataSource \| undefined` |
| `dataSource.upsert(source, originalKey?)` | 创建、更新或重命名 |
| `dataSource.remove(keyOrObject)` | 按 key 删除 |

`DataSource` 为 `{ key, label, schema, sampleData?, description? }`，字段树见[文档与数据](./document)。

## 循环区块

| 调用 / 属性 | 参数、结果与行为 |
| --- | --- |
| `repeatGroup.create(options)` | 返回句柄或 `undefined` |
| `repeatGroup.list` / `repeatGroup.get(ref)` | 全部区块 / 单个或 `undefined` |
| `repeatGroup.update(ref, patch)` | 除 `id/pageId` 外的部分字段 |
| `repeatGroup.remove(ref, deleteElements?)` | 默认保留成员，`true` 连成员删除 |

创建必填 `pageId/elementIds`，可选 `id/name/collection/direction/columns/gapX/gapY/positionMode`；推荐显式配置排布。`direction` 为 `vertical/grid`，`positionMode` 为 `fixed/flow`。`elementIds` 使用 ID 数组。

## 跟随区块

| 调用 / 属性 | 参数、结果与行为 |
| --- | --- |
| `followBlock.create(options)` | 必填 `pageId/elementIds/target`，可选 `id/name/gap`；返回句柄或 `undefined` |
| `followBlock.list` / `followBlock.get(ref)` | 全部区块 / 单个或 `undefined` |
| `followBlock.update(ref, patch)` | 部分 `name/gap/target` |
| `followBlock.remove(ref)` | 删除关系，保留元素 |

`target` 为 `{ kind: 'element' \| 'repeatGroup' \| 'followBlock', id: string }`。`gap` 是非负毫米数；约束见[跟随指南](./layout)。

## 历史、事件与错误

| 调用 / 属性 | 参数、结果与行为 |
| --- | --- |
| `history.canUndo` / `history.canRedo` | 当前可用性 |
| `history.commit()` | 提交连续编辑结果 |
| `history.undo()` / `history.redo()` | 撤销 / 重做 |
| `events.on(name, handler)` | 返回解绑函数 |
| `events.on('*', handler)` | handler 接收 `(type, payload)`，返回解绑函数 |
| `errors.addRule(rule, options?)` | 返回移除函数 |
| `errors.capture(error, context?)` | `Promise<ErrorResult>`，外部异步失败入口 |

## 导出、预览与打印

| 调用 | 返回 |
| --- | --- |
| `export.json()` | JSON 字符串 |
| `export.html(input?)` | `Promise<HtmlResult>` |
| `export.pdf(input?)` | `Promise<PdfResult>` |
| `toHTML(input?, options?, execution?)` | `Promise<HtmlResult>`，options 为 `{ title?: string }` |
| `toPDF(input?, options?, execution?)` | `Promise<PdfResult>`，options 为 `{ rasterPxPerMm?: number }` |
| `preview(input?, options?)` | `Promise<PreviewHandle>` |
| `print(input?, options?)` | `Promise<{ warnings: string[] }>` |
| `dispose()` | 释放实例资源 |

`input` 为 `Record<string, unknown>`，省略时取示例数据。`execution` 为 `{ signal?: AbortSignal }`；浏览器预览与打印选项为 `{ container?: HTMLElement; signal?: AbortSignal; timeoutMs?: number }`。

`HtmlResult` 含 `html/warnings/execution`，`PdfResult` 含 `blob/warnings/execution`；`PreviewHandle` 含 `element: HTMLIFrameElement`、`warnings: string[]` 与 `close()`。`execution` 含 `durationMs`、`backend`（`main/worker/hybrid`）及可选 `reason`（`disabled/unavailable/custom-parser/element-capability`），用于诊断。

[输出指南](./runtime)提供下载、取消与批量调用代码。
