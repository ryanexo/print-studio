# 版本与迁移

## 版本基线

包版本为 **0.1.0**（见 `package.json` 的 `version` 字段）；文档 JSON 的格式版本为 **'1.0'**（常量 `DOCUMENT_VERSION`，从 `@printstack/print-studio/core` 导出）。两者相互独立：包版本随功能发布演进，文档格式版本只在文档结构变化时调整。

## 兼容范围

| 项目 | 说明 |
| --- | --- |
| 模块格式 | 纯 ESM，经公共入口（`@printstack/print-studio` / `@printstack/print-studio/core` / `@printstack/print-studio/designer` / `@printstack/print-studio/runtime` / `@printstack/print-studio/vue`）导入，不提供 CommonJS 接入 |
| Vue | `^3.5.0`；宿主与库需共享同一份兼容的 Vue 实例 |
| 界面依赖 | pinia、vue-i18n、tdesign-vue-next、tdesign-icons-vue-next 随包自动安装，无需宿主额外接入 |
| 浏览器 | 输出与设计器使用标准 DOM、Canvas、字体与下载能力；系统打印行为由浏览器决定，建议按目标浏览器实际验收 |
| 移动端 | 可打开文档；设计器需要足够的容器宽高 |
| Node.js / SSR | 模板渲染依赖浏览器环境，不在服务端直接运行 |
| PDF / 图片 / 字体 | 浏览器资源加载与跨域策略参与输出结果，需用实际资源验证 |

## 文档格式与加载行为

`deserializeDocument`（`@printstack/print-studio/core`）对传入 JSON 宽容处理：

- 未知元素类型被剔除，类型记录在返回值 `skippedTypes` 中；
- 缺少页面的文档抛出 `document.no-pages`，悬空的 `templateId` 置空；
- 仅支持当前文档结构，不提供历史字段或格式迁移。

需要严格校验时，`createPrintStudio({ strictInitialDocument: true })` 会在初始文档含未知类型时抛出 `document.unsupported-elements`，不静默剔除。

## 升级建议

- 升级包版本前导出模板 JSON 备份，保留数据源示例数据。
- 升级后验证：加载既有文档、编辑、保存恢复、HTML / PDF 输出与预览清理。
- 元素属性在加载时会做属性归一化（补全缺省、校验配置），且该过程幂等；不要假设包版本更新会自动改写业务字段。
- 设计器与输出端注册的自定义元素定义需保持一致，加载文档前两侧都完成注册。
- 字体在测量与分页前加载，实际字体可能改变换行与页数；资源加载与超时行为见[字体与资源](../reference/output#字体与资源)。
