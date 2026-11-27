# 桌面打印连接

`@printstack/print-studio/client` 提供网页与桌面客户端的连接、配对、打印任务及可选界面，可独立于设计器使用。

## 连接界面

```ts
import { createPrintConnection } from '@printstack/print-studio/client'

const connection = createPrintConnection()
const dialog = connection.open()
// 嵌入指定位置：const view = connection.open({ container })

// 不再显示时调用 dialog.close()；页面退出时调用 connection.dispose()。
```

界面打开时自动连接。客户端的「网页连接 > 连接与配对」生成一次性配对码，在界面中输入并在客户端确认来源后建立信任。默认凭据保存在当前网页来源的 `localStorage`，后续连接自动认证；清除存储或撤销信任后需重新配对。

`connection.plugin` 可传入 `studio.use()`，提供设计器「打印连接」面板。插件卸载时关闭由插件打开的界面，连接实例由创建者调用 `dispose()` 销毁。

## 自定义状态展示

```ts
const unsubscribe = connection.subscribe((status) => {
  console.log(status.state, status.lastHeartbeat, status.lastError)
})
await connection.connect()

if (connection.getStatus().state === 'pairing-required') {
  await connection.pair(code, '账号显示名称')
}

const printers = await connection.listPrinters()
unsubscribe()
```

`subscribe()` 立即回调当前快照，后续状态变化时再次回调。状态为 `disconnected`、`connecting`、`pairing-required` 或 `connected`；`lastHeartbeat` 是当前连接最近一次成功心跳的毫秒时间戳，断开时清空；`lastError` 是最近连接错误或 `null`；`lastClose` 是最近一次连接终止的原因，包含类别和对端或传输给出的说明，没有时为 `null`。`limits` 是最近一次握手或远端状态查询取得的服务限制，断开时为 `null`。`reconnect()` 立即重连；握手发现协议版本不匹配时不自动重连。`getRemoteStatus()` 查询已认证客户端的名称、版本、限制和服务端最近心跳。仅需无界面通信时，可从同一入口使用 `createDesktopClient()`。

创建连接时可设置 `url`、`storage`、`autoReconnect`、`onError` 和 `timing`。`timing` 可调整本地超时、心跳、重连间隔和退避上限。`onError` 接收状态订阅或凭据存储失败，默认输出到控制台。默认地址为 `ws://127.0.0.1:17890/v1`；断线后自动重连，间隔从三秒起随连续失败次数翻倍，最长三十秒，连接成功后恢复，`autoReconnect: false` 禁用重试。`pair()` 返回 `{ trustId, persisted }`。当 `persisted` 为 `false` 时，当前实例仍持有凭据，重新创建实例后可能需要配对。账号标识仅供客户端确认时显示，平台自行验证用户身份。

桌面客户端和 Print Studio 均使用 v2 协议，协议版本不一致时握手失败，需同时部署支持 v2 的版本。原网页来源和连接地址仍可使用已保存的配对凭据。

## 打印任务

```ts
const printers = await connection.listPrinters()
const options = { template, input: printData, copies: 2 }
const job = await connection.submit(options)
const pdf = printers.find(/microsoft.*pdf/i)
await pdf?.submit(options)
const latest = await connection.getJob(job.id)
```

`listPrinters()` 返回可迭代的 `Printers` 数组；`find()` 支持正则匹配系统名称或显示名称，也支持数组谓词；`default()`、`index(index)` 和 `at(index)` 分别获取系统默认打印机或指定位置的打印机，找不到时返回 `undefined`；索引方法支持负数倒数。每台 `Printer` 的 `submit()` 和 `connection.submit()` 接受相同参数。`copies` 默认 1。`connection.submit()` 使用系统默认打印机；没有默认打印机或无法读取默认项时唤起桌面客户端选择，取消或 120 秒内未选择时分别返回 `PRINTER_SELECTION_CANCELLED` 或 `PRINTER_SELECTION_EXPIRED`。选择仅用于本次提交。

`submit()` 可传入 `template` 或 `{ content: { type, data } }`，二者互斥。`type` 为 `html` 或 `pdf`，`data` 对应 UTF-8 HTML 或 PDF 字节的 Base64 编码。`options` 可指定灰度、选页、打印比例、双面、纸张和方向。默认在桌面端预览并等待确认；设置 `options.mode: 'silent'` 跳过预览。PDF 排版只处理所选页面上设置了打印标志且未隐藏的批注。表单控件使用已有外观，若无法保留控件或其他可打印批注（如印章），任务将失败。请先在 PDF 工具中展平相关表单或批注再提交。

SDK 使用桌面端签发的提交令牌。等待提交响应超时或断线时，SDK 复用同一去重键重试，令牌失效时重新预留令牌；`autoReconnect: false` 时断线不会触发自动重连。结果仍未确认时，可用 `listPendingSubmissions()` 查询待确认去重键及打印机，使用原请求、原打印机和同一 `idempotencyKey` 重试；省略键会生成新键。确认无需恢复时可用 `forgetPendingSubmission(key)` 删除待确认记录。

`listJobs({ limit?, status? })` 查询当前信任的任务，`cancelJob(id)` 取消尚未提交系统的排队或渲染任务。创建连接时传入 `onJobChanged`，用 `watchJobs()` 启用通知、用 `unwatchJobs()` 关闭；回调触发后可通过 `getJob()` 或 `listJobs()` 查询快照。任务状态表示客户端与系统队列的提交阶段，不能证明实际出纸。

若已保存 `pair()` 返回的 `trustId`，可离线用 `listPendingSubmissions(trustId)` 查询，或用 `forgetPendingSubmission(key, trustId)` 放弃恢复；清除本地标识不会取消桌面任务。
