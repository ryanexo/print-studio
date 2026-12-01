# 生产打印示例

前后端分别位于 `web` 和 `server`。示例使用 Vue、TDesign 和 Express，展示生产订单数据如何进入 Print Studio 模板、浏览器和桌面客户端。

## 启动

需要 Node.js 24 和仓库指定的 pnpm 版本。在仓库根目录执行：

```bash
pnpm install
pnpm exec turbo run build --filter=@printstack/example-web^... --filter=@printstack/example-server^...
pnpm --filter @printstack/example-server dev
```

另开终端执行：

```bash
pnpm --filter @printstack/example-web dev
```

访问 `http://localhost:5176`。Vite 将 `/api` 代理到 `http://localhost:3001`。修改 Studio、Bridge 或 Protocol 源码后，重新执行上面的依赖构建命令。服务端只监听本机，并使用内存存储，重启后订单恢复初始数据，模板的新增和修改会丢失。

## 体验打印

1. 在「生产订单」或「生产订单报表」的订单行选择「打印」，也可在订单详情中选择「打印此订单」。
2. 在打印对话框选择模板，使用网页预览或网页打印。每次传入完整订单，模板接收 `{ order, items }`：`order` 是订单主数据及明细，`items` 是全部明细数组。内置条码模板为每条明细输出一页。空白模板需先在设计器中添加内容。
3. 桌面打印需要本机运行 Print Studio 桌面客户端。打开对话框后自动连接；客户端未启动时会持续尝试重连。首次授权时在客户端确认网页来源；启用配对码模式时，先在客户端生成六位码并在网页提交，再在客户端确认授权。已有有效凭据时自动恢复授权。完成授权后可选择打印机，再使用客户端预览打印或静默打印。
4. 「打印模板」用于维护模板。服务端初始提供多页生产合同、工单条码、入库条码三种模板；合同使用表格展示订单明细，两种条码模板为每条明细输出一张完整标签。新建模板从空白文档开始，点击「设计」打开嵌入式设计器，在设计器中保存可写回服务端。

桌面默认地址为 `ws://127.0.0.1:17890/v1`。任务提交后的状态显示在页面中；`submitted` 表示系统队列已接收，不代表实际出纸。桌面连接、授权与设备配置见[桌面客户端说明](../desktop/README.md)。

## 结构与验证

服务端使用 Studio 的文档反序列化器读取模板。服务端在 `src/app.ts` 中组装内存仓储、Service 和 Controller；替换仓储接口可接入其他存储。前端在 `src/main.ts` 中按顺序安装状态和路由后挂载应用，业务功能位于 `src/features`。前端配置基于 `create-vue` 生成的 TypeScript、JSX、Router、Pinia、ESLint 和 Prettier 选项，并启用 Vue DevTools；后台侧栏布局改编自 TDesign Vue Next Starter，许可见 [TDESIGN-LICENSE](TDESIGN-LICENSE)。仓库根目录的 ESLint 和 Prettier 配置用于该示例。

```bash
pnpm --filter @printstack/example-server test
pnpm --filter @printstack/example-web e2e
pnpm --filter @printstack/example-server build
pnpm --filter @printstack/example-web build
pnpm exec eslint apps/example
```
