# 嵌入设计器

Print Studio 让用户在你的页面中编辑模板，并用订单等业务数据预览和打印。**模板**保存的是版式；**订单数据**在每次打印时提供，不需要为每张订单另存一个模板。

## 安装并打开设计器

已有浏览器项目时，安装 `@printstack/print-studio`。下例可放入一个现有页面的浏览器入口：

```bash
pnpm add @printstack/print-studio
```

```html
<div id="print-designer" style="height: 80vh"></div>
```

```ts
import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner()
try {
  await studio.mount({ el: '#print-designer' })
} catch (error) {
  studio.dispose()
  throw error
}
```

看到菜单栏、画布和属性面板即表示挂载成功。在宿主页面或组件卸载时调用 `studio.dispose()`。

### 从 2.x 升级

- 原 `/vue` 入口的宿主组件改为在容器就绪时调用 `studio.mount({ el })`，宿主销毁时调用 `studio.dispose()`。Vue、React 和 Angular 的生命周期示例见[多框架接入实战](/integration/frameworks)。
- 原 `/ui` 入口的控件和快捷键由宿主实现；如需复用配色，可导入 `@printstack/print-studio/theme.css`。
- 业务插件通过清单和 `PluginContext` 扩展设计器；插件可注册命令、菜单和工具栏按钮，但不能注入 Vue 面板、页签、槽位或元素预览。无内置预览的元素在画布上以轮廓展示，HTML/PDF 输出仍由元素定义控制。详见[插件与扩展](/api/plugins)。

## 从服务端加载模板并保存

业务系统通常先按模板 ID 从服务端读取模板，再把文档交给设计器。用户点击「文件 → 保存」后，页面将修改写回同一个模板 ID；订单打印页重新读取保存后的模板，搭配所选订单输出。

::: tip 接口契约由业务自定义
下例假设 `GET /api/templates/:id` 返回 `{ document }`、`PUT /api/templates/:id` 接收 `{ name, document }`（与[生产订单示例后端](./frameworks)一致）。字段结构换成本项目的真实接口即可，设计器只关心 `PrintDocument` 对象。
:::

```ts
import { createDesigner } from '@printstack/print-studio'
import type { PrintDocument } from '@printstack/print-studio'

async function openTemplateEditor(templateId: string): Promise<void> {
  // 1. 读取已保存的模板
  const response = await fetch(`/api/templates/${templateId}`)
  if (!response.ok) {
    throw new Error(`模板读取失败：HTTP ${response.status}`)
  }
  const saved = (await response.json()) as {
    name: string
    document: PrintDocument
  }

  // 2. 创建设计器：关闭自动草稿，保存写回服务端
  const studio = createDesigner({
    storage: false,
    initialDocument: saved.document,
    onSave: async (document) => {
      const save = await fetch(`/api/templates/${templateId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: saved.name, document }),
      })
      if (!save.ok) {
        throw new Error(`模板保存失败：HTTP ${save.status}`)
      }
    },
  })

  // 3. 挂载；宿主页面卸载时释放实例
  await studio.mount({ el: '#print-designer' })
  window.addEventListener('pagehide', () => studio.dispose(), { once: true })
}

void openTemplateEditor('contract-a4')
```

- 配置 `onSave` 后才显示「文件 → 保存模板」；未配置时，`studio.document.save()` 会直接抛错。「文件 → 另存为 JSON」始终可用。
- 自动草稿 `storage` 保持 `false`，避免浏览器本地草稿覆盖服务端模板；换模板时统一用 `studio.document.load()` / `loadJson()` 切换。
- 配置项与默认值见[安装与环境配置](/getting-started/installation#核心配置项与默认值)，实例方法见[设计器 API](/api/designer)。

## 用保存好的模板打印订单

模板保存后，打印页面只需读取同一份模板 JSON，注入订单数据输出：

```ts
import { createPrinter } from '@printstack/print-studio'

// 打印页不需要加载设计器 UI
const printer = createPrinter()
try {
  const { document } = await fetch('/api/templates/contract-a4').then(
    (response) => response.json(),
  )
  const input = await fetch('/api/orders/1').then((response) => response.json())
  await printer.preview(document, input)
  // 用户确认后：await printer.print(document, input)
} finally {
  printer.dispose()
}
```

完整链路见[完整接入流程](/getting-started/workflow)；[多框架接入实战](./frameworks)提供完整的读取、写回和打印代码，直接接到生产订单示例的后端。需要选择本机打印机时，再阅读 [Bridge](./bridge)。

## 验证输出链路

接入完成后按两条主线验证：先确认模板与订单数据匹配（模板 ID 一致、绑定字段都有值），再按业务选择的输出方式走通一遍。四种输出方式的取舍：

| 输出方式 | 适用场景 | 阅读文档 |
| --- | --- | --- |
| 浏览器预览后打印 | 用户在页面确认后出纸 | [浏览器预览与打印](/output/preview-and-print) |
| 纯输出运行时 | 页面只渲染打印，不加载设计器 | [纯输出运行时](/output/headless-printer) |
| 桌面客户端预览打印 | 需要选择本机打印机或纸盘 | [桌面打印桥接](/output/desktop-bridge) |
| 桌面静默直打 | 无人工确认，提交后直接出纸 | [安装桌面打印客户端](./desktop) 与 [连接本地打印服务](./bridge) |

注意 `print()` / `preview()` 正常返回不代表纸张已经输出，出纸语义与超时处理见[浏览器预览与打印](/output/preview-and-print)与[常见问题：输出与打印](/guide/faq/output)。
