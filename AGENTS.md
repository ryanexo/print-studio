# AGENTS.md — 开发入口

## 全局原则

**全局视角优先，保持高度抽象、可插拔、可替换、可扩展。** 修改前先审视现有架构、相似场景及通用能力，优先复用或扩展已有机制；存在明确复用价值时进行合理抽象，避免局部重复实现和过度设计。以需求为起点，以全局为分析范围，以最小合理改动为边界。新功能优先通过注册和扩展实现，遵循开闭原则。

**除非用户主动要求，否则禁止新增、修改任何文档**

**禁止读取 `docs-human` 目录下的任何文档。**

## 规则目录

Agent 开发约束集中存放于 `.agents/`，`docs/` 用于项目使用指南与 API 文档。以下文档修改前必须阅读，适用于整个项目：

- [architecture.md](.agents/architecture.md)：分层与依赖、状态管理、事件机制、异常处理架构。
- [coding-rules.md](.agents/coding-rules.md)：语法、命名、代码风格与类型约束。
- [extension-guide.md](.agents/extension-guide.md)：插件、命令、事件、元素、解析器及异常展示策略的扩展方式。
- [glossary.md](.agents/glossary.md)：标准术语、界面命名、代码映射及易混概念，需求描述与实现统一遵循。

架构背景和能力说明见 [README.md](README.md)「扩展架构」章节；约束细则以以上规则文档为准。

## 核心架构约束

- `core` 保持框架无关；`core` / `parser` 禁止引入 `designer` 或 Vue 组件。
- 编辑器全局状态由 `src/designer/stores/editor-store.ts` 聚合领域子 store，文档数据与历史记录各保持唯一来源；组件通过命名空间 action 修改。
- 不得绕过事件、命令、插件系统另搞直连；不得硬编码元素类型分支。
- 异常分类处理并统一汇入 `ctx.errors`，不得在组件或服务中吞错。

## 执行要求

- 修改前阅读规则文档，优先检查已有机制和扩展点。
- 规则变更同步维护对应细则；入口只保留全局原则、核心架构约束和必要的执行要求。
- `pnpm build` 必过。
- 涉及事件流的修改，在 dev 控制台用 `window.__designer.events.on('*', console.log)` 观察事件流。
