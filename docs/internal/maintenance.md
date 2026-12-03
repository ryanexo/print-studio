# 文档站维护

本页面向仓库维护者（构建时经 `srcExclude` 从公开站点排除）。业务接入从[快速开始](../getting-started/quick-start)开始。

## 启动与构建

在仓库根目录执行：

```bash
pnpm docs:dev
pnpm docs:build
```

`pnpm typecheck` 在构建库后对 `docs/designer`、`docs/examples`、`docs/playground` 中的 TS / Vue 示例及 `.vitepress/components` 下的组件与测试进行类型检查。示例从 `@printstack/print-studio`、`@printstack/print-studio/vue`、`@printstack/print-studio/core`、`@printstack/print-studio/printer` 公共入口导入，对照当前构建产物验证。

`docs:build` 先执行上述检查，再构建示例容器和 VitePress 站点。产物为 `docs/dist/`；部署子路径时设置 `DOCS_BASE` 后重新构建。`pnpm build` 包含项目、库与文档站构建。

## 设计器主题

设计器样式入口 `src/styles/design-system.css` 依次引入 TDesign、`main.css`、`tdesign-theme.css` 和 `designer-density.css`，供 iframe 和 standalone 模式使用。发布包的 `design-system.css` 为预编译样式；`theme.css` 内联样式依赖并保留 Tailwind CSS 4 的 `@theme` 定义。客户端通过 `@printstack/print-studio/theme.css` 复用配色和 TDesign 颜色映射，密度由客户端样式定义。

深色主题使用 `data-theme="dark"`。`theme-mode` 仍用于 TDesign 的深浅色模式；浅色模式标记为 `data-theme="daylight-blue"`，使用白色表面、分层灰色交互背景和蓝色主操作色。浅色导航选中态使用灰底和深色文字，元素设置二级导航使用蓝底白字；默认填充分段控件使用灰色轨道和白色选中块。背景、文字、边框、语义色及画布辅助标记等颜色在 `src/styles/theme-colors.css` 定义，预览背景色在 `src/styles/preview-colors.css` 定义；`src/styles/tdesign-theme.css` 将设计器色板映射为 TDesign 色阶和交互状态。完整打印预览将所需色板同步到预览 iframe；普通 iframe 预览复用预览背景色板。两者均随所在文档的主题切换更新；纸张与打印内容使用文档自身的颜色。`t-alert` 使用低饱和底色、语义色边线和常规正文色。深色的输入框占位文字使用 `#8290A6`；实底主操作和危险操作使用独立底色配白字，按钮在默认、悬停、键盘聚焦和按下时均保持白字；实底警告继续使用亮琥珀底配深色文字。深浅主题共用 2、3、4、6px 的 TDesign 圆角和键盘焦点规则，输入控件的焦点边框和光环随校验状态变化。

深色主题下，标签页、菜单和页签栏使用蓝底白字表示主要选中态，图层和页面列表使用独立的选中色；普通表面与悬停状态使用独立的背景色。文本变量标签在画布展示和编辑时均使用浅蓝底、深色文字；无效变量使用深红文字。

打印预览从计算样式读取色板变量，因此 `theme-colors.css` 使用 `@theme static` 保留未生成 Tailwind 工具类的变量。

## 示例容器与浏览器检查

`docs:playground` 使用构建后的 `packages/print-studio/dist` 公共入口，将独立 Vue 应用生成到 `docs/dist/playground/`。`docs:build` 在生成文档站后构建该应用；`docs:dev` 则先生成到 `docs/public/playground/`。修改示例源码后，在开发模式下可执行 `pnpm --filter @printstack/docs playground:dev` 刷新。

`docs:designer` 同样基于 `packages/print-studio/dist` 公共入口，将全屏设计器生成到 `docs/dist/designer/`；`docs:dev` 使用 `docs/public/designer/`，可执行 `pnpm --filter @printstack/docs designer:dev` 刷新开发产物。导航栏「设计器」入口指向 `/designer/index.html`；它挂载 `attachDesigner`，优先恢复 localStorage 中的文档，无保存文档时打开内置欢迎模板。

文档通过 `<CodeDemo id="..." title="..." :height="..." />` 同时展示源码和预览，宽屏左右排列，窄屏上下堆叠。源码在 `playground/editor/editor-examples.ts` 登记，多文件时可在工具栏切换。预览通过 `withBase` 适配的 `mode=preview` iframe 加载，重置时重建 iframe。需要专用交互时，在 `playground/example-registry.ts` 将示例 ID 关联到对应组件；未注册专用组件或设置 `source-preview` 时直接运行示例源码，不读取 Playground 内的编辑记录。两种实现共用的业务逻辑放在 `playground/snippets/`。

直接打开 Playground（含 `mode=editor`）进入代码和预览同时可见的编辑器，未指定示例时加载「快速开始：第一张模板」。`mode=preview` 用于文档内嵌，运行源码时默认收起控制台。

业务案例页通过 `playground/editor/business-case-examples.ts` 注册，以 `?raw` 载入 `examples/snippets/` 中的模板代码和 `main.js` 入口；`initialFile` 指定初次显示的文件。入口代码渲染 HTML，并可通过 `window.__pgOutput` 提供 `print()` 和 `pdf()` 操作（`pdf()` 返回 PDF Blob），预览区只显示已提供的操作。

执行 `pnpm docs:test` 验证已构建文档站，首次安装浏览器执行 `pnpm exec playwright install chromium`。测试覆盖及人工边界见[浏览器验收](./browser-acceptance)。

教学截图来自实际浏览器，执行 `node tests/docs/capture-screenshots.mjs` 从端口 4174 的文档预览刷新截图，再重新构建文档。可传入完整的示例地址作为第一个参数。截图需检查启动遮罩已经消失、字体与图片完成加载，不能用占位图代替运行结果。

## 内容与验证边界

Markdown 内联片段不会由当前示例类型检查自动覆盖；`examples/snippets/*.ts` 与 `playground/` 源码受 `pnpm typecheck` 约束。类型通过与静态站构建通过，也不代表浏览器预览和打印已经验收。

当前站点发布手写指南与 API 参考，不生成完整源码 API 网站。多个指南页共用同一 runner 时，运行案例先在 `playground/runner.ts` 声明类型，再通过 `playground/cases/case-runner.vue` 组织运行按钮与输出面板。
