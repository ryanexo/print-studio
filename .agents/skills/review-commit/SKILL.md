---
name: review-commit
description: 在 Print Studio 仓库中，用户要求审查并提交工作区或暂存区改动时使用。按受影响 app/package 的规则直接修复，检查公共能力、组合复用和设计令牌，验证、升版并执行中文 Conventional Commit。仅咨询或讨论技能时不执行提交。
---

# Print Studio 审查并提交

明确调用 `$review-commit` 默认执行完整流程。用户指定范围或限制时以其为准：「只审查」仅报告问题，「修复但不提交」修复和验证后停止，未另行要求时不升版、不暂存。技能被自动匹配本身不代表用户授权修改或提交。默认不推送、不发版、不打标签、不改写已有提交。

## 1. 确定范围并读取规则

- 先读[仓库开发入口](../../../AGENTS.md)。禁止读取 `docs-human`；搜索、差异和历史内容也要排除该目录。若暂存区含无法审查的内容，不得将其一并提交。
- 用 `git status --short --branch`、`git diff --name-status`、`git diff --cached --name-status` 和 `git ls-files --others --exclude-standard` 识别受影响的 app、package 和公共依赖。按根入口的项目映射，逐个读取对应的 `AGENTS.md`、`AGENT.md`、其要求的规则文档和文档索引，再审查完整差异和新增文件。扩展修改范围前先补读对应规则。
- 区分已暂存、未暂存、部分暂存和未跟踪内容。默认审查当前所有相关修改；指定「只提交暂存区」时保持其余改动原样。无可提交内容则结束，不制造版本变更或空提交。遇到未解决冲突、范围不明或无法隔离的无关改动，先澄清，不覆盖、丢弃或擅自取消用户的暂存。
- 动手前检查相似场景、公共实现、扩展点、包脚本和近期提交惯例。默认不先跑构建、测试或 Lint，复现问题时只运行相关检查。

## 2. 审查并直接修复

围绕需求追踪调用方、数据流和下游影响。对有依据的缺陷和违规直接做最小合理修复，补充必要的回归测试；不要为统一风格重写无关代码。

- **通用能力**：是否有多个场景需要同一能力？能否复用或扩展已有组件、函数、组合式逻辑、注册表或插件？检查默认行为、现有调用方及通用契约是否被特例破坏。合并重复实现，不为假想需求抽象。
- **职责与组合**：优先组合和依赖注入，检查跨层依赖、状态重复、硬编码分支、面条代码和上帝方法。按职责分离编排、计算、状态与副作用，避免机械拆分。
- **界面与样式**：先查项目组件、布局规范和 Design Tokens。优先使用已有语义令牌和 Tailwind CSS 类，消除孤立样式和重复硬编码；有明确复用价值且现有令牌无法表达时才新增令牌。检查主题、窄屏、键盘操作和国际化等受影响场景。
- **行为与文档**：核对边界值、错误处理、历史记录、序列化及兼容性。按实际变更增量更新相关 API、README 和使用指南，涵盖数据结构、默认值、使用方式及必要迁移说明；没有实际影响则不改。

## 3. 按影响范围验证和升版

以下是本仓库的检查入口，不是全量执行清单。仅选择受影响的行，子项目最新规则和 `package.json` 脚本优先。没有独立入口的 app/package 也要按根规则和实际依赖审查。

| 入口 | 重点核对 | 根目录验证命令 |
| --- | --- | --- |
| [Print Studio](../../../packages/print-studio/AGENTS.md) | core/parser 独立于设计器，元素差异走注册与能力契约；状态与历史唯一来源。控件优先复用表单组件、宽度令牌与弹层，输出变更核对画布、HTML 和 PDF。 | `pnpm test packages/print-studio`；构建用 `pnpm print-studio:build`。修改 E2E 时检查 `pnpm --filter @printstack/print-studio typecheck:tests`，用 `pnpm --filter @printstack/print-studio e2e <测试文件>` 跑相关场景。 |
| [Desktop](../../../apps/desktop/AGENTS.md) | 核对 IPC 契约、主进程和 preload 的一致性、发送者校验、队列事务及客户端 UX 规范。 | `pnpm test apps/desktop/src/tests`、`pnpm --filter @printstack/desktop typecheck`；按需 `pnpm desktop:build`、`pnpm desktop:smoke`。 |
| [Bridge](../../../packages/bridge/AGENTS.md) | 核对共享打印契约、授权边界及 Studio 可选依赖，避免在 SDK 重写连接机制。 | `pnpm test packages/bridge/tests`、`pnpm --filter @printstack/bridge typecheck`；构建用 `pnpm bridge:build`。 |
| [Protocol](../../../packages/protocol/AGENTS.md) | 核对会话边界、资源预算与扩展注册，避免在协议层管理宿主业务状态。 | `pnpm test packages/protocol/tests`、`pnpm --filter @printstack/protocol typecheck`、`pnpm protocol:build`。 |

- 在仓库根目录对适用的改动文件执行 `pnpm exec prettier --write` 和 `--check`、`pnpm exec oxlint`、`pnpm exec eslint`，每条命令都显式传入适用文件列表。列表为空则跳过，不对整个仓库隐式执行。部分暂存时不得连带格式化范围外的修改。
- 行为变更跑相关测试，构建产物受影响时跑构建；按包规则补齐类型检查、端到端测试或文档构建。优先使用工作区过滤与增量任务，按依赖关系覆盖受影响的下游。仅当影响确实全局、范围无法确定或规则要求时全量执行；纯文档、注释等遵循免检规则。
- 确认修复有效后，按实际可发布改动和仓库版本策略选择版本级别。修复用 patch，新增功能用 minor；仅重大且广泛的不兼容变化才考虑 major，不因个别小破坏自动升 major。遵守仓库对 0.x 的约定。只升级受影响的发布单元，检查已有升版，避免重复升版；纯内部或文档改动无发布需求时不升版。
- 按仓库机制同步必要的版本引用和锁文件，避免命令自动创建额外提交或标签。对升版或后续修复影响的检查重新验证。必要检查失败时修复并重跑；仍失败、无法运行或存在未解决的阻断问题时停止提交，如实说明。

## 4. 核对后执行本地提交

- 确认本次请求授权提交。重新检查工作区变化，逐路径或逐块暂存已审查的代码、测试、文档和版本文件，不盲用 `git add .`、`git add -A` 或 `git commit -a`。排除敏感信息、无关产物和并发修改。若已暂存无关内容，须保证它们不会被一起提交。
- 用 `git diff --cached --check`、`git diff --cached --stat` 和实际待提交差异复核范围与验证结果。部分暂存时确认验证覆盖的是待提交内容，而非依赖未提交修改才通过的版本。
- 严格遵循 Conventional Commits。标题格式为 `type(scope): 中文摘要`，类型按主改动选择，作用域沿用仓库约定。多项修改必须写正文：标题后空一行，正文每行以 `- ` 开头，用中文写具体改动，不把说明折行成无前缀的续行。

```text
feat(print-studio): 支持从数据源批量添加表格列

- 复用列绑定推断，跳过已绑定字段并支持整批撤销
- 补充列宽分配回归测试并更新表格使用指南
```

- 执行 `git commit`，不要只给出建议文案，也不要跳过提交钩子。提交后核对 `git log -1` 和 `git status --short --branch`。用中文简报修复要点、版本变化及理由、兼容性影响、实际检查结果、提交哈希与标题、剩余工作区状态。未执行的检查不得称为通过。
