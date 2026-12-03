# 常见问题与排查

本页按「创建与挂载」「数据与保存」「输出与打印」三个阶段汇总高频问题、成因与解决方法。

## 创建与挂载

### 应该用 `createDesigner()` 还是 `useDesigner()`？

- Vue 3 页面内随组件销毁的实例优先用 `useDesigner()`，离开页面自动 `dispose()`。
- 非 Vue 项目（React / Angular / 原生 TS）或需要跨路由保活的业务模块使用 `createDesigner()`，由持有方显式调用 `dispose()`。
- 已有保存好的模板 JSON 且不需要编辑界面时，使用 [纯输出运行时](/output/headless-printer)（`createPrinter()`）。

### 设计器区域空白或高度为 0

1. 确认挂载容器设置了明确高度（如 `height: 80vh` 或固定像素值）。
2. 容器位于 flex / grid 布局中时，为承载设计器的子项设置 `min-height: 0` 允许收缩。
3. 排查启动异常：在 `studio.mount({ el, onError })` 或 `<PrintDesigner @error="..." />` 中打印错误，并移除默认脚手架样式中对容器宽度的居中限制。

### 挂载时提示 already mounted 或 `mount()` Promise 被拒绝

- 同一个设计器实例或同一个 DOM 容器同时只能挂载一次；重新挂载前需先调用 `studio.unmount()`（或旧 `attachDesigner()` 句柄的 `unmount()`）。
- 在 `mount()` 尚未完成时调用 `unmount()` 会使挂起中的 Promise 以 `AbortError` 拒绝，业务代码应捕获并按需清理。

### 外部按钮修改了文档，但画布没有更新

- 确认按钮与 `<PrintDesigner :studio="studio" />` 使用的是**同一个实例**；兄弟组件各自调用 `useDesigner()` 会创建独立实例。
- 确认未直接修改 `studio.document.data` 或 `element.data.props` 只读快照，所有变更必须走句柄或集合方法。

### `useDesigner()` 传入的 `onSave` 或 `initialDocument` 没有生效

检查是否复用了显式 `context` 或祖先组件注入的上下文。复用上下文时不会重新应用创建选项，应将 `onSave`、`storage`、`rendering` 等配置写在创建上下文的位置；切换文档统一使用 `studio.document.load()` / `loadJson()`。

### 控制台抛出 disposed 相关错误

实例或借用的上下文已被销毁。`useDesigner()` 创建的实例随 Vue 组件卸载自动释放，请勿缓存到全局模块长期调用；跨路由复用请改用 `createDesigner()`。切换文档后也需重新查询页面与元素句柄。

## 数据与保存

### 点击保存报错，或刷新页面后模板改动丢失

- `studio.document.save()` 依赖创建实例时配置的 `onSave` 回调，未配置时直接抛错且界面保存按钮不可用。
- 自动草稿 `storage` 默认值为 `false`（关闭）；`studio.export.json()` 只返回字符串，不会写入存储或触发下载。
- 浏览器 `localStorage` 在隐私模式或超限时也可能抛错，请结合 [最佳实践](./best-practices#统一错误处理与告警检查) 捕获异常。

### 绑定字段在输出中为空，或画布仍显示占位标签

- 设计器画布将绑定变量渲染为可视化标签；要在画布中预览示例数据效果，请开启 `settings.previewWithData: true`。
- 区分两种语法：字符串属性使用双花括号 <span v-pre>`{{ order.number }}`</span>；表格 `bindings.rows` 与循环区块 `collection` 使用裸路径 `'items'`。
- 显式传入 `{}` 表示空输入，不会与数据源 `sampleData` 自动合并；请打印并检查输出返回的 `warnings`。

## 输出与打印

### PDF、字体、图片或表格分页与预期不符

- **字体与跨域图片**：确认元素 `fontFamily` / `fontWeight` 与 `rendering.fonts` 或页面 `@font-face` 精确匹配，且字体与远程图片允许 CORS 读取并符合站点 CSP。跨域样式表不可读时，请在 `rendering.fonts` 显式提供字体 URL。
- **错误码与超时**：字体加载失败会以 `render.font-load-failed` 拒绝输出；资源加载总超时抛出 `render.resource-timeout`，可通过 `execution.timeoutMs` 或预览/打印的 `options.timeoutMs` 调整（默认 `60000ms`）；单张图片解码超时由 `rendering.imageLoadTimeoutMs` 控制（默认 `15000ms`）。
- **表格分页**：跨页续排必须同时配置 `heightMode: 'auto'` 与 `pagination.crossPage: true`；普通文本元素的 `autoHeight` 仅做高度自适应，不做自动跨页拆分。
- **双端差异**：PDF 生成与浏览器打印对话框走不同渲染引擎，打印对话框的纸张缩放、页边距与背景图形选项也会影响纸面效果，建议按目标浏览器分别验收。

### `print()` resolve 是否代表打印机已经出纸？

**不是。** 浏览器打印的 `print()` resolve 仅表示打印对话框已成功调起，无法得知用户点击确认还是取消，也无法获知物理出纸状态。如需指定打印机静默直打并查询系统队列状态，请使用 [桌面打印桥接](/output/desktop-bridge)。
