# 编码规则

本文件是 [AGENTS.md](../AGENTS.md) 的编码细则，适用于 `apps/client`。

## 文案

- 避免不必要的辅助标签与说明，让布局本身发挥解释作用。

## 代码

- 禁止折叠代码、嵌套三元和 `as any`；异步结果先保存再访问属性。
- 变量、函数和参数使用语义明确的名称；动作函数表达动作，条件变量表达判断含义。
- 复杂逻辑按装配、领域计算、状态、IO 和展示职责拆分；优先使用依赖注入和已有服务。
- 主进程不得把数据库、Electron API 直接塞进可测试的队列逻辑；renderer 不得绕过 preload。
- 跨包依赖以 `workspace:*` 声明，仅通过公开入口使用；样式构建不通过相对路径扫描其他包。
- IPC 和 WebSocket 契约优先复用 `@printstack/print-protocol` 及 `src/shared/` 类型。

## Vue 与样式

- `.vue` 文件区块顺序为 `<script>`、`<template>`、`<style>`；业务函数使用 `function`，配置回调可使用 `const`。
- 全局工作区状态放入 composable；组件通过 props、事件和 composable API 交互。
- 界面文案集中在 `src/renderer/locales/`，key 使用多段点分小驼峰。
- 优先使用设计系统语义色和 Tailwind；自定义 class 遵循 BEM，动态状态使用独立语义属性。
- 模板组件使用 kebab-case 标签；TDesign 组件已按需自动导入，`<t-*>` 无需 import，自动导入未覆盖的组件（如 `DialogCard`）保留显式 import。
- TDesign 字号、控件尺寸和间距统一在 `src/renderer/styles/client-base.css` 维护；表单、表格、分页、标签页、分段控件和菜单必须使用组件默认尺寸，项目基础封装的必用场景、TDesign 降级条件、例外评审和验收门禁遵循 [UX 规范](ux.md)。

## 注释与异常

- 注释遵循 [comment.md](comment.md)，只说明当前 API 的用途、参数、返回值和简短用法。
- 预期取消、关闭和不可用状态使用已有状态模型；真实失败应记录诊断或向上抛出，不以 `catch` 静默处理。
