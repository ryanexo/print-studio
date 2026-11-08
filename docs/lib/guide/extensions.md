# 通过 facade 监听事件

## Demo：同步保存按钮、页面列表和选区

```ts
const offDocument = studio.events.on('document:changed', () => {
  console.log('有修改：', studio.document.dirty)
})
const offSelection = studio.events.on('selection:changed', ({ ids, nodes }) => {
  console.log('选区：', ids, nodes)
})
const offHistory = studio.events.on(
  'history:changed',
  ({ canUndo, canRedo }) => {
    console.log('撤销：', canUndo, '重做：', canRedo)
  },
)
const offPages = studio.events.on('page:added', () => {
  console.log('页面：', studio.page.list)
})

function stopListening() {
  offDocument()
  offSelection()
  offHistory()
  offPages()
}
```

`on` 返回解绑函数，页面卸载或不再关注变化时调用。事件回调内使用 facade 查询当前结果，不修改事件携带的对象。频繁事件适合做轻量刷新，远端保存应由业务层防抖并处理并发。

## 常用事件

| 关注内容 | 事件 |
| --- | --- |
| 文档 | `document:changed/loaded/new/renamed` |
| 页面 | `page:activated/added/copied/removed/updated` |
| 元素 | `element:added/removed/updated/renamed/flags-changed/reordered`、`elements:changed` |
| 排版 | `element:aligned/distributed/nudged/duplicated` |
| 选区和历史 | `selection:changed`、`history:changed/pushed` |
| 剪贴板 | `clipboard:copied/cut/pasted` |
| 数据源 | `datasource:upserted/removed` |
| 页面模板 | `template:added/applied/removed/updated` |
| 循环区块 | `repeat-group:created/removed/updated` |

表中 `/` 表示同域的多个事件名称，例如 `document:changed` 与 `document:loaded`。具体 payload 由 `events.on` 的 TypeScript 提示推导。跟随区块等文档配置变化可统一监听 `document:changed`，不必依赖底层动作通知。

## Demo：排查代码调用产生的变化

```ts
const off = studio.events.on('*', (type, payload) => {
  console.log(type, payload)
})
const page = studio.page.create({ name: '事件演示' })
page.elements.add({ type: 'text', props: { text: '测试' } })
off()
```

通配监听适合开发诊断；生产环境避免记录包含客户数据的完整 payload。这里只订阅通知，文档修改继续使用 facade 方法。
