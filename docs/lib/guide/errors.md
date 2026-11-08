# 错误、告警与生命周期

## Demo：统一错误提示与记录

```ts
import { createErrorRuntime, createPrintStudio } from 'print-studio'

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
        event.error instanceof Error ? event.error.message : String(event.error)
      console.log('在业务页面展示：', message)
      return { handled: true }
    },
  },
  { prepend: true },
)
const studio = createPrintStudio({ errors, storage: false })
try {
  studio.document.loadJson('{invalid json')
} catch {
  console.log('导入未完成，允许用户重新选择文件')
}
removeRule()
studio.dispose()
```

facade 操作失败会进入 `studio.errors`，同步操作仍抛错，异步操作仍拒绝 Promise。业务调用方应接住失败以恢复按钮、表单或任务状态，不必再次重复上报同一次 facade 失败。错误规则首个匹配生效；`addRule` 返回移除函数。

`createErrorRuntime` 可配置 `rules/defaultRules/report/onFailure`。规则返回 `handled`（是否已处理）、可选 `report: false`（不记录）、`code/data`（业务附加信息）。`onFailure` 处理错误规则或记录回调自身失败。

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

绑定缺失或资源问题可能产生告警而仍返回结果；不要仅以 Promise 成功作为输出完整的判断。区块创建返回 `undefined` 是另一种预期失败形式，应检查返回值后再使用。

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

非 Vue 实例由持有方销毁；Vue 组件作用域中的 `usePrintStudio()` 自动清理。关闭预览、取消待完成的预览/导出请求后再释放工作区；销毁后的句柄与 facade 不再用于读取或修改。纯导出任务可以在 `try/finally` 中销毁，浏览器打印则保留实例到打印交互结束或页面退出。
