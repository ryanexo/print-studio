# 多框架接入实战

从空项目开始，做一个可以**编辑并保存生产合同、用订单数据预览、通过浏览器或桌面客户端打印**的页面。三种框架共用业务代码，只需选一种。

## 1. 启动示例 API

使用 Node.js 24 和仓库指定的 pnpm 版本。在 Print Studio 仓库根目录执行：

```bash
pnpm install
pnpm exec turbo run build --filter=@printstack/example-server^...
pnpm --filter @printstack/example-server dev
```

保留该终端。后端监听 `http://localhost:3001`，自带「生产合同」和两条明细的首张订单。不需要部署数据库，也不必启动 `example-web`。如果你想直接体验已有的完整工作台，改用[工作台教程](./example-web)。

## 2. 创建前端并配置代理

另开终端，**在仓库外**创建新项目，避免加入原来的 pnpm 工作区。安装两个包是为了让同一页也能测试桌面打印；仅验证网页打印时不用启动桌面客户端。

::: code-group

```bash [Vue 3]
pnpm dlx create-vite@9.4.0 print-vue --template vue-ts --no-interactive
cd print-vue
pnpm add @printstack/print-studio @printstack/bridge
```

```bash [React]
pnpm dlx create-vite@9.4.0 print-react --template react-ts --no-interactive
cd print-react
pnpm add @printstack/print-studio @printstack/bridge
```

```bash [Angular]
pnpm dlx @angular/cli@22.3.0 new print-angular --defaults --package-manager=pnpm --skip-git --skip-install --skip-tests --ssr=false --ai-config=none --file-name-style-guide=2025
cd print-angular
pnpm add @printstack/print-studio @printstack/bridge
```

:::

**Vue 3 / React**：保留 `vite.config.ts` 里原有的框架插件，在 `defineConfig({ … })` 内加入这一项：

```ts
server: { proxy: { '/api': 'http://localhost:3001' } },
```

**Angular**：在项目根目录新建 `proxy.conf.json`：

```json
{
  "/api/**": { "target": "http://localhost:3001" }
}
```

## 3. 复制共用代码

将以下两个文件都放在新项目的 `src/` 下。订单页读取生产合同和完整订单，保存时写回示例 API；预览和打印始终取**最后一次成功保存**的模板。

### `src/order-printing.ts`

<<< ./snippets/order-printing.ts

### `src/desktop-printing.ts`

<<< ./snippets/desktop-printing.ts

## 4. 替换框架页面并启动

::: code-group

<!-- prettier-ignore-start -->
<<< ./snippets/App.vue [Vue 3 · src/App.vue]

<<< ./snippets/App.tsx [React · src/App.tsx]

<<< ./snippets/app.ts [Angular · src/app/app.ts]
<!-- prettier-ignore-end -->

:::

保留脚手架生成的入口文件。Vue 3 和 React 运行 `pnpm dev`，Angular 运行 `pnpm exec ng serve --proxy-config proxy.conf.json`。打开终端显示的本机地址，应看到设计器和提示「已加载『生产合同』」，并显示订单 `MO202600001` 和两条明细。

## 5. 验证保存和打印

1. 在右侧「文档」面板把「名称」改为「生产合同测试版」，按 Tab 离开输入框，再点页面上方的「保存模板」。看到保存成功后刷新，确认设计器的文档名称仍是修改后的值。
2. 点击「网页预览」，检查订单号 `MO202600001` 和明细中的「控制模块」。关闭预览后点击「网页打印」。看到浏览器打印对话框即走通网页链路；如果只是测试，可以取消，不用实际出纸。
3. 要验证桌面打印，按 [Bridge](./bridge) 和 [Desktop](./desktop) 配好操作员电脑。点击「客户端预览打印」，在 Desktop 确认网页来源；如果网页提示填写配对码，使用 Desktop 的「网页配对」生成六位码。按提示选打印机，再在 Desktop 打印窗口确认。
4. 如需验证无预览提交，再点击「客户端静默打印」。这会实际提交任务；先选测试打印机，在 Desktop 的「进行中任务」或「任务历史」检查结果。

示例后端重启会还原初始模板。如果页面加载失败，先检查终端里的后端是否还在运行，以及前端代理是否指向 `http://localhost:3001`。更多验证步骤见[嵌入设计器的「验证输出链路」](./print-studio#验证输出链路)。
