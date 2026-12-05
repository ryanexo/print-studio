# 文档站维护

本页面向仓库维护者（构建时经 `srcExclude` 从公开站点排除）。业务接入从[快速开始](../getting-started/quick-start)开始。

## 启动与构建

在仓库根目录执行：

```bash
pnpm docs:dev
pnpm docs:build
```

`pnpm typecheck` 在构建库后对 `docs/designer`、`docs/getting-started/snippets`、`docs/examples`、`docs/playground` 中的 TS / Vue 示例及 `.vitepress/components` 下的组件与测试进行类型检查。示例从 `@printstack/print-studio`、`@printstack/print-studio/vue`、`@printstack/print-studio/core`、`@printstack/print-studio/printer` 公共入口导入，对照当前构建产物验证。

`docs:build` 先执行上述检查，再构建示例容器和 VitePress 站点。产物为 `docs/dist/`；部署子路径时设置 `DOCS_BASE` 后重新构建。`pnpm build` 包含项目、库与文档站构建。

## 设计器主题

设计器样式入口 `src/styles/design-system.css` 依次引入 TDesign、`main.css`、`tdesign-theme.css` 和 `designer-density.css`，供 iframe 和 standalone 模式使用。发布包的 `design-system.css` 为预编译样式；`theme.css` 内联样式依赖并保留 Tailwind CSS 4 的 `@theme` 定义。客户端通过 `@printstack/print-studio/theme.css` 复用配色和 TDesign 颜色映射，密度由客户端样式定义。

深色主题使用 `data-theme="dark"`。`theme-mode` 仍用于 TDesign 的深浅色模式；浅色模式标记为 `data-theme="daylight-blue"`，使用白色表面、分层灰色交互背景和蓝色主操作色。浅色导航选中态使用灰底和深色文字，元素设置二级导航使用蓝底白字；默认填充分段控件使用灰色轨道和白色选中块。背景、文字、边框、语义色及画布辅助标记等颜色在 `src/styles/theme-colors.css` 定义，预览背景色在 `src/styles/preview-colors.css` 定义；`src/styles/tdesign-theme.css` 将设计器色板映射为 TDesign 色阶和交互状态。完整打印预览将所需色板同步到预览 iframe；普通 iframe 预览复用预览背景色板。两者均随所在文档的主题切换更新；纸张与打印内容使用文档自身的颜色。`t-alert` 使用低饱和底色、语义色边线和常规正文色。深色的输入框占位文字使用 `#8290A6`；实底主操作和危险操作使用独立底色配白字，按钮在默认、悬停、键盘聚焦和按下时均保持白字；实底警告继续使用亮琥珀底配深色文字。深浅主题共用 2、3、4、6px 的 TDesign 圆角和键盘焦点规则，输入控件的焦点边框和光环随校验状态变化。

深色主题下，标签页、菜单和页签栏使用蓝底白字表示主要选中态，图层和页面列表使用独立的选中色；普通表面与悬停状态使用独立的背景色。文本变量标签在画布展示和编辑时均使用浅蓝底、深色文字；无效变量使用深红文字。

打印预览从计算样式读取色板变量，因此 `theme-colors.css` 使用 `@theme static` 保留未生成 Tailwind 工具类的变量。

## 示例容器与浏览器检查

`docs:playground` 使用构建后的 `packages/print-studio/dist` 公共入口，将独立 Vue 应用生成到 `docs/dist/playground/`。`docs:build` 在生成文档站后构建该应用；`docs:dev` 则先生成到 `docs/public/playground/`。修改示例源码后，在开发模式下可执行 `pnpm --filter @printstack/docs playground:dev` 刷新。

`docs:designer` 同样基于 `packages/print-studio/dist` 公共入口，将全屏设计器生成到 `docs/dist/designer/`；`docs:dev` 使用 `docs/public/designer/`，可执行 `pnpm --filter @printstack/docs designer:dev` 刷新开发产物。导航栏「设计器」入口指向 `/designer/index.html`；它挂载 `attachDesigner`，优先恢复 localStorage 中的文档，无保存文档时打开内置欢迎模板。

文档通过 `<CodeDemo id="..." />` 嵌入统一预览。代码默认展开；首页体验按需加载且初始折叠，左侧显示文件和只读源码，右侧预览。代码栏右上角的复制图标复制当前文件；底部状态栏可折叠代码、重置预览或打开 Playground 编辑。嵌入预览不读取 Playground 草稿。

在 `playground/examples/scenes.json` 登记真实场景，在 `playground/examples/tutorials.json` 登记只从文档进入的教学示例。教学示例通过 `template` 指定模板目录，并在 `helpers` 中列出用到的 `data`、`designer` 或 `render`。真实场景从 `main.ts` 引入独立的模板 JSON 和业务数据；工厂质检标签在代码中构造模板。编辑器与文档均从同一注册表读取源码。独立 Playground 默认运行快递面单，提供代码、预览、两栏视图；只有真实场景提供示例切换。项目文件仅支持 `.ts` 和 `.json`，不展示运行外壳。

预览的 `window.__pgOutput` 可注册 `print()` 与 `pdf()`；后者返回 PDF Blob，或在批量场景返回带文件名的 Blob 列表。

Monaco 从 `packages/print-studio/dist/es` 加载构建后的 `.d.mts` 声明，主入口、`/core` 和 `/printer` 的类型路径取自包的 `exports`。

执行 `pnpm docs:test` 验证已构建文档站，首次安装浏览器执行 `pnpm exec playwright install chromium`。测试覆盖及人工边界见[浏览器验收](./browser-acceptance)。

首页 Hero 和快速开始截图来自实际浏览器，执行 `node tests/docs/capture-screenshots.mjs` 可从端口 4174 的文档预览刷新这两张图，再重新构建文档。设计器使用手册与核心特色功能（现位于 `/features/`）中的数据源、循环区块、跟随块、表格附页、套打和新手教程截图应使用对应真实样张重新采集，检查启动遮罩已经消失、字体与图片完成加载，不能用占位图代替运行结果；`tests/docs/capture-guide-screenshots.mjs` 采集新增的界面与套打截图。

## 内容与验证边界

Markdown 内联片段不会由当前示例类型检查自动覆盖；`playground/` 源码受 `pnpm typecheck` 约束。类型和构建通过后，仍需执行浏览器验收。

当前站点发布手写指南与 API 参考，不生成完整源码 API 网站。
