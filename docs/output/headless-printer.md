# 纯输出运行时

当模板 JSON 已由设计器定稿并保存在服务端，运行态业务页面只需要「加载模板 + 注入业务数据 → 预览 / 打印 / 导出 HTML 或 PDF」时，应使用 `@printstack/print-studio/printer` 提供的 `createPrinter()`，避免加载可视化设计器界面与编辑状态管理代码。

## 何时使用纯输出运行时

| 对比维度 | `createDesigner()` | `createPrinter()` |
| --- | --- | --- |
| 适用阶段 | 模板设计、代码拼装模板、带编辑器的业务页 | 已有模板 JSON 的运行态输出、后台批量导出 |
| 是否包含编辑 UI / 历史 / 事件 | 是 | 否（无文档编辑状态与事件总线） |
| 输出调用签名 | `studio.toPDF(input?, options?)`（模板存于实例内） | `printer.toPDF(template, input, options?)`（每次显式传入模板） |
| 省略 `input` 行为 | 自动回退数据源 `sampleData` | **不可省略**；无业务数据时必须显式传入 `{}` |

## 完整使用示例

从业务接口获取模板 JSON 后，先经 `deserializeDocument(raw, printer.elements)` 反序列化并检查 `skippedTypes`，再执行输出并在 `finally` 中释放实例：

```ts
import { createErrorRuntime } from '@printstack/print-studio'
import { deserializeDocument } from '@printstack/print-studio/core'
import { createPrinter } from '@printstack/print-studio/printer'

export async function renderInvoicePdf(
  templateUrl: string,
  orderInput: Record<string, unknown>,
): Promise<Blob> {
  const printer = createPrinter({
    errors: createErrorRuntime({
      report(event) {
        console.error('纯输出失败：', event.context.source, event.error)
      },
    }),
    rendering: {
      imageLoadTimeoutMs: 15000,
    },
  })

  try {
    const response = await fetch(templateUrl)
    if (!response.ok) {
      throw new Error(`模板拉取失败：HTTP ${response.status}`)
    }
    const raw: unknown = await response.json()
    const { document, skippedTypes } = deserializeDocument(
      raw,
      printer.elements,
    )
    if (skippedTypes.length > 0) {
      console.warn('已跳过未注册的元素类型：', skippedTypes)
    }

    const { blob, warnings } = await printer.toPDF(document, orderInput, {
      rasterPxPerMm: 300 / 25.4,
    })
    if (warnings.length > 0) {
      console.warn('PDF 渲染告警：', warnings)
    }
    return blob
  } finally {
    printer.dispose()
  }
}
```

<CodeDemo id="renderer" title="无编辑界面纯输出运行时（HTML / PDF / 预览）演示" :height="540" />

## 按需裁剪元素集合与扩展自定义元素

默认省略 `elements` 时，`createPrinter()` 会自动注册全部九种内置元素。需要进一步缩小打包体积时，可仅传入模板实际用到的元素：

```ts
import {
  createPrinter,
  tableElement,
  textElement,
} from '@printstack/print-studio/printer'

const minimalPrinter = createPrinter({
  elements: [textElement, tableElement],
})
```

::: warning `elements` 选项会替换内置元素
向 `createPrinter({ elements })` 传入数组后，**不会**自动注册其余内置元素。如需在全部内置元素基础上追加自定义元素，请合并传入 `[...builtinElements, customElement]`，或使用 `resources` 选项（`resources` 会在内置元素基础上追加）。
:::

```ts
import {
  builtinElements,
  createPrinter,
} from '@printstack/print-studio/printer'
import { defineElement } from '@printstack/print-studio/core'

const customBadge = defineElement({
  type: 'custom-badge',
  label: '徽章',
  defaultSize: { width: 20, height: 8 },
  createProps: () => ({ text: 'VIP' }),
  toHtml: ({ props }) => `<span>${String(props.text ?? '')}</span>`,
})

const printer = createPrinter({
  elements: [...builtinElements, customBadge],
})
```

## 接入桌面或自定义打印目标

通过 `createPrinter({ printTargets })` 可在不挂载设计器的页面中路由到桌面静默打印目标（例如配合 `@printstack/bridge/studio` 的 `createPrintTarget()`）：

```ts
import { createPrintClient } from '@printstack/bridge'
import { createPrintTarget } from '@printstack/bridge/studio'
import { createPrinter } from '@printstack/print-studio/printer'
import type { PrintDocument } from '@printstack/print-studio/core'

export async function silentPrintOrder(
  template: PrintDocument,
  input: Record<string, unknown>,
): Promise<void> {
  const client = createPrintClient({ account: '仓库工作台' })
  const printer = createPrinter({
    printTargets: [createPrintTarget({ client, defaultTarget: 'desktop' })],
  })

  try {
    await client.connect()
    const job = await printer.print(template, input, {
      target: 'desktop',
      options: { mode: 'silent' },
    })
    await client.jobs.wait(job.id)
  } finally {
    printer.dispose()
    client.dispose()
  }
}
```

## 限制与注意事项

- 输出前会自动按当前元素注册表补全缺失属性并执行 `normalizeProps`，**不会**修改调用方传入的 `template` 对象。
- `printer.preview()` 仅支持 iframe 预览（不含设计器预览对话框选项）；预览打开期间调用 `printer.dispose()` 会关闭预览窗口。
- 完整选项、方法与 `PrintTargetTypes` 声明合并细节见 [纯输出打印器 API](/api/printer)。
