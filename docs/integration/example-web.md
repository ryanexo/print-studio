# 生产打印工作台

`apps/example/web` 是仓库自带的 Vue 3 工作台。它连接 `apps/example/server` 提供的订单和模板 API，无需自己搭业务页面或数据库。

## 启动前后端

安装 Node.js 24 和仓库根目录 `package.json` 指定的 pnpm 版本。在仓库根目录执行：

```bash
pnpm install
pnpm exec turbo run build --filter=@printstack/example-web^... --filter=@printstack/example-server^...
pnpm --filter @printstack/example-server dev
```

另开终端，在同一个仓库根目录启动网页：

```bash
pnpm --filter @printstack/example-web dev
```

在浏览器打开 `http://localhost:5176`。网页将 `/api` 请求代理到 `http://localhost:3001`。后端使用内存仓储，重启会恢复 150 条示例订单和内置模板。

## 修改一份模板并打印订单

1. 打开「打印模板」，在「生产合同」所在行点击「设计」。在第一页添加一段可辨认的文字，点击「文件 → 保存」，等到页面提示「设计已保存」。关闭后再次打开，确认文字仍然存在。
2. 打开「生产订单」，在一张订单所在行点击「打印」，在弹窗选择「生产合同」。核对弹窗显示的订单号和明细数量。
3. 点击「网页预览」，核对订单号、明细表和刚添加的文字。关闭预览后点击「网页打印」，浏览器打印对话框出现即走通网页打印；测试时可以取消。

想从空白模板开始，可在「打印模板」选「新建模板」。至少放入一个可见元素并保存之后，空白模板才可用于订单打印。

## 从相同的订单弹窗发起桌面打印

1. [启动 Desktop 并检查打印机](./desktop)，再重新打开订单的「打印」弹窗。网页会尝试恢复已有授权。若显示「等待授权」，点击「授权客户端」，并按 Desktop 提示核对网页来源。**如果启用了配对码**，在 Desktop 的「网页配对」生成六位码，在网页输入后再点击「授权客户端」。
2. 等待网页显示「已连接并授权」，点击「获取打印机」，选择测试设备。
3. 点击「客户端预览打印」，在 Desktop 窗口核对内容并确认。需要测试跳过预览的流程时，另选「客户端静默打印」。
4. 在 Desktop 的「进行中任务」或「任务历史」核对任务。任务「已提交」只表示操作系统的打印队列已接收，不等于设备已出纸。

## 交付客户端离线升级包

打开侧栏「客户端离线升级」，等待连接；如未授权，点击「授权客户端」。完成授权后选择配套的 `.exe.update.json` 签名清单和 Windows x64 NSIS 完整安装包，点击「发送升级包」。在 Desktop 确认接收；校验完成后，在 Desktop 自动弹出的确认框中选择「退出并安装」。选「稍后」可点击 Desktop 标题栏的「更新待安装」重新打开。示例后端不接收这些文件。此流程需要预置了匹配公钥的安装版客户端。

## 在自己的项目中复用这条链路

[Vue 3、React 和 Angular 教程](./frameworks)使用同一个示例后端，可以逐步替换成你的业务 API。对照工作台源码时，可从 `apps/example/web/src/pages/` 下这些文件开始：

| 要移植的动作 | 对应文件 |
| --- | --- |
| 从服务端打开模板并写回保存结果 | `printing/composables/use-template-designer.ts`、`printing/template-page.vue` |
| 用所选订单的全部明细预览或网页打印 | `orders/components/order-print-dialog.vue`、`orders/composables/use-browser-printing.ts` |
| 授权网页来源、选择打印机并提交任务 | `printing/composables/use-desktop-connection.ts`、`orders/composables/use-desktop-printing.ts` |
| 通过 Bridge 发送离线升级包 | `printing/desktop-update-page.vue` |
