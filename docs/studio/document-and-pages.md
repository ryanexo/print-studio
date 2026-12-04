# 文档与页面管理

一份打印模板在 Print Studio 中就是一个 `PrintDocument` 对象，由页面（`PageNode[]`）、数据源、页面模板与布局区块构成。本页介绍如何创建模板文档、设置页面物理尺寸与方向，以及安全保存和加载模板 JSON。

## 文档层级结构

```text
PrintDocument（打印模板文档）
 ├── pages: PageNode[]             页面列表（至少保留 1 页）
 │     └── elements: ElementNode[] 元素列表（索引 0 位于最底层）
 ├── dataSources: DataSource[]     数据源结构与示例数据声明
 ├── templates: PageTemplate[]     页面模板（多页共用页眉、页脚与背景）
 └── repeatGroups / followBlocks   循环区块与跟随块
```

## 创建文档与添加内容

使用 `studio.document` 管理文档整体，使用 `studio.page` 管理页面集合。通过 `createDesigner()` 创建的实例默认加载内置欢迎模板；纯代码搭建应先调用 `studio.document.create()` 重置为空白文档。

```ts
import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({ storage: false })

try {
  studio.document.create()
  studio.document.rename('发货通知单')

  const page = studio.page.active
  page.elements.add({
    type: 'text',
    x: 15,
    y: 15,
    width: 180,
    height: 12,
    props: { text: '发货通知单', fontSize: 16, fontWeight: '700' },
  })

  console.log('文档名称：', studio.document.data.name)
  console.log('当前页数：', studio.page.list.length)
} finally {
  studio.dispose()
}
```

也可以通过 `@printstack/print-studio/core` 的 `createSeedDocument()` 创建独立空白文档，或通过 `loadBuiltinDocument(key)` 异步读取内置模板（`'welcome'`、`'costSheet'`、`'invoice'`、`'purchaseOrder'`）。

<CodeDemo id="tutorial-create-template" title="创建打印模板与数据源" :height="460" />

## 设置页面尺寸、方向与页边距

在「页面」面板中点击页面条目，会将该页设为活动页，并将画布定位到该页。

Print Studio 使用 **mm（毫米）** 作为所有页面与元素的物理单位，坐标原点位于页面左上角，X 向右、Y 向下。

- **横竖版规则**：页面没有单独的方向字段，`width > height` 即横版，HTML / PDF 与打印管线会自动识别。
- **内置纸张预设**：可从 `@printstack/print-studio/core` 导入 `PAGE_PRESETS`（含 A4 纵横、A5、Letter、80×200mm 与 58×160mm 小票），按尺寸查找使用。
- **页面模板覆盖规则**：关联了页面模板（含默认空白模板）的页面，其尺寸、背景色和页边距由页面模板决定；如需为单页设置独立背景或尺寸，应先调用 `studio.template.detach(page)` 解除关联（或创建独立模板）。

```ts
import { createDesigner } from '@printstack/print-studio'
import { PAGE_PRESETS } from '@printstack/print-studio/core'

const studio = createDesigner({ storage: false })

try {
  studio.document.create()

  // 使用预设查找 A4 横版（297 × 210 mm）
  const a4Landscape = PAGE_PRESETS.find(
    (preset) => preset.width === 297 && preset.height === 210,
  )

  const orderPage = studio.page.create({
    name: '横向单据',
    width: a4Landscape?.width ?? 297,
    height: a4Landscape?.height ?? 210,
    margins: { top: 12, right: 10, bottom: 15, left: 10 },
  })
  studio.page.setActive(orderPage)

  // 复制并安全删除副本
  const copiedPage = studio.page.duplicate(orderPage)
  if (copiedPage) {
    studio.page.remove(copiedPage)
  }
} finally {
  studio.dispose()
}
```

<CodeDemo id="tutorial-page-size" title="页面尺寸、方向与页边距配置" :height="460" />

## 模板保存与加载

### 序列化与保存回调

- `studio.export.json()`：返回当前文档的完整 JSON 字符串，不触发下载。
- `studio.document.save()`：调用创建实例时传入的 `onSave(document)` 回调；若未配置 `onSave` 会直接抛出异常。
- `studio.document.dirty`：标识文档相对上次保存基准是否有未保存修改。

### 宽容加载与反序列化

从服务端或本地存储加载外部 JSON 时，推荐使用 `deserializeDocument(raw, registry)` 显式检查 `skippedTypes`（未注册元素类型会被剔除，不会导致整份文档无法打开），再交由 `studio.document.load(document)` 装载：

```ts
import { createDesigner } from '@printstack/print-studio'
import {
  createBuiltinElementRegistry,
  deserializeDocument,
  DesignerException,
} from '@printstack/print-studio/core'

const studio = createDesigner({
  storage: false,
  onSave: async (document) => {
    localStorage.setItem('saved-template', JSON.stringify(document))
  },
})

try {
  await studio.document.save()

  const rawJson = localStorage.getItem('saved-template')
  if (rawJson) {
    const parsed: unknown = JSON.parse(rawJson)
    const { document, skippedTypes } = deserializeDocument(
      parsed,
      createBuiltinElementRegistry(),
    )
    if (skippedTypes.length > 0) {
      console.warn('已跳过未注册的元素类型：', skippedTypes)
    }
    studio.document.load(document)
  }
} catch (error) {
  if (error instanceof DesignerException) {
    console.error('文档领域异常：', error.code, error.message)
  } else {
    throw error
  }
} finally {
  studio.dispose()
}
```

<CodeDemo id="tutorial-save-load" title="模板序列化保存与加载恢复" :height="460" />

## 限制与注意事项

- 文档始终至少保留一页，尝试删除最后一页不会生效；`studio.page.active` 始终返回有效页面句柄。
- `studio.document.data` 和页面句柄的 `data` 是只读快照，直接修改其字段不会更新文档。
- 调用 `document.load()` / `loadJson()` / `create()` 会重置撤销重做历史，旧页面与旧元素句柄应重新查询。
- 详细接口签名见 [文档管理 API](/api/document) 与 [页面管理 API](/api/page)。
