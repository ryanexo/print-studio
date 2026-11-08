# 用代码设计第一份文档

本页适合用代码生成或修改模板、不需要可视化界面的业务。先按[安装说明](./getting-started#安装库)安装库，在浏览器项目中新建 `src/notice.ts`：

<<< ../examples/code-first.ts

## 逐步理解这个例子

1. `createPrintStudio()` 创建独立工作区，初始已有一个页面和空白页面模板。
2. `document.rename()` 设置文档名；`page.active` 获取已有页面，避免额外新增空白页。
3. `page.update()` 设置 A4 纸张尺寸。页面尺寸和元素几何使用 mm。
4. `page.elements.add()` 添加文本，`props.text` 中的绑定在输出时读取 `customer.name`。
5. `toHTML(input)` 使用当前文档和本次打印数据，返回完整 HTML 与告警；`export.json()` 保存可编辑模板。
6. `finally` 释放只用于本次生成任务的工作区。

## 调用并看到结果

从宿主页面的按钮处理函数中调用：

```ts
import { createNoticeHtml } from './notice'

async function onGenerateClick() {
  const result = await createNoticeHtml()
  console.log(result.html, result.warnings)
  console.log('可保存的模板 JSON：', result.json)
}
```

HTML 中应包含“尊敬的 张女士，您的订单已发货。”。该函数返回内容，不会自动打开预览或下载文件；按钮应按宿主约定处理失败并显示状态。需要下载 HTML / PDF 时参考[输出指南](./runtime)。

## 更新已有元素

在上例 `toHTML()` 之前，可获取创建返回的句柄，或从当前页查询：

```ts
const message = page.elements.list[0]
if (message) {
  page.elements.updateProps(message, { fontSize: 18, color: '#164b85' })
  message.update({ x: 15, width: 180 })
}
```

`message.data` 是快照；编辑使用 `update` / `updateProps`，会进入同一份文档和历史记录。完整操作见[页面、元素与编辑](./design-api)。

## 从保存的模板继续

```ts
import { createPrintStudio } from 'print-studio'

export async function renderSavedNotice(json: string) {
  const studio = createPrintStudio({ storage: false })
  try {
    studio.document.loadJson(json)
    return await studio.toHTML({ customer: { name: '李先生' } })
  } finally {
    studio.dispose()
  }
}
```

如果完全不需要编辑能力，可改用[纯输出实例](./renderer)，每次显式传入文档与数据。需要浏览器预览或打印时，按[输出指南](./runtime)保留工作区到预览或打印交互结束。
