# 输出与打印

预览、浏览器打印、HTML / PDF 导出、字体图片与兼容性的问题。

## `print()` 返回了但没有出纸

**问题现象**：调用成功，打印机没动静。

**说明**：这是预期语义。浏览器打印的 `print()` resolve **只表示打印对话框已成功调起**，无法得知用户确认还是取消，也无法获知物理出纸状态。

**解决方案**：需要指定打印机、静默直打并查询系统队列状态时，使用[桌面打印桥接](/output/desktop-bridge)；桌面链路中 `submitted` 也只代表队列已接收，出纸状态在 Desktop 的任务历史核对。

**相关文档**：[浏览器预览与打印](/output/preview-and-print#打印结果语义)

## PDF、字体、图片或表格分页与预期不符

**问题现象**：导出的 PDF 或纸面效果与预览有差异。

**可能原因与解决方案**：

- **字体与跨域图片**：确认元素 `fontFamily` / `fontWeight` 与 `rendering.fonts` 或页面 `@font-face` 精确匹配，字体与远程图片允许 CORS 读取并符合站点 CSP；跨域样式表不可读时在 `rendering.fonts` 显式提供字体 URL。
- **错误码与超时**：字体加载失败以 `render.font-load-failed` 拒绝输出；资源加载总超时抛 `render.resource-timeout`，可通过 `execution.timeoutMs` 或预览/打印的 `options.timeoutMs` 调整（默认 `60000ms`）；单张图片解码超时由 `rendering.imageLoadTimeoutMs` 控制（默认 `15000ms`）。
- **表格分页**：跨页续排必须同时配置 `heightMode: 'auto'` 与 `pagination.crossPage: true`；文本元素的 `autoHeight` 只做高度自适应，不拆分跨页。
- **双端差异**：PDF 生成与浏览器打印对话框走不同渲染引擎，对话框的纸张缩放、页边距与背景图形选项也会影响纸面效果，按目标浏览器分别验收。

**相关文档**：[导出 HTML / PDF 与批量输出](/output/export-and-batch)、[最佳实践](/examples/best-practices#统一错误处理与告警检查)

## 输出超时或资源加载失败

**问题现象**：`render.resource-timeout` 或 `render.font-load-failed`。

**排查步骤**：

1. 在网络面板确认字体、图片 URL 可访问且响应 CORS 头。
2. 大图或慢速网络时调大 `timeoutMs` / `imageLoadTimeoutMs`。

**解决方案**：为远程资源准备同源代理或预下载为 data URL；自定义字体在 `rendering.fonts` 声明。

**相关文档**：[输出与渲染 API](/api/output)

## 批量输出大量数据的性能问题

**问题现象**：批量导出几百份时页面卡顿或内存上涨。

**说明**：渲染统一在浏览器主线程执行，每次调用深拷贝模板与数据。

**解决方案**：

- 分批处理并在每批间让出主线程；单份用完及时 `dispose()` 对应实例。
- 逐份导出 PDF 时复用同一个 `printer` 实例；「每条数据一页」用循环区块 `direction: 'page'` 在**单次渲染**内完成，替代多次调用。
- 关注返回的 `execution.durationMs` 定位展开与解析耗时。

**相关文档**：[纯输出运行时](/output/headless-printer)、[循环区块](/features/repeat-groups#选择排布方式)

## 浏览器兼容性

**问题现象**：不同浏览器打印效果不一致。

**说明**：系统打印对话框行为由浏览器控制；PDF 生成与浏览器打印走不同渲染引擎。

**解决方案**：按目标浏览器实际验收纸面效果；优先 Chrome / Edge / Firefox / Safari 现代版本；对话框中的缩放、页边距与「背景图形」选项会影响结果。

**相关文档**：[安装与环境配置](/getting-started/installation#环境要求)

## 预览窗口关闭后实例还能用吗？

**问题现象**：不清楚 `previewHandle` 与实例的关系。

**解决方案**：`preview()` 返回的句柄用 `close()` 关闭；预览展示期间不要提前 `dispose()` 实例。`print()` 返回后即可安全释放实例。

**相关文档**：[最佳实践](/examples/best-practices#资源与实例生命周期)
