# 1. 创建实例

一切从 `createDesigner()` 开始：它创建一个 `Designer` 实例——文档、页面、元素、数据、输出与事件的统一操作入口。

前置：无（本课是教程起点）。后续所有课程都依赖本课创建的实例。

## 最小实例

```ts
import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({ storage: false })

// …业务操作…

studio.dispose() // 销毁实例
```

<PlaygroundEmbed example="quick-start" title="第 1 课：创建实例并输出第一张模板" :height="720" />

## 创建选项

<ApiTable
  label="选项"
  :defaults="true"
  :rows="[
    { name: 'storage', type: 'DocumentStorage | false', summary: '自动草稿存储', default: '不启用', description: '传入实现 get / set 的存储对象后启用自动草稿；保存完全由业务控制时无需配置' },
    { name: 'initialDocument', type: 'PrintDocument', summary: '初始文档', description: '以指定文档开局；缺省且无草稿时使用 createDocument 工厂，工厂也未配置时打开内置欢迎模板' },
    { name: 'onSave', type: '(document: PrintDocument) => Promise<void>', summary: '保存回调', description: 'document.save() 将当前文档对象交给宿主持久化' },
    { name: 'errors', type: 'ErrorRuntime', summary: '错误处理', description: '统一接收库内异常与告警，用法见第 12 课' },
    { name: 'rendering', type: '{ fonts?; imageLoadTimeoutMs?; worker?; workerTimeoutMs? }', summary: '渲染配置', description: 'imageLoadTimeoutMs 默认 15000（毫秒），控制单张图片加载与解码等待；worker 默认 false；workerTimeoutMs 默认 60000（毫秒）' },
    { name: 'elements / parsers', type: '数组', summary: '自定义扩展', description: '实例级注册自定义元素 / 解析器' },
  ]"
/>

完整选项见 API 参考 [createDesigner()](../reference/studio)。

## 生命周期

| 调用 | 语义 |
| --- | --- |
| `mount({ el })` | 挂载设计器视图，异步完成；resolve 即界面与插件就绪 |
| `unmount()` | 移除视图，实例与文档保留；可重复调用 |
| `dispose()` | 销毁实例：视图、事件订阅、插件与渲染资源一并释放，实例不可再用 |

```ts
const studio = createDesigner({ storage: false })
try {
  // 业务操作
} finally {
  studio.dispose()
}
```

::: warning

实例销毁统一由 `dispose()` 承担，建议放在 `finally` 中保证执行。

:::

Vue 项目可用 `useDesigner()` 在组件作用域内创建实例并自动清理。`createDesigner()` 与 `useDesigner()` 两种入口的对比见指南 [简介 · 创建方式](../guide/introduction#创建方式)。

## 检查点

- `studio.document.data` 返回当前文档快照。
- `studio.document.dirty` 标记未保存修改。
- `studio.events.on('document:changed', fn)` 可观察一切修改（返回解绑函数）。

下一课：用这个实例创建第一份[打印模板](./create-template)。
