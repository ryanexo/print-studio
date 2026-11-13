# 1. 创建设计器实例

一切从 `createPrintStudio()` 开始：它创建一个**编辑工作区**，返回 `DesignStudio` 实例——文档、页面、元素、数据、输出与事件的统一操作入口。

## 最小实例

```ts
import { createPrintStudio } from 'print-studio'

const studio = createPrintStudio({ storage: false })

// …业务操作…

studio.dispose() // 用完销毁
```

<PlaygroundEmbed example="quick-start" title="第 1 课：创建实例并输出第一张模板" :height="720" />

## 创建选项

<ApiTable
  label="选项"
  :defaults="true"
  :rows="[
    { name: 'storage', type: 'DocumentStorage | false', summary: '自动草稿存储', default: 'localStorage', description: '传 false 关闭自动草稿，保存完全由业务控制' },
    { name: 'initialDocument', type: 'PrintDocument', summary: '初始文档', description: '以指定文档开局；省略时打开内置欢迎模板' },
    { name: 'onSave', type: '(json) => void | Promise<void>', summary: '保存回调', description: 'document.save() 交给宿主' },
    { name: 'rendering', type: '{ fonts?; worker; workerTimeoutMs }', summary: '渲染配置', description: 'worker 默认 false' },
    { name: 'elements / parsers', type: '数组', summary: '自定义扩展', description: '实例级注册自定义元素 / 解析器' },
  ]"
/>

## 生命周期三件套

| 调用 | 语义 |
| --- | --- |
| `mount({ el })` | 挂载设计器视图（按需加载，异步）；resolve 即就绪 |
| `unmount()` | 只卸载视图，工作区与文档保留，可重复调用 |
| `dispose()` | 销毁工作区（联动 unmount），实例不可再用 |

::: warning
没有 `destroy()` 方法——销毁由 `dispose()` 承担。必须放在 `finally` 中保证执行。
:::

```ts
const studio = createPrintStudio({ storage: false })
try {
  // 业务操作
} finally {
  studio.dispose()
}
```

Vue 项目用 `usePrintStudio()` 可省去手动清理（本次创建的运行时随作用域销毁）。两种创建方式的详细对比见指南《[介绍](../guide/introduction)》。

## 检查点

- `studio.document.data` 返回当前文档快照。
- `studio.document.dirty` 标记未保存修改。
- `studio.events.on('document:changed', fn)` 可观察一切修改（返回解绑函数）。

下一课：用这个实例创建第一份[打印模板](./create-template)。
