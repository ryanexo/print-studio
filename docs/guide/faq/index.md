# 常见问题（FAQ）

按问题发生的位置分类。每个问题按「问题现象 → 可能原因 → 排查步骤 → 解决方案」组织，并附相关文档链接。

## 分类目录

| 分类 | 覆盖范围 |
| --- | --- |
| [安装与初始化](./install-init) | 安装、样式、模块格式、挂载容器高度、实例选择（`createDesigner` / `useDesigner` / `createPrinter`） |
| [框架集成与业务接入](./integration) | Vue / React / Angular 集成、实例共享与销毁、保存回调、Bridge 与 Desktop 连接 |
| [模板与数据](./template-data) | 模板加载保存、数据源、绑定表达式、循环区块、跟随块、分页与附页、套打对位 |
| [输出与打印](./output) | 打印语义、字体与图片、PDF 与浏览器差异、超时、性能、浏览器兼容性 |

## 先做这三步排查

遇到任何"不显示、不出数据、打不出来"的问题，先完成通用排查：

1. **看控制台**：设计器与输出异常都会打印错误；领域异常是 `DesignerException`，按 `error.code` 分支处理。
2. **检查 `warnings`**：`preview()` / `print()` / `toHTML()` / `toPDF()` 返回的 `warnings` 记录绑定缺失、资源超时等非中断问题。
3. **对比最小示例**：用[快速开始](/getting-started/quick-start)的最小接入逐项替换为自己的配置，定位差异。

## 高频问题速查

- [设计器区域空白或高度为 0](./install-init#设计器区域空白或高度为-0)
- [应该用 `createDesigner()` 还是 `useDesigner()`？](./install-init#应该用-createdesigner-还是-usedesigner)
- [绑定字段在输出中为空](./template-data#绑定字段在输出中为空或画布仍显示占位标签)
- [循环区块没有生成内容](./template-data#循环区块没有生成内容)
- [表格不分页](./template-data#表格不分页或行高被压缩)
- [套打整体偏移](./template-data#套打打印整体偏移或对不准)
- [`print()` 返回了但没有出纸](./output#print-返回了但没有出纸)
- [PDF、字体或图片与预期不符](./output#pdf字体图片或表格分页与预期不符)

没有找到问题？可以在[最佳实践](/examples/best-practices)核对工程约定，或在 [GitHub](https://github.com/ryanexo/print-studio) 提交 issue。
