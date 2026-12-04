git# Print Studio 示例后端

这是生产打印示例的 Express 后端，负责提供生产订单和打印模板 API。项目使用内存仓储，便于本地运行和演示，不依赖数据库。

## 启动

在仓库根目录执行：

```bash
pnpm install
pnpm --filter @printstack/example-server dev
```

服务默认监听 `http://localhost:3001`。可以通过 `PORT` 环境变量修改端口，例如：

```bash
$env:PORT=4000
pnpm --filter @printstack/example-server dev
```

后端启动时会加载固定的订单种子数据和内置打印模板。服务重启后，运行期间创建、修改或删除的模板会恢复为初始状态。

## API 约定

所有接口都挂载在 `/api` 路径下，成功响应使用 JSON。错误响应统一为：

```json
{
  "message": "错误信息"
}
```

### 订单接口

#### 查询订单列表

```http
GET /api/orders
```

支持以下查询参数：

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `page` | 正整数 | 页码，默认值为 `1`，最大值为 `100000` |
| `pageSize` | 正整数 | 每页数量，默认值为 `20`，最大值为 `100` |
| `keyword` | 字符串 | 按订单号、客户名称、产品编码、产品名称或条码进行模糊查询 |
| `customer` | 字符串 | 按客户名称进行模糊查询 |
| `status` | 枚举 | `待排产`、`生产中`、`已暂停` 或 `已完成` |
| `startDate` | `YYYY-MM-DD` | 计划开工日期的起始值 |
| `endDate` | `YYYY-MM-DD` | 计划开工日期的结束值 |

返回分页后的订单摘要。`total` 是筛选后的订单总数，`items` 只包含当前页数据。

```json
{
  "items": [
    {
      "id": "1",
      "orderNo": "MO202600001",
      "customer": "华东精密制造",
      "status": "待排产",
      "itemCount": 2,
      "plannedQuantity": 527,
      "completedQuantity": 0,
      "qualifiedQuantity": 0
    }
  ],
  "page": 1,
  "pageSize": 20,
  "total": 150
}
```

#### 查询订单详情

```http
GET /api/orders/:id
```

返回完整订单，包括 `details` 明细数组。订单不存在时返回 `404`。

#### 查询订单报表

```http
GET /api/reports/orders
```

该接口支持与订单列表相同的筛选和分页参数。返回结果在分页数据之外增加 `totals`，汇总范围是全部筛选结果，而不是当前页：

```json
{
  "items": [],
  "page": 1,
  "pageSize": 20,
  "total": 0,
  "totals": {
    "orders": 0,
    "plannedQuantity": 0,
    "completedQuantity": 0,
    "qualifiedQuantity": 0
  }
}
```

### 模板接口

#### 查询模板列表

```http
GET /api/templates
```

返回全部模板，按照 `updatedAt` 从新到旧排序。

#### 查询模板详情

```http
GET /api/templates/:id
```

返回指定模板的完整数据。模板不存在时返回 `404`。

#### 创建模板

```http
POST /api/templates
Content-Type: application/json
```

请求体：

```json
{
  "name": "工单标签",
  "description": "按生产明细输出条码",
  "document": {
    "version": "1.0",
    "pages": []
  }
}
```

成功时返回 `201` 和完整模板记录。服务端会生成 `id`、`createdAt` 和 `updatedAt`。

#### 更新模板

```http
PUT /api/templates/:id
Content-Type: application/json
```

请求体与创建模板相同。更新时会保留原模板的 `id` 和 `createdAt`，并刷新 `updatedAt`。

#### 删除模板

```http
DELETE /api/templates/:id
```

删除成功返回 `204`。模板不存在时返回 `404`。

## 请求签名与安全边界

当前示例后端**没有实现身份认证、访问令牌或请求签名**。接口只适用于本地开发和功能演示，不应直接暴露到公网。

当前实现提供的是请求格式校验和错误边界：

- 分页参数必须是指定范围内的十进制正整数。
- 日期必须严格使用 `YYYY-MM-DD` 格式。
- `startDate` 不能晚于 `endDate`。
- `status` 只能使用订单状态枚举中的值。
- 模板请求体必须是 JSON 对象。
- 模板名称不能为空，长度不能超过 100 个字符。
- 模板说明长度不能超过 500 个字符。
- 模板文档必须能够通过 Print Studio 内置元素注册表反序列化。
- 未知路由返回 `404`。
- 无效 JSON 返回 `400`。
- 请求体超过 5 MB 返回 `413`。

如果将该示例用于真实业务，应在路由入口增加认证和签名校验，并将内存仓储替换为持久化仓储。签名算法、密钥来源、时间戳窗口和重放保护需要由业务系统明确约定后再实现。

## 代码结构

```text
src/
├── app.ts                  Express 应用组装入口
├── index.ts                服务启动入口
├── orders/
│   ├── controller.ts       订单路由和查询参数解析
│   ├── service.ts          订单查询、汇总和分页
│   ├── seed.ts             固定订单种子数据
│   └── types.ts            订单领域类型
├── templates/
│   ├── controller.ts       模板路由
│   ├── service.ts          模板校验和内存仓储
│   └── builtin.json        内置模板
└── shared/http.ts          分页、查询参数和 HTTP 错误工具
```

## 验证命令

```bash
pnpm --filter @printstack/example-server typecheck
pnpm --filter @printstack/example-server test
pnpm --filter @printstack/example-server build
```
