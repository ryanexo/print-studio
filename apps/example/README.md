# Print Studio 生产打印示例

这是一个基于 Vue 3、TDesign Vue Next、Express 和 Print Studio 构建的生产打印工作台示例。项目演示生产订单从查询、报表、模板设计到浏览器打印和桌面客户端打印的完整流程。

## 功能概览

- 查询生产订单，支持关键词、客户、订单状态和计划开工日期筛选。
- 查看订单明细，包括产品、批次、产线、数量、交期和条码信息。
- 查看生产订单报表，汇总计划数量、完成数量和合格数量。
- 管理打印模板，支持新建、编辑、删除和打开设计器。
- 在内嵌 Print Studio 设计器中编辑模板，并将模板保存到示例服务端。
- 使用浏览器进行打印预览和打印。
- 通过 Print Studio Bridge 连接桌面客户端，进行客户端预览打印或静默打印。
- 通过已配对的网页向桌面客户端发送签名离线升级包。

## 目录结构

```text
apps/example/
├── web/       前端项目，使用 Vue 3 和 TDesign Vue Next
└── server/    后端项目，使用 Express 和内存仓储
```

前端通过路由模块接入侧边菜单和页面容器。`web/src/pages` 按页面模块组织：路由入口留在模块根目录，页面内的子组件、组合式函数和纯辅助函数按需放入 `components/`、`composables/` 和 `utils/`。订单、报表及订单打印归入 `orders/`，模板管理归入 `printing/`。业务 API 统一从 `@/api` 导入，由本地 Express 提供。源码文件名及 Vue 模板中的组件标签、属性、事件和插槽名使用 kebab-case。

## 环境要求

- Node.js 24
- 仓库根目录 `package.json` 中指定的 pnpm 版本

## 启动项目

在仓库根目录执行：

```bash
pnpm install
pnpm example-server:dev
```

待后端启动后，另开一个终端启动前端：

```bash
pnpm example-web:dev
```

两个命令都会先构建各自依赖的 workspace 包。

启动后访问 <http://localhost:5176>。Vite 会将前端的 `/api` 请求代理到 <http://localhost:3001>。

后端使用内存仓储和固定种子数据。后端重启后会恢复初始的 150 条生产订单和内置模板；运行期间新增或修改的模板不会写入磁盘。

前端 HTTP 客户端只在请求成功且业务状态校验通过后显示已配置的成功提示。未在页面内处理的应用错误由全局捕获提示，取消的 HTTP 请求不触发全局提示；意外异常仍交由 Vue 的原有处理器或控制台、浏览器报告。

前端语言设置和侧栏折叠状态共用 `printstack-example:` 存储命名空间和 SuperJSON 序列化器。初始化时无法使用浏览器本地存储，则回退到内存，刷新后不会保留；旧 JSON 格式的缓存不迁移。

## 打印流程

1. 打开「生产订单」或「生产订单报表」，在订单行中点击「打印」。
2. 在打印弹窗中选择模板。模板输入数据为 `{ order, items }`，其中 `order` 是完整订单，`items` 是订单的全部明细。
3. 点击「网页预览」打开与示例站点一致的浅色预览界面，或点击「网页打印」调用浏览器打印。预览主题不改变纸张内容。
4. 使用桌面打印时，先启动 Print Studio 桌面客户端。打开打印弹窗后，点击「连接客户端」发起连接。首次连接需要在客户端确认网页来源，启用配对码时还需要输入客户端生成的六位配对码。首次连接失败时可再次点击；已建立连接后意外断开才会自动重连。
5. 授权完成后，可以获取打印机列表，并选择「客户端预览打印」或「客户端静默打印」。
6. 打开「打印模板」可以维护模板。点击「设计」进入内嵌设计器，保存设计后会将文档写回后端。

桌面客户端默认连接地址为 `ws://127.0.0.1:17890/v1`。页面显示任务已提交时，只表示客户端队列已经接收任务，不代表打印机已经完成出纸。

## 客户端离线升级

1. 在侧栏打开「客户端离线升级」，等待连接并按提示完成网页授权。
2. 选择同一版本的 `.exe.update.json` 签名清单和 Windows x64 NSIS 完整安装包，点击「发送升级包」。网页直接通过 Bridge 发送，不经过示例后端。
3. 在客户端确认接收。校验完成后，在客户端弹出的确认框中选择「退出并安装」。若选择「稍后」，可点击标题栏的「更新待安装」重新打开。网页不会启动安装。

需要使用已预置匹配公钥的安装版客户端。如何准备安装包和清单，见[桌面客户端离线升级说明](../desktop/README.md#软件升级离线)。

## 常用命令

```bash
# 启动前端
pnpm example-web:dev

# 检查前端类型
pnpm --filter @printstack/example-web typecheck

# 构建前端
pnpm --filter @printstack/example-web build

# 运行前端端到端测试
pnpm --filter @printstack/example-web e2e

# 启动后端
pnpm example-server:dev

# 检查后端类型
pnpm --filter @printstack/example-server typecheck

# 运行后端测试
pnpm --filter @printstack/example-server test

# 构建后端
pnpm --filter @printstack/example-server build

# 检查 example 目录代码规范
pnpm exec eslint apps/example
```

## 相关文档

- [后端 API 说明](server/README.md)
- [桌面客户端说明](../desktop/README.md)
- [Print Studio 文档](../../docs/index.md)
