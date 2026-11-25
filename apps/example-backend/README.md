# 生产报工打印示例

这是一个前后端分离的业务示例（前端位于 `apps/example-frontend`，类型契约位于 `packages/example-contracts`）。前端使用构建后的 SDK。

前端使用 Vue 3 + Vite + TypeScript，后端使用 Node.js + Express + TypeScript。模板、组件库、订单和模板保存接口均由 `apps/example-backend` 提供本地模拟数据。

## 启动

在项目根目录执行：

```bash
pnpm example:dev
```

打开 `http://127.0.0.1:5189/example/`。开发服务器会同时启动：

- 前端：`http://127.0.0.1:5189/example/`
- API：`http://127.0.0.1:14310/api/`（默认端口）

示例仅监听本机回环地址。开发代理和后端都读取根目录 `.env` 的 `EXAMPLE_API_PORT`；未设置时使用 14310，已有的进程环境变量优先。可复制 `.env.example` 自定义端口，修改后需重启开发服务。端口被占用时，选择其他端口并重启。

生产构建与静态服务：

```bash
pnpm example:build
pnpm example:serve
```

端到端回归测试：

```bash
pnpm exec playwright install chromium
pnpm example:build
pnpm example:test
```

## 目录与扩展

- `apps/example-frontend/src/api` 封装业务 API，`core` 提供 HTTP 客户端；`services` 适配设计器，`composables` 编排工作区、模板编辑和打印流程，`pages` 与 `components` 负责界面。
- `apps/example-backend/src/domain` 定义仓储契约，`application` 实现业务操作，`infrastructure` 提供内存仓储和示例数据，`http` 适配 Express。`main.ts` 负责创建依赖并注入应用及 HTTP 入口；替换存储时实现仓储契约并在入口装配。
- `packages/example-contracts` 存放前后端共享的数据契约。示例使用仓库根目录的依赖，不需要分别安装前后端依赖。

## 演示路径

1. 在“打印模板管理”中打开“工厂生产报工单”“生产流转标签”或“生产质量记录卡”，进入设计器修改模板，点击设计器保存后模板会写回 API。
2. 在“生产订单管理”中查询订单并勾选记录。
3. 点击“打印选中”或“打印全部”，选择模板并生成打印预览。
4. 预览、浏览器打印和客户端打印都把订单数组作为 `records` 输入。模板的循环区块按每条记录生成一页，二维码绑定当前记录的 `qrText`。
5. 启动[桌面客户端](../client/README.md)。示例网页自动连接默认地址 `ws://127.0.0.1:17890/v1`，侧栏显示连接状态。首次连接时，在打印窗口输入客户端「连接与配对」生成的六位码，并在客户端批准。若已启用来源白名单，需加入示例网页的来源，例如开发环境的 `http://127.0.0.1:5189`。
6. 连接成功后点击「使用客户端打印」。客户端使用系统默认打印机，没有默认打印机时会在桌面端提示选择。网页收到任务 ID 后提示客户端已接收。

## API

- `GET /api/orders?keyword=&status=`：订单查询
- `GET /api/template-components`：设计器组件库
- `GET /api/designer-config`、`GET /api/template-default`：设计器配置和新建模板初始文档
- `GET /api/templates`：模板列表
- `GET /api/templates/:id`：读取完整模板
- `GET /api/templates/:id/document`：读取模板文档（远程模板库清单使用）
- `GET /api/templates/manifest`：设计器远程模板库清单
- `POST /api/templates`、`PUT /api/templates/:id`、`DELETE /api/templates/:id`：创建、更新和删除模板。创建需提供非空 `name` 和 `document`；更新可只提交变更字段。文档须至少包含一页。

模板和订单保存在服务进程内，重启后恢复初始示例数据。生产构建后，`pnpm example:serve` 在配置的 API 端口提供 `/example/`。打印全部使用所有订单，打印选中使用当前查询结果中勾选的订单。二维码内容是包含生产单号和报工记录标识的示例 URI，用于识别记录；示例未实现扫码解析服务。
