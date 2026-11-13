# 9. 执行打印

`studio.print(input, options?)` 把模板 + 数据渲染为分页 HTML，注入隐藏 iframe 并调用浏览器打印。

## 基本用法

```ts
const { warnings } = await studio.print({
  customer: { name: '张女士' },
  items: [/* … */],
})
console.log(warnings)
```

## 结果语义（重要）

| 阶段 | `print()` 返回代表的含义 |
| --- | --- |
| resolve | 打印任务已提交给浏览器（隐藏 iframe 已调用 `window.print()`） |
| 用户确认 | 由浏览器打印对话框决定，**API 无法感知** |
| 设备出纸 | 同上 |

**返回成功不代表用户确认或设备出纸成功**。需要知道用户是否打印，只能依赖浏览器 `afterprint` 事件的宿主侧封装。内部 `afterprint` 后自动清理 iframe，60s 兜底。

## 指定模板打印（纯输出）

```ts
const renderer = createPrintRenderer()
const { warnings } = await renderer.print(template, input, { timeoutMs: 30000 })
```

## 选项

<ApiTable
  label="选项"
  :defaults="true"
  :rows="[
    { name: 'timeoutMs', type: 'number', summary: '等待上限', default: '60000', description: '覆盖字体准备、渲染与 iframe 就绪；必须为有限正数' },
    { name: 'signal', type: 'AbortSignal', summary: '取消渲染与等待' },
  ]"
/>

## 打印样式

打印 CSS 由渲染管线内联生成，无需业务提供：

- 每页独立 `@page printPageN { size: Wmm Hmm; margin: 0 }`；
- `.print-page { break-after: page }` 保证分页边界；
- `print-color-adjust: exact` 保留背景色。

## 批量打印

```ts
for (const customer of customers) {
  await studio.print({ customer })
}
```

浏览器会把连续调用合并为一次打印会话（同一打印对话框内多份内容）。更高效的批量方式见[第 11 课](./batch)。

## 常见问题

- **没有弹出打印对话框**：检查浏览器是否阻止了自动打印；iframe sandbox 需要 `allow-modals`。
- **打印内容分页错位**：确认页面尺寸与纸张设置一致（`@page size` 已自动写入）。
- **背景色丢失**：在打印对话框勾选「背景图形」。

下一课：[导出 PDF 与 HTML](./export)。
