# 8. 模板预览

「预览」在 Lib 模式下有五种形态，先分清再选 API：

| 形态 | 调用 | 看到什么 |
| --- | --- | --- |
| 模板编辑视图 | `studio.mount({ el })` | 设计器画布（编辑态，空白或示例数据） |
| 带数据画布预览 | `settings.previewWithData` | 画布按 `sampleData` 渲染绑定 |
| 带数据输出预览 | `studio.preview(input)` | **成品视图**：渲染真实数据的 iframe |
| 打印预览 | `studio.print(input)` | 浏览器打印对话框内的分页预览 |
| 自定义展示 | `studio.toHTML(input)` | HTML 字符串，自行嵌入页面 |

## preview()：带数据预览

```ts
// 全屏遮罩（带关闭按钮）
const handle = await studio.preview({ customer: { name: '张女士' } })
handle.close()

// 嵌入指定容器
const embedded = await studio.preview(input, {
  container: document.getElementById('preview-box')!,
})
console.log(embedded.warnings)
```

<ApiTable
  label="选项"
  :defaults="true"
  :rows="[
    { name: 'container', type: 'HTMLElement', summary: '嵌入容器', description: '需明确高度；缺省全屏遮罩' },
    { name: 'timeoutMs', type: 'number', summary: '等待上限', default: '60000', description: '覆盖渲染与 iframe 资源就绪' },
    { name: 'signal', type: 'AbortSignal', summary: '取消' },
  ]"
/>

返回 `PreviewHandle`：`element`（iframe）、`warnings`、`close()`。

## previewWithData：画布内预览

```ts
const studio = createPrintStudio({
  storage: false,
  // 挂载时经 settings 开启
})
await studio.mount({
  el: '#designer',
  settings: { previewWithData: true },
})
```

画布即按各数据源 `sampleData` 渲染绑定值。

## 自定义预览容器

```ts
const { html } = await studio.toHTML(input)
box.innerHTML = html // HTML 自带样式与 @page 规则，可直接嵌入
```

## 注意事项

- 预览与打印共用渲染管线：展开循环 → 物化模板 → HTML。**预览结果 ≠ 可编辑文档**。
- `preview()` 的 Promise resolve 表示 iframe 内容就绪；`close()` 中止加载并移除。
- 需要在预览后打印时直接调 `print(input)`，不要复用预览 iframe（打印管线会自建隐藏 iframe）。

下一课：[执行打印](./print)。
