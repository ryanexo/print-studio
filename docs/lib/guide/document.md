# 文档操作

<script setup>
import ExampleFrame from '../.vitepress/components/example-frame.vue'
</script>

打印文档（`PrintDocument`）是保存页面、元素、数据源与循环配置的 JSON 模型。本页覆盖文档的创建、保存、加载与恢复；数据源与绑定见[数据源与数据绑定](./data-binding)，初始化选项见[初始化工作区](./integration-studio)。

以下片段默认已获得 `studio`（`createPrintStudio({ storage: false })` 或 `usePrintStudio({ storage: false })`）。

## Demo：代码创建一份文档

不打开设计器也可以用代码搭建文档并输出。以下示例完成「改名 → 建页 → 添加文本 → 注入数据输出 → 导出 JSON」：

<<< ../examples/code-first.ts

在浏览器中调用 `createNoticeHtml()`，返回的 `html` 包含注入的客户名，`warnings` 提供输出告警，`json` 是可再次加载的模板：

<ExampleFrame example="code-first" title="代码创建文档演示" />

逐段理解：

1. `document.rename` 设置文档名，`page.active` 取当前页（没有则创建）。
2. `page.update` 调整页面尺寸与名称；`page.elements.add` 添加文本元素，属性写在 `props`。
3. `toHTML(input)` 注入本次打印数据；`export.json()` 序列化可编辑模板。
4. `finally` 中 `dispose()` 释放工作区——纯导出任务结束时不再需要实例。

句柄对象的 `update(patch)` 可继续修改元素：

```ts
const page = studio.page.active ?? studio.page.create()
const notice = page.elements.add({ type: 'text', x: 20, y: 30, width: 170, height: 20 })
notice.update({ y: 40 })
page.elements.updateProps(notice, { text: '新文案', fontSize: 16 })
```

从已保存的模板继续编辑时，用 `document.loadJson(json)` 加载后再查询句柄。元素的完整操作见[页面与元素](./design-api)。

## Demo：新建、保存、恢复打印模板

<<< ../examples/lifecycle.ts

调用 `createWorkspace('tenant-a:shipping-template')` 获得实例后：

```ts
const studio = createWorkspace('tenant-a:shipping-template')
studio.document.rename('发货模板')
const snapshot = studio.document.data
const json = studio.export.json()
await studio.document.save()
console.log(studio.document.dirty)
studio.document.create()
studio.document.load(snapshot)
studio.document.loadJson(json)
```

`save()` 调用创建实例时传入的 `onSave`，成功后更新已保存基准。没有配置 `onSave` 时不能调用保存。导出 JSON 只生成字符串，不等同于业务保存，也不会清除 `dirty`。

`storage` 用于本地草稿自动恢复和保存，`get()` 同步返回 JSON 或 `null`，`set()` 同步写入 JSON；草稿写入有约 600ms 延迟。它不能替代服务器保存。`storage: false` 关闭草稿；按租户和模板划分 key，避免业务文档互相覆盖。

`load/loadJson` 替换当前文档并重置历史和保存基准；`create` 新建文档，可通过历史撤销。`initialDocument` 提供首次文档；`createDocument` 提供文档工厂，应每次返回新的有效文档。当前 `create` 会清空工厂返回值中首个页面的元素并重置该页名称；恢复完整预制模板应使用 `load`。初始化优先级与工厂边界见 [createPrintStudio](./create-print-studio#选项)。

## 预期结果

- 修改文档后 `dirty` 为 `true`，`save()` 成功后回到 `false`；`onSave` 抛错时保持 `true` 并进入错误运行时。
- `load/loadJson` 后历史与选区重置，此前查询的句柄失效，需重新查询。
- JSON 保留数据源、循环与跟随配置；HTML / PDF 不能作为模板加载。
