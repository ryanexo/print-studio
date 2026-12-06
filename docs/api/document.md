# 文档管理

<ApiDoc name="studio.document" kind="object">
  管理当前打印模板文档整体：新建、重命名、加载、保存与只读快照读取。文档数据结构详见 <a href="./types#printdocument">PrintDocument 类型定义</a>。
</ApiDoc>

## 成员列表

<ApiParams
  label="成员"
  :rows="[
    { name: 'document.data', type: 'PrintDocument', description: '当前文档只读快照；直接修改快照字段不生效，编辑必须走句柄或集合方法' },
    { name: 'document.dirty', type: 'boolean', description: '当前文档相对上次保存基准是否存在未保存修改' },
    { name: 'document.create()', type: '() => void', description: '新建空白文档（配置 createDocument 工厂时由工厂创建）；直接重置不弹确认框，界面确认由 file.new 命令处理' },
    { name: 'document.rename(name)', type: '(name: string) => void', description: '更新文档名称' },
    { name: 'document.load(doc)', type: '(doc: PrintDocument) => void', description: '加载文档对象；经实例规范化宽容补全并重置撤销重做历史' },
    { name: 'document.loadJson(json)', type: '(json: string) => void', description: '加载 JSON 字符串；JSON 语法无效抛 document.invalid，缺少有效页面抛 document.no-pages' },
    { name: 'document.save()', type: '() => Promise<void>', description: '触发保存：将当前快照交给创建实例时配置的 onSave(document) 回调；未配置 onSave 时抛错，不触发文件下载' },
  ]"
/>

## 模板文档工厂与内置模板

主入口提供空白文档与内置模板工厂；外部文档可按实例的元素配置规范化：

<ApiParams
  label="函数"
  :rows="[
    { name: 'createBlankDocument()', type: '() => PrintDocument', description: '从主入口创建包含一页 A4 页面和空白页面模板的独立文档' },
    { name: 'loadBuiltinDocument(key)', type: &quot;(key: 'welcome' | 'costSheet' | 'invoice' | 'purchaseOrder') => Promise<PrintDocument>&quot;, description: '从主入口异步加载可独立修改的内置模板' },
    { name: 'document.normalize(raw)', type: '(raw: unknown) => { document: PrintDocument; skippedTypes: string[] }', description: '按当前 Designer 元素配置宽容补全外部文档并记录 skippedTypes' },
  ]"
/>

## 反序列化规则与异常

`document.load()`、`document.loadJson()` 内部均使用当前实例的文档规范化能力：

- **宽容补全**：页面缺省尺寸补全为 `210 × 297 mm`、背景 `#ffffff`；各元素经元素定义补全 `props` 默认值并归一化。
- **剔除未注册类型**：遇到当前注册表未注册的元素类型时剔除该元素并记录至 `skippedTypes`，不会导致整份文档无法加载。
- **悬空引用清理**：无效的 `templateId` 会被置空；缺少 `templates` 时自动补充内置空白模板。
- **异常**：`loadJson()` 遇到非法 JSON 抛出 `DesignerException`（`code: 'document.invalid'`）；缺少页面抛出 `code: 'document.no-pages'`。

## 示例：反序列化校验与服务端保存

```ts
import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({
  storage: false,
  onSave: async (document) => {
    const response = await fetch('/api/templates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(document),
    })
    if (!response.ok) {
      throw new Error(`模板保存失败：HTTP ${response.status}`)
    }
  },
})

try {
  const rawJson = localStorage.getItem('my-template')
  if (rawJson) {
    const parsed: unknown = JSON.parse(rawJson)
    const { document, skippedTypes } = studio.document.normalize(parsed)
    if (skippedTypes.length > 0) {
      console.warn('跳过的未注册元素类型：', skippedTypes)
    }
    studio.document.load(document)
  }

  await studio.document.save()
} finally {
  studio.dispose()
}
```
