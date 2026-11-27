# 运行时与编码细则

## 校验与错误

- **MUST** 在协议边界（信封、参数）校验全部线上输入，非法输入返回协议错误码而非抛出未捕获异常。
- **MUST** 使用 `ProtocolError`（携带 `ProtocolErrorCode`）表达可线上传递的失败；内部故障在分派边界归一化为 `INTERNAL_ERROR` 并输出诊断。
- **MUST NOT** 在错误消息中包含内部堆栈、路径或凭据。
- **SHOULD** 新增错误码时同时声明 `retryable` 语义，并在 `docs/protocol.md` 登记。

## 注释约定

- 公开导出的函数、类型、常量使用 TSDoc 中文注释，描述用途与线上行为，必要时用 `@param` / `@returns` / `@throws` / `@example`。
- 注释不复述实现；默认值与限制值以代码常量为准，文档引用。

## TypeScript 约定

- 模块使用 ESM，相对导入带 `.js` 后缀；跨端共享层不得引用平台类型（DOM / Node 特有全局）。
- 时间相关逻辑经注入的 `Timers` 或 `Date.now()`，禁止隐式全局 `setTimeout` 泄漏（必须保存句柄并在关闭时清理）。
- 对象字面量导出的默认值使用 `Object.freeze` + `Readonly` 类型。
- 测试与实现分离：`src/` 不引入测试工具；`tests/` 通过内存回环传输做集成验证。
