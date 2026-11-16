# Print Studio

Print Studio 是一款轻量级 Web 打印解决方案，提供可视化模板设计、动态数据绑定与打印输出能力。支持独立使用或嵌入业务系统，只需接入模板和业务数据，即可完成预览、打印及 HTML / PDF 导出，无需额外部署服务端。

项目提供独立 Web 应用、可嵌入的设计器、纯输出运行时，以及官方文档站。没有服务端程序、数据库或内置业务数据接口；文档模型、数据绑定和布局计算在浏览器内完成，业务系统负责提供模板和打印数据。

完整功能与 API 文档见 [Print Studio 官方文档](https://print-studio-docs.github.io/)。

---

```
官方 QQ 群：1128218276
```

---

## 开发环境

- Node.js 22.12 或更高版本
- pnpm

```bash
pnpm install
pnpm dev
```

文本元素使用 `props.content: { format: 'plain', value: '内容' }`；内容输入框可粘贴 HTML 代码，启用「富文本」后 `format` 为 `rich`，关闭后按普通字符串显示；切换不改变 `value`。表格设置 `props.richText: true` 后同样解析单元格 HTML 字符串。`props.paginate: true` 启用按行跨页；用法见 [文本元素](docs/lib/reference/element-text.md)。

富文本元素使用浏览器盒模型保留白名单样式，自动高度与分页按实际行盒测量，PDF 使用带透明通道的 PNG 输出。表格富文本仍使用结构化共享行布局。

## 常用命令

| 命令              | 说明                                               |
| ----------------- | -------------------------------------------------- |
| `pnpm dev`        | 启动独立设计器开发服务                             |
| `pnpm typecheck`  | 执行类型检查                                       |
| `pnpm build:web`  | 构建独立 Web 应用                                  |
| `pnpm build:lib`  | 构建可发布库到 `dist/lib/`，并复制 `lib/README.md` |
| `pnpm build`      | 完整构建 Web、库、服务端渲染和文档站               |
| `pnpm test`       | 运行单元测试                                       |
| `pnpm docs:dev`   | 启动文档站开发服务                                 |
| `pnpm docs:build` | 构建文档站                                         |
| `pnpm lint`       | 执行 ESLint                                        |

提交前必须通过 `pnpm build`。

## 项目结构

- `src/`：核心模型、设计器、解析器、运行时和业务插件
- `build/`：Vite 构建插件与库发布清单生成
- `lib/README.md`：npm 发布包使用说明源文件
- `docs/lib/`：官方文档站源码
- `tests/`：端到端及文档测试

## 架构与开发约束

开发前请阅读：

- [AGENTS.md](AGENTS.md)
- [.agents/architecture.md](.agents/architecture.md)
- [.agents/coding-rules.md](.agents/coding-rules.md)
- [.agents/extension-guide.md](.agents/extension-guide.md)
- [.agents/glossary.md](.agents/glossary.md)
