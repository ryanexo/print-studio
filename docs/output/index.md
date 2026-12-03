# 打印与输出

「打印与输出」模块覆盖模板定稿后的全部渲染、预览、导出与打印链路：既支持在浏览器内零依赖预览、系统打印与生成 HTML / PDF，也支持通过 `@printstack/bridge` 对接桌面客户端实现选打印机、静默直打和队列任务追踪。

## 输出方案选型

| 你的需求 | 推荐方案 | 对应文档 |
| --- | --- | --- |
| 展示带业务数据的成品预览，或调起浏览器打印对话框 | 浏览器预览与打印（`preview()` / `print()`） | [浏览器预览与打印](./preview-and-print) |
| 生成独立 HTML 字符串或 PDF Blob，或对多条数据批量导出 | HTML / PDF 导出与批量输出（`toHTML()` / `toPDF()`） | [导出 HTML / PDF 与批量输出](./export-and-batch) |
| 已有保存好的模板 JSON，业务页面只需渲染输出、不加载设计器 UI | 纯输出运行时（`createPrinter()`） | [纯输出运行时](./headless-printer) |
| 需要静默打印、指定物理打印机、多份设置与系统队列状态追踪 | 桌面打印桥接（`@printstack/bridge`） | [桌面打印桥接](./desktop-bridge) |
| 自建私有打印宿主或在 WebSocket 通道上扩展自定义 RPC 能力 | 自定义通信协议（`@printstack/protocol`） | [自定义通信协议](./protocol) |

## 统一渲染管线

Print Studio 内的预览、打印、HTML 与 PDF 导出共用同一套渲染管线：

```text
业务数据 input → 属性归一化与字体准备 → 绑定求值与文档展开（循环/分页） → HTML / PDF 解析器
```

- 所有输出仅读取本次 `input` 快照，绝不修改模板文档。
- PDF 输出采用 **PDF 1.7**，原生支持元素不透明度、颜色 alpha 通道与 PNG 透明通道；旋转元素自动光栅化。
- 资源或绑定异常记入返回的 `warnings`，业务方应始终检查 `warnings`。

## 子文档索引

| 文档 | 内容说明 |
| --- | --- |
| [浏览器预览与打印](./preview-and-print) | iframe 预览、独立完整打印预览、预览已排版 HTML 与浏览器打印语义 |
| [导出 HTML / PDF 与批量输出](./export-and-batch) | 导出选项、宿主下载、自定义字体与资源超时控制、批量输出策略 |
| [纯输出运行时](./headless-printer) | 脱离设计器 UI 直接输出、按需裁剪元素集合与扩展打印目标 |
| [桌面打印桥接](./desktop-bridge) | 连接桌面端完成配对授权、提交模板/HTML/PDF、轮询任务与幂等恢复 |
| [自定义通信协议](./protocol) | Protocol v1 的扩展契约定义、Node/浏览器接入、资源预算与安全边界 |
