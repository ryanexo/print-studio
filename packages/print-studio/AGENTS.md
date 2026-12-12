# AGENTS.md — Print Studio 开发入口

本文件适用于 `packages/print-studio`。仓库通用约束见[根目录 AGENTS.md](../../AGENTS.md)。

## 规则目录

修改前阅读以下规则：

- [architecture.md](.agents/architecture.md)：分层与依赖、状态管理、事件机制、异常处理架构。
- [rules.md](.agents/rules.md)：语法、命名、代码风格与类型约束。
- [extension.md](.agents/extension.md)：插件、命令、事件、元素、解析器及异常展示策略的扩展方式。
- [glossary.md](.agents/glossary.md)：标准术语、界面命名、代码映射及易混概念，需求描述与实现统一遵循。
- [comment.md](.agents/comment.md)：函数、方法、类型、接口、枚举、Vue 组件及 Composable 等注释编写约束。
- [inspector-layout.md](.agents/inspector-layout.md)：属性面板的排序、卡片、控件密度与扩展布局原则。
- [docs.md](.agents/docs.md)：docs 站点与本包能力对应的文档反写索引，公共能力变更时对照更新。

## 核心架构约束

- `core` 保持框架无关；`core` / `parser` 禁止引入 `designer` 或 Vue 组件。
- 编辑器全局状态由 `src/designer/stores/editor-store.ts` 聚合领域子 store，文档数据与历史记录各保持唯一来源；组件通过命名空间 action 修改。
- 不得绕过事件、命令、插件系统另搞直连；不得硬编码元素类型分支。
- 异常分类处理并统一汇入 `ctx.errors`，不得在组件或服务中吞错。

## 验证

- 修改端到端测试时，使用 `pnpm --filter @printstack/print-studio typecheck:tests` 单独检查测试类型；构建产物和启动端到端测试服务器前会自动执行此检查。
- 涉及事件流的修改，在 Dev 控制台用 `window.__designer.events.on('*', console.log)` 观察事件流。
