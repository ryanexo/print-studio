# 版本与迁移

## 版本基线

包版本为 **0.1.1**（以 `package.json` 的 `version` 字段为准）；文档 JSON 的格式版本为 **'1.0'**（常量 `DOCUMENT_VERSION`，从 `@printstack/print-studio/core` 导出）。两者相互独立：包版本随功能发布演进，文档格式版本只在文档结构变化时调整。

运行环境的兼容范围（模块格式、浏览器与移动端）见[快速上手 · 环境要求与兼容范围](./getting-started#环境要求与兼容范围)。

## 文档格式与加载行为

`deserializeDocument`（`@printstack/print-studio/core`）对传入 JSON 宽容处理：

- 未知元素类型被剔除，类型记录在返回值 `skippedTypes` 中；
- 缺少页面的文档抛出 `document.no-pages`，悬空的 `templateId` 置空；
- 仅支持当前文档结构，不提供历史字段或格式迁移。

## Breaking Changes

- **命令式挂载入口更名**：从 `@printstack/print-studio/designer` 导入的 `mountPrintDesigner()` 改为 `attachDesigner()`；参数与返回句柄不变。

- **API 更名**：`createPrintStudio()` 改为 `createDesigner()`（`@printstack/print-studio`）；`usePrintStudio()` 改为 `useDesigner()`（`@printstack/print-studio/vue`）；`createPrintRenderer()` 改为 `createPrinter()`（新入口 `@printstack/print-studio/printer`，类型别名 `PrintRenderer` 保留）。参数与返回结构不变。
- **纯输出元素装配**：`createPrinter()` 省略 `elements` 时默认注册全部内置元素；传入 `elements` 后只注册指定集合，以便按需裁剪产物。
- **移除旧格式兼容逻辑**：加载文档仅支持当前 `'1.0'` 文档结构，历史字段与旧格式不再自动迁移。从旧版本升级前，先导出模板 JSON 备份，并按下文迁移示例校验文档能否完整加载。
- **严格校验选项**：默认加载对未知元素类型静默剔除；`createDesigner({ strictInitialDocument: true })` 会在初始文档含未知类型时抛出 `document.unsupported-elements`，不静默剔除。

## 迁移示例

升级后先在本地校验既有模板 JSON 可完整反序列化，再接入正式环境：

```ts
import { deserializeDocument } from '@printstack/print-studio/core'

const result = deserializeDocument(JSON.parse(storedTemplateJson))

if (result.skippedTypes.length > 0) {
  // 文档中存在当前版本无法识别的元素类型，需人工确认这些内容
  console.warn('未识别的元素类型：', result.skippedTypes)
}

// result.document 即可直接交给 createDesigner / createPrinter
```

需要拒绝含未知类型的文档而非静默剔除时：

```ts
import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({
  strictInitialDocument: true, // 初始文档含未知元素类型时抛出 document.unsupported-elements
})
```

## 升级建议

- 升级包版本前导出模板 JSON 备份，保留数据源示例数据。
- 升级后验证：加载既有文档、编辑、保存恢复、HTML / PDF 输出与预览清理。
- 元素属性在加载时会做属性归一化（补全缺省、校验配置），且该过程幂等；不要假设包版本更新会自动改写业务字段。
- 设计器与输出端注册的自定义元素定义需保持一致，加载文档前两侧都完成注册。
- 字体在测量与分页前加载，实际字体可能改变换行与页数；资源加载与超时行为见[字体与资源](../reference/output#字体与资源)。
