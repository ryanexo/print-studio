# 安装与初始化

安装、样式、挂载与实例生命周期相关的问题。

## 安装后样式丢失或界面错乱

**问题现象**：设计器挂载成功但控件挤成一团、没有样式。

**可能原因**：包的 CSS 入口未被正确解析；无构建工具场景 `assets/` 相对路径被破坏。

**排查步骤**：

1. 检查网络面板是否加载了 `design-system.css`。
2. 无构建工具部署时确认 `dist/browser/` 整目录部署且 `assets/` 保持相对引用。

**解决方案**：打包项目直接 `import` 包入口即可带出样式；静态部署保留目录结构。详见[安装与环境配置](/getting-started/installation#直接使用浏览器产物无构建工具)。

**相关文档**：[安装与环境配置](/getting-started/installation)

## 模块格式报错（ESM）

**问题现象**：构建或运行时报 `export` 或模块解析错误。

**可能原因**：宿主打包配置过旧，无法处理 ESM 入口。

**排查步骤**：确认宿主项目使用 ESM 配置，并检查 package.json 的 `exports`。

**解决方案**：npm 项目使用默认 ESM 入口；无构建工具的浏览器场景使用 `print-studio.loader.js` 渐进式挂载，或使用 `print-studio.es.js` 直接访问 ESM API。普通 `<script>` 使用 `print-studio.iife.js`（全局 `window.PrintStudio`）。

只需要输出时，使用独立的 `print-studio.printer.es.js` 或 `print-studio.printer.iife.js`（全局 `window.PrintStudioPrinter`）。

**相关文档**：[安装与环境配置](/getting-started/installation)

## 应该用 `createDesigner()` 还是 `useDesigner()`？

**问题现象**：不确定实例入口怎么选。

**解决方案**：

- Vue 3 页面内可用 `useDesigner()`，并通过宿主的 `onScopeDispose(() => studio.dispose())` 随组件释放实例。
- 非 Vue 项目（React / Angular / 原生 TS）或需要跨路由保活的业务模块使用 `createDesigner()`，由持有方显式调用 `dispose()`。
- 已有保存好的模板 JSON 且不需要编辑界面时，使用[纯输出运行时](/output/headless-printer)（`createPrinter()`）。

**相关文档**：[Vue 3 组件集成](/integration/vue)、[多框架接入实战](/integration/frameworks)

## 设计器区域空白或高度为 0

**问题现象**：挂载后看不到画布，或容器高度塌陷。

**可能原因**：容器没有明确高度；容器处于 flex / grid 布局中被压缩；启动阶段有未被观察的异常。

**排查步骤**：

1. 检查容器计算高度是否为 0（DevTools 查看 computed height）。
2. 容器位于 flex / grid 布局中时，确认子项设置了 `min-height: 0`。
3. 在 `studio.mount({ el, onError })` 或 `<PrintDesigner @error="..." />` 打印启动错误，并移除脚手架样式中对容器宽度的居中限制。

**解决方案**：给挂载容器固定高度（如 `height: 80vh`）并保证宽度为正值。

**相关文档**：[嵌入设计器](/integration/print-studio)、[Vue 3 组件集成](/integration/vue)

## 挂载报 already mounted 或 `mount()` 被拒绝

**问题现象**：重复挂载时抛错，或 `mount()` Promise 以 `AbortError` 拒绝。

**可能原因**：同一实例或同一 DOM 容器被挂载两次；`mount()` 未完成时就调用 `unmount()`。

**解决方案**：

- 重新挂载前先调用 `studio.unmount()`（或 `attachDesigner()` 句柄的 `unmount()`）。
- `mount()` 未完成时调用 `unmount()` 会让挂起 Promise 以 `AbortError` 拒绝，业务代码应捕获并按需清理。

**相关文档**：[设计器实例 API](/api/designer)

## 外部按钮修改了文档，但画布没有更新

**问题现象**：按钮点击后画布无变化。

**可能原因**：按钮与画布用了**不同实例**；或直接修改了只读快照。

**排查步骤**：确认按钮与 `<PrintDesigner :studio="studio" />` 使用同一个实例；兄弟组件各自调用 `useDesigner()` 会创建独立实例。

**解决方案**：共享同一个 `studio`；所有变更走句柄或集合方法，不要直接修改 `studio.document.data` 或 `element.data.props` 快照。

**相关文档**：[Vue 3 组件集成](/integration/vue#上下文选择与共享规则)

## 控制台抛出 disposed 相关错误

**问题现象**：调用实例方法时报已销毁。

**可能原因**：实例已被创建方释放，却被缓存到全局长期调用。

**解决方案**：跨路由复用改用 `createDesigner()`；切换文档后重新查询页面与元素句柄（旧句柄失效）。

**相关文档**：[核心概念与架构](/getting-started/concepts#实例生命周期)
