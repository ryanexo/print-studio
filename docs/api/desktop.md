# Desktop API

Desktop 是本地客户端，不是网页设计器。网页通过 [Bridge API](/api/bridge) 连接 Desktop；本页只列出 Desktop 相关的集成边界和可查询资源。

## 能力范围

- 访问本机打印机并返回打印机列表。
- 接收网页提交的模板、HTML 或 PDF 打印任务。
- 管理任务队列、任务历史和任务状态。
- 提供配对、设置和诊断界面。

## 相关页面

- [Desktop 接入](/integration/desktop)：安装、启动、配对和验证。
- [Bridge API](/api/bridge)：网页客户端、任务提交、状态查询和错误码。
- [通信协议 API](/api/protocol)：需要自建宿主或扩展通信时使用。

Desktop 的界面操作和发布方式以客户端随版本提供的功能为准；网页侧不直接调用 Electron 内部模块。
