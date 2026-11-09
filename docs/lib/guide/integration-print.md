# 预览与打印

模板就绪后，用 `studio.preview(input)` 查看注入业务数据后的输出效果，用 `studio.print(input)` 调起浏览器打印。本页覆盖预览形态、使用指定模板打印的完整流程、打印配置参数与结果语义。输出选项类型细节见[输出与渲染选项](./output-options)。

<ExampleFrame example="output" title="预览与输出练习" />

## 预览

```ts
// 全屏预览：不传容器，库创建全屏遮罩，右上角可关闭
const fullscreen = await studio.preview(input)
console.log(fullscreen.warnings)
fullscreen.close()

// 嵌入预览：填满宿主提供的容器，容器需要明确高度
const container = document.querySelector<HTMLElement>('#print-preview')
if (!container) {
  throw new Error('预览容器不存在')
}
container.style.height = '70vh'
const embedded = await studio.preview(input, { container, timeoutMs: 30000 })
embedded.close()
```

`preview` 返回 `PreviewHandle`：

| 成员 | 说明 |
| --- | --- |
| `element` | 预览用的 `HTMLIFrameElement`，可用于自定义布局 |
| `warnings` | 展开与帧加载过程中的告警（如图片加载失败） |
| `close()` | 关闭预览并中止加载 |

刷新数据前先 `close()` 旧句柄，避免预览叠加；需要快速切换订单时，先取消旧请求再打开新预览（可参考示例库 `output.ts` 中的 `createPreviewController`，它组合 `AbortSignal` 与代数校验拒绝过期结果）。省略 `input` 时使用数据源示例数据。

## 使用指定模板打印

业务系统通常把打印模板保存在服务端，打印时加载 JSON、注入本次数据、调起打印。完整流程：

```ts
import { createPrintStudio } from 'print-studio'

// 1. 初始化工作区（或复用编辑页的工作区）
const studio = createPrintStudio({ storage: false })

// 2. 加载指定模板：业务接口返回保存的模板 JSON
const response = await fetch('/api/print-templates/receipt')
if (!response.ok) {
  throw new Error(`加载失败：${response.status}`)
}
studio.document.loadJson(await response.text())

// 3. 注入本次打印数据并调起浏览器打印
const result = await studio.print({
  customer: { name: '张女士' },
  items: [{ name: 'A4 纸', quantity: 2 }],
})
console.log(result.warnings)
```

也可以在初始化时用 `initialDocument` / `createDocument` 直接以指定模板启动工作区（例如后台批量打印服务，不挂设计器）：

```ts
const template = JSON.parse(savedTemplateJson)
const studio = createPrintStudio({ storage: false, initialDocument: template })
await studio.print(input)
studio.dispose()
```

注意术语边界：「指定模板」指保存的整个打印文档（`studio.document` 管理）；多个页面共用的页眉页脚是「页面模板」（`studio.template` 管理），见[页面模板与布局](./layout)。

## 打印配置

`preview` / `print` 共用 `BrowserOutputOptions`：

| 选项 | 类型 | 默认 | 作用 |
| --- | --- | --- | --- |
| `container` | `HTMLElement` | 无（全屏遮罩） | 预览 iframe 的宿主容器；打印时忽略 |
| `signal` | `AbortSignal` | 无 | 取消加载（含渲染与帧就绪等待） |
| `timeoutMs` | `number` | `60000` | 覆盖渲染与 iframe 资源就绪的等待上限，必须为有限正数 |

```ts
const controller = new AbortController()
const task = studio.preview(input, { signal: controller.signal, timeoutMs: 30000 })
controller.abort() // 取消是协作式的，同步计算阶段无法立即中断
```

## 结果语义

- `print` 成功返回表示**打印调用完成**，不等于用户确认打印或设备出纸成功；不要据此更新「已打印」业务状态。纸张、边距、缩放由用户和打印环境决定。
- 告警（`warnings`）应展示给业务用户，重点检查缺失字段、数组绑定和图片加载。
- 预览和打印会等待帧内字体就绪与图片加载完成后才返回；无需额外等待 `document.fonts.ready`。
- 调用 `print()` 后不要立即 `studio.dispose()`，应随宿主页面或打印任务生命周期清理，避免打印帧被提前移除。
- 预览 / 打印失败会拒绝 Promise，由调用方按[错误与告警](./errors)处理。

## 预期结果

- `preview(input)` 全屏调用后出现遮罩预览，页眉页脚、分页、循环与跟随按本次数据计算；`close()` 后页面恢复。
- 传入 `container` 时预览填满容器；未设高度会被压扁，这是最常见的接入问题。
- 模板 JSON 加载失败（如未注册元素类型）时 `loadJson` 抛出领域异常并附原因，模板与历史保持不变。

确认打印效果后，需要生成文件交给宿主时进入[导出文件](./integration-export)。
