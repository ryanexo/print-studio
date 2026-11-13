# 7. 模板保存与加载

模板即 JSON。业务侧的三种存取方式：

## 导出 JSON

```ts
const json = studio.export.json() // 当前文档序列化字符串
localStorage.setItem('my-template', json)
// 或交给服务端
await fetch('/api/templates', { method: 'POST', body: json })
```

配置 `onSave` 后 `document.save()` 自动交给宿主：

```ts
const studio = createPrintStudio({
  storage: false,
  onSave: (json) => fetch('/api/templates', { method: 'POST', body: json }),
})
await studio.document.save()
```

## 加载 JSON

```ts
// 字符串
studio.document.loadJson(json)

// 已解析对象
studio.document.load(documentObject)
```

内部经 `deserializeDocument` 宽容处理：

- 逐字段补全默认值（页面默认 A4、白色背景）；
- 元素 props 经 `createProps + normalizeProps` 补全与迁移；
- **剔除未注册元素类型**并记入 `skippedTypes`；
- 悬空 `templateId` 置空；旧文档自动补内置空白模板；
- 无 `pages` 时抛 `document.no-pages` 领域异常。

## 手动反序列化（检查跳过类型）

```ts
import { deserializeDocument } from 'print-studio/core'
import type { elementRegistry } from 'print-studio/core'

const { document, skippedTypes } = deserializeDocument(raw, elementRegistry)
if (skippedTypes.length > 0) {
  console.warn('未注册的元素类型被剔除：', skippedTypes)
}
studio.document.load(document)
```

## 与纯输出实例配合

```ts
const renderer = createPrintRenderer()
const { document, skippedTypes } = deserializeDocument(rawJson, renderer.elements)
const { html } = await renderer.toHTML(document, input)
renderer.dispose()
```

## 注意事项

- 加载会**重置历史**（撤销栈清空）并触发 `document:loaded` 事件。
- HTML / PDF 是渲染结果，不能当模板 JSON 重新加载。
- 跨版本兼容靠 `version` + `parserVersion` 字段与 normalizeProps 迁移；不要手工重组文档结构。
- 自动草稿：未传 `storage: false` 时工作区默认写 localStorage，下次打开自动恢复。

下一课：[模板预览](./preview)。
