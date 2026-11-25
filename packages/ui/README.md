# @printstack/ui

工作区共用的 Vue 基础界面能力。`@printstack/ui` 提供 `useKeyboardShortcuts`；`@printstack/ui/components` 提供通用 `Surface` 容器和 `createButtonGroup` 工厂。按钮组工厂由宿主注入类名前缀及弹层包装能力。`Surface` 使用 Tailwind 类名，使用 Tailwind CSS 的消费方在样式入口写入 `@import '@printstack/ui/styles.css';`，由包声明需扫描的组件源码。

`pnpm --filter @printstack/ui build` 生成 JavaScript 和类型声明；工作区应用通过包入口使用源码，以参与各自的样式构建。

Print Studio 的表单、按钮组和设计系统样式继续通过 `@printstack/print-studio/ui` 与 `@printstack/print-studio/design-system.css` 使用。
