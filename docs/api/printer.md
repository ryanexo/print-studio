# 纯输出打印器

<ApiDoc name="createPrinter" kind="function">
  来自 <code>@printstack/print-studio</code>：创建无编辑界面、无文档状态、无事件总线的纯输出运行时 <code>Printer</code>。适用于已有模板 JSON 的运行态页面、纯导出模块与静默打印接入。
</ApiDoc>

## 签名与导入

```ts
import { createPrinter } from '@printstack/print-studio'
import type { Printer, PrinterOptions } from '@printstack/print-studio'
```

打印器实例会自动使用内置元素；外部文档请通过 `printer.document.normalize(raw)` 规范化，不需要创建注册表。

## 创建选项 PrinterOptions

<ApiParams
  label="选项"
  :rows="[
    { name: 'errors', type: 'ErrorRuntime', description: '错误运行时；省略时自动创建独立实例' },
    { name: 'elements', type: 'ElementDefinition[]', description: '显式元素集合；传入后替换（不自动注册）内置元素，仍会注册 resources 中的元素' },
    { name: 'parsers', type: 'DocumentParser[]', description: '自定义输出解析器；补充或覆盖同 ID 解析器' },
    { name: 'printTargets', type: 'PrintTarget[]', description: '扩展打印目标列表（例如通过 @printstack/bridge/studio 的 createPrintTarget 注册 desktop 目标）' },
    { name: 'resources', type: 'PluginResources[]', description: '共享资源包；在内置元素与解析器基础上追加注册，可与 createDesigner() 共享' },
    { name: 'rendering', type: '{ fonts?: PrintFont[]; imageLoadTimeoutMs?: number }', description: '渲染配置；imageLoadTimeoutMs 默认 15000 ms，fonts 配置自定义字体' },
  ]"
/>

## Printer 实例成员

<ApiParams
  label="成员"
  :rows="[
    { name: 'toHTML(template, input, options?, execution?)', type: 'Promise<HtmlResult>', description: '生成完整 HTML 字符串；options 为 HtmlParseOptions' },
    { name: 'toPDF(template, input, options?, execution?)', type: 'Promise<PdfResult>', description: '生成 PDF Blob；options 为 PdfParseOptions' },
    { name: 'preview(template, input, options?)', type: 'Promise<PreviewHandle>', description: '在 iframe 中预览渲染结果（options 仅支持 container / signal / timeoutMs）' },
    { name: 'print(template, input, options?)', type: 'Promise<…>', description: '调起浏览器打印（返回 { warnings }）或路由至已注册的 printTargets' },
    { name: 'document.getSampleInput(template)', type: '(template: PrintDocument) => Record<string, unknown>', description: '根据模板数据源构建示例打印输入快照' },
    { name: 'document.normalize(raw)', type: '(raw: unknown) => { document: PrintDocument; skippedTypes: string[] }', description: '按当前打印器元素配置规范化外部文档' },
    { name: 'document.resolveTemplate(document, page, pageNumber?)', type: '(template: PrintDocument, page: PageNode, pageNumber?: number) => PageTemplate | undefined', description: '解析页面实际生效的页面模板' },
    { name: 'errors', type: 'ErrorRuntime', description: '统一错误运行时' },
    { name: 'dispose()', type: '() => void', description: '释放资源、取消待完成任务并关闭未关闭的预览窗口，可重复调用' },
  ]"
/>

## 参数约束与属性归一化

- **`template` 与 `input` 均必填**：`template` 须为 `PrintDocument` 对象；`input` 为 `Record<string, unknown>`，无业务数据时显式传入 `{}`，不会回退示例数据。
- **不修改入参模板**：输出前自动按 `printer.elements` 补全缺失属性并执行 `normalizeProps`，原始 `template` 对象保持不变。

## 扩展打印目标类型声明（PrintTargetTypes）

插件目标接受通用 `signal` 选项。若调用时已中止，路由不会分派给目标；分派后的取消语义由目标实现。

未配置 `printTargets` 时，省略 `target` 的 `printer.print()` 返回类型直接推导为 `Promise<{ warnings: string[] }>`。自定义打印目标提供方可通过 TypeScript 模块声明合并扩展目标 ID、选项与返回值类型：

```ts
declare module '@printstack/print-studio' {
  interface PrintTargetTypes {
    custom: {
      options: { copies?: number }
      result: { jobId: string }
    }
  }
}
```

该声明须置于模块文件（包含 `import` 或 `export`）中，并在创建打印器时注册对应 `id: 'custom'` 的 `PrintTarget`。导入 `@printstack/bridge/studio` 时会自动注入 `desktop` 目标的类型定义。
