# Print Client 开发入口

遵循仓库 AGENTS.md。`contracts` 仅包含跨端契约与校验，根入口只装配网页 SDK。宿主业务由应用注入 `/server`，Studio 类型与插件仅出现在 `/studio`。修改公开 API 时同步更新 README，并运行包内测试和构建。
