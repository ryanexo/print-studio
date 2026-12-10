# 进阶用法

这里说明 Print Studio 的模板模型、数据展开、分页排版和扩展机制，面向需要理解底层行为、编程生成模板或定制设计器的开发者。它是指南的一部分：入门接入见左侧「业务接入」，常见报错见[常见问题](/guide/faq/)。

如果你要学习“在界面中点击哪里完成操作”，请先阅读[设计器使用手册](/designer-guide/)；如果你要把能力接入业务系统，请阅读[嵌入设计器](/integration/print-studio)。

## 能力索引

| 你要了解什么 | 推荐阅读 |
| --- | --- |
| 文档、页面、页面模板和模板 JSON | [文档与页面管理](./document-and-pages) |
| 数据源、字段绑定和动态值 | [数据源与动态绑定](./data-binding) |
| 文本、图片、条码、二维码和表格等内置元素 | [内置打印元素](./elements) |
| 循环区块、跟随块、补空行和跨页分页 | [页面模板、循环与分页](./layout-and-pagination) |
| 数据源、循环区块、跟随块、套打的**使用教程与截图** | [核心特色功能](/features/) |
| 事件、命令和编辑器状态协作 | [事件订阅与命令系统](./events-and-commands) |
| 在 Vue、React 或 Angular 中接入设计器 | [多框架接入实战](/integration/frameworks) |
| 注册元素、命令、工具、语言包和远程模板库 | [插件与自定义扩展](./plugins-and-extensions) |
| 理解模板 JSON 格式与 hiprint 迁移规则 | [hiprint 模板迁移](/integration/hiprint-migration) |
| 将 hiprint 模板转换为 Print Studio 模板 | [hiprint 在线转换](/integration/hiprint-converter) |

## 与其他文档的关系

- [指南](/getting-started/)覆盖从首次安装到业务接入、输出打印、进阶用法与常见问题的完整路径，本页是其中的进阶部分。
- [设计器使用手册](/designer-guide/)负责界面操作和模板制作过程。
- [核心特色功能](/features/)按功能专题讲解数据源、循环、跟随、分页与套打的使用。
- [示例](/examples/)提供可运行的订单、标签、报表等完整场景。
- [API 参考](/api/)记录可供程序调用的公共接口契约。
