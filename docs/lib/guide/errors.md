# 错误与告警

<script setup>
import ExampleFrame from '../.vitepress/components/example-frame.vue'
</script>

本页覆盖统一错误处理、命令执行语义、外部异步任务的错误上报、告警与异常的区别，以及实例销毁前的资源清理。`studio.errors` 是全局错误出口：领域异常在此展示与记录，业务调用方负责接住 Promise 失败并恢复界面。

## Demo：统一错误提示与记录

自定义规则应区分面向用户的领域异常与编程错误。领域异常展示 `userMessage`，其他错误展示通用提示，完整错误交给记录回调。演练场运行了等价逻辑，可点击按钮观察提示与记录两条链路：

```ts
import { createErrorRuntime, createPrintStudio } from 'print-studio'
import { DesignerException } from 'print-studio/core'

const errors = createErrorRuntime({
  report(event) {
    console.error('打印任务失败', event.context.source, event.error)
  },
})
const removeRule = errors.addRule(
  {
    match() {
      return true
    },
    handle(event) {
      const message =
        event.error instanceof DesignerException
          ? event.error.userMessage
          : '操作失败，请重试或联系管理员'
      console.log('在业务页面展示：', message)
      return { handled: true }
    },
  },
  { prepend: true },
)
const studio = createPrintStudio({ errors, storage: false })
try {
  studio.document.loadJson('{invalid json')
} catch (error) {
  await errors.capture(error, { source: 'business.import' })
  console.log('导入未完成，允许用户重新选择文件')
}
removeRule()
studio.dispose()
```

<ExampleFrame example="errors" title="统一错误提示与记录演示" />

facade 操作失败会进入 `studio.errors`，同步操作仍抛错，异步操作仍拒绝 Promise。业务调用方应接住失败以恢复按钮、表单或任务状态。错误规则首个匹配生效；`addRule` 返回移除函数。

同步 facade 在抛出时已发起捕获，但错误规则可能尚未执行完成。示例在 `catch` 中再次等待同一个错误对象，确保处理完成后再移除规则。通常只需恢复业务状态，不必重复捕获；同一 `ErrorRuntime` 会复用同一错误对象的处理 Promise，重复捕获返回 `duplicate: true`，不会重复提示或记录。按对象身份去重，不按文案；字符串等原始值不会去重。

`createErrorRuntime` 可配置 `rules/defaultRules/report/onFailure`。规则返回 `handled`（是否已处理）、可选 `report: false`（不记录）、`code/data`（业务附加信息）。`onFailure` 处理错误规则或记录回调自身失败。

需要观察所有进入错误运行时的失败时，可以订阅 `studio.errors`：

```ts
const offErrors = studio.errors.subscribe((event) => {
  console.error(event.context.source, event.error)
})
offErrors()
```

`subscribe(listener: (event: ErrorEvent) => void)` 返回解绑函数，不回放历史错误，也不改变错误是否已处理；展示仍由 `addRule` 配置。监听器在规则处理前收到事件，包含 `error` 和 `context`；监听器自身抛出的错误会交给 `onFailure`，不会阻止其他监听器或规则执行。相同错误对象仍按错误运行时规则去重，仅通知一次。自定义注入的 `ErrorRuntime` 也必须实现 `subscribe`。

创建实例期间的配置或初始化失败直接从工厂抛出，尚无可用实例时由创建方处理。`createPrintRenderer` 的输出操作同样先捕获再拒绝 Promise，见[纯输出渲染](./renderer)。

## 命令：执行与界面分发

下面的 `ctx` 是插件 `setup(ctx)` 或设计器 `ready` 提供的 `EditorContext`，不是 facade。

| 调用 | 成功与失败语义 | 使用场景 |
| --- | --- | --- |
| `ctx.commands.execute(id, ...args)` | 成功返回 `true`；失败发射 `command:error` 并拒绝 Promise；未知命令同时发射 `command:unknown` 并抛错 | 业务流程、组合命令，需要判断执行结果 |
| `ctx.commands.dispatch(id, ...args)` | 返回 `Promise<void>`；捕获执行失败并等待 `ctx.errors.capture` | 菜单、快捷键等界面触发入口 |

`dispatch` 完成不表示命令成功。需要按成功或失败决定后续步骤时使用 `execute` 并 `await`；组合命令也应等待嵌套的 `execute`，让内层失败终止外层成功流程。成功事件顺序为 `command:before` → `command:after`；运行失败发射 `command:error`，不会发射对应的 `command:after`。内置错误插件将 `command:error` 汇入 `ctx.errors`，同一错误经过嵌套命令或界面捕获时由错误运行时去重。

```ts
ctx.commands.register({
  id: 'business.saveThenClose',
  title: '保存并关闭',
  async run(context) {
    await context.commands.execute('file.save')
    closeWorkspace()
  },
})
await ctx.commands.dispatch('business.saveThenClose')
```

`closeWorkspace` 由宿主提供。错误已统一处理时，按钮或表单回调只恢复本地状态；外部异步任务失败则显式 `capture`。内置文件选择的用户取消按正常分支返回，文档或图片读取失败作为领域异常上抛。

## 外部异步任务错误

```ts
async function loadFromServer() {
  let json: string
  try {
    const response = await fetch('/api/print-templates/invoice')
    if (!response.ok) {
      throw new Error(`读取失败：${response.status}`)
    }
    json = await response.text()
  } catch (error) {
    await studio.errors.capture(error, { source: 'business.loadTemplate' })
    return
  }
  studio.document.loadJson(json)
}
```

仅对 facade 之外的失败显式 `capture`。上例 `loadJson` 失败仍由 facade 处理并向调用方抛出。用户取消导出可以通过自己的 `AbortSignal` 判断并恢复界面。

## 告警不等于异常

```ts
const result = await studio.toHTML({ items: [] })
if (result.warnings.length > 0) {
  console.log('请确认以下输出提示：', result.warnings)
}
```

绑定缺失等可恢复问题可能产生告警而仍返回结果；不要仅以 Promise 成功作为输出完整的判断。区块创建返回 `undefined` 是另一种预期失败形式，应检查返回值后再使用。

HTML 元素渲染失败、PDF 元素绘制失败和旋转元素栅格化失败会抛出 `DesignerException`，保留 `cause` 及错误码（如 `render.html-element-failed`、`render.pdf-element-failed`）；不会跳过失败元素后返回成功，也不再把旋转 PDF 元素降级为无旋转输出。可见元素类型未注册属于契约错误，直接抛出普通 `Error`。这些失败应走统一错误处理，不能仅检查 `warnings`。

字体加载或嵌入失败同样拒绝输出，错误码为 `render.font-load-failed`；资源任务超时为 `render.resource-timeout`，运行时销毁取消待完成渲染为 `render.cancelled`。调用方主动取消时通过自己的 `AbortSignal` 判断，不依赖统一错误码。预览、打印中的图片失败可显示占位并产生告警，字体失败则阻止继续输出。超时与字体配置见[导出文件](./integration-export)。

## 清理资源

```ts
const off = studio.events.on('document:changed', () => {
  console.log(studio.document.dirty)
})
const preview = await studio.preview()

function closeWorkspace() {
  off()
  preview.close()
  studio.dispose()
}
```

`createPrintStudio()` 创建的实例由持有方销毁，即使它在 Vue `setup` 中创建也需安排清理。当前 Vue 作用域中的 `usePrintStudio()` 自动释放 facade；仅当它创建了运行时才一并释放运行时，复用的外部或注入上下文由原持有方销毁，见[设计器状态与上下文](./designer-state#资源所有权)。`createPrintRenderer()` 同样由持有方手动销毁。

命令式挂载通过 `unmount()` 清理视图，是否同时销毁工作区取决于是否传入外部 `studio`，见[mountPrintDesigner()](./mount-print-designer#所有权与清理)。`studio.state.subscribe` 随 facade 销毁自动解绑；`studio.errors.subscribe` 的解绑函数由订阅方持有并清理，尤其是共享外部错误运行时时。

关闭预览、取消待完成的预览/导出请求后再释放工作区；销毁后的句柄与 facade 不再用于读取或修改。纯导出任务可以在 `try/finally` 中销毁，浏览器打印则保留实例到打印交互结束或页面退出。
