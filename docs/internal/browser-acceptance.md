# 浏览器验收

类型检查验证公共入口与示例契约，静态构建验证页面和链接，浏览器验收验证实际运行结果。三者不能互相替代。

## 运行自动验收

在仓库根目录执行：

```bash
pnpm install
pnpm exec playwright install chromium
pnpm docs:build
pnpm docs:test
```

测试使用构建后的文档站及 `packages/print-studio/dist` 公共入口，不用源码别名替代包。配置位于 `tests/docs/playwright.config.ts`；失败保留 trace 至 `tests/docs/test-results/`，可用 `pnpm exec playwright show-trace <trace.zip>` 查看。默认自动启动端口 4174 的预览服务。

| 验收项 | 检查结果 |
| --- | --- |
| 独立设计器 | 欢迎模板、恢复保存文档、替换确认 |
| Playground | 默认快递面单、三种视图、按钮居中、仅支持 TS/JSON |
| 文档嵌入 | 源码默认展开，可悬停查看复制提示、复制当前文件、折叠并打开对应 Playground |
| 真实场景 | 10 个场景检查业务输出，分页案例检查实际生成页数 |
| 文档专属示例 | 教学示例和工厂质检标签可运行但不可切换 |
| PDF | 批量面单下载两份不同名称的 PDF |

长文本完整出现在 HTML 中，不代表固定高度文本框能显示全部文字；裁切、中文字体、图片清晰度仍需视觉验收。PDF 文件结构有效也不代表所有页已正确绘制。

## PDF 码图验收

运行 `pnpm --filter @printstack/print-studio e2e pdf-codes.e2e.ts`。测试将导出的 PDF 分别按 203 和 300 DPI 渲染并解码，核对码制和内容。`test-results/print-studio/` 下的测试输出目录中会保留 `pdf-code-print-samples.pdf`。

在目标打印机上按 **实际大小（100%）** 打印样张和最小规格业务标签，关闭「适合页面」，使用实际纸张和扫码设备核对码制与内容。业务标签有 Logo、旋转或不同背景色时，按实际配置打样。自动解码不替代实机验收。

## 人工验收

在[快速开始](../getting-started/quick-start#在线演示)的「嵌入设计器与保存恢复演示」中完成以下操作，并记录操作系统、浏览器版本和库版本：

1. 修改文本并保存，再修改一次；重置预览应恢复上次保存的内容。
2. 预览真实数据，关闭后继续编辑；多次进入和离开宿主路由，确认没有残留预览或重复回调。
3. 在文档中加入中文、业务字体与图片，通过 `rendering.fonts` 或可读取的 `@font-face` 提供字体。在字体、图片响应延迟时立即输出，确认布局测量等待字体、打印等待 iframe 资源；同时验证字体失败拒绝、图片失败告警、超时及取消。
4. 导出 PDF，逐页检查中文、图片、分页表头与末条商品；对比 HTML 预览。
5. 调用浏览器打印，确认纸张、缩放、边距、背景与实际设备出纸。取消打印后应可以继续编辑。

自动测试当前以 Chromium 为基线，不能替代 Firefox、Safari、移动端、实际打印设备及真实路由宿主的验收。兼容范围见[安装与环境配置](../getting-started/installation#环境要求)。
