# 文档站维护

本页面向仓库维护者。业务接入从[快速开始](./getting-started)开始。

## 启动与构建

在仓库根目录执行：

```bash
pnpm docs:dev
pnpm docs:build
```

`docs:api` 构建库并对 `docs/lib/examples` 中的 TS / Vue 示例进行类型检查。示例从 `print-studio`、`print-studio/vue`、`print-studio/core`、`print-studio/runtime` 公共入口导入，对照当前构建产物验证。

`docs:build` 先执行上述检查，再构建 VitePress 站点。产物为 `docs/lib/.vitepress/dist/`；部署子路径时设置 `DOCS_BASE` 后重新构建。`pnpm build` 用于验证项目与库构建。

## 内容与验证边界

主要入门教程使用 `<<<` 引用示例源码，避免文案代码和实际文件分离。Markdown 内联片段不会由当前示例类型检查自动覆盖；类型通过与静态站构建通过，也不代表浏览器预览和打印已经验收。

文档信息架构、已发现问题及后续建设方向见[文档评估](./documentation-review)。当前站点发布手写指南与 API 参考，不生成完整源码 API 网站。
