---
title: 循序渐进教程
---

# 学习路径总览

12 课从零掌握 Lib 模式：每课聚焦一个环节，附可直接修改运行的 Playground。有 Vue 基础即可；课程不依赖可视化界面，全程纯代码。

<WorkflowSteps
  :steps="[
    { title: '实例', link: './create-studio' },
    { title: '模板', link: './create-template' },
    { title: '页面', link: './page-size' },
    { title: '元素', link: './elements' },
    { title: '样式', link: './style-layout' },
    { title: '绑定', link: './data-binding' },
    { title: '存取', link: './save-load' },
    { title: '预览', link: './preview' },
    { title: '打印', link: './print' },
    { title: '导出', link: './export' },
    { title: '批量', link: './batch' },
    { title: '进阶', link: './advanced' },
  ]"
/>

| 课 | 内容 | 你将学会 |
| --- | --- | --- |
| 1 | [创建设计器实例](./create-studio) | `createPrintStudio` 与生命周期 |
| 2 | [创建打印模板](./create-template) | 文档、页面、元素三层数据 |
| 3 | [页面尺寸与方向](./page-size) | mm 坐标系、横竖版、预设 |
| 4 | [绘制内置元素](./elements) | 八种元素的代码创建 |
| 5 | [样式与层级](./style-layout) | props、旋转、透明度、叠放 |
| 6 | [动态数据绑定](./data-binding) | 表达式、结构化绑定、格式化 |
| 7 | [模板保存与加载](./save-load) | 序列化、deserializeDocument |
| 8 | [模板预览](./preview) | 五种预览形态辨析 |
| 9 | [执行打印](./print) | 打印管线与结果语义 |
| 10 | [导出 PDF 与 HTML](./export) | toPDF / toHTML 选项 |
| 11 | [批量打印与导出](./batch) | 循环区块、批量循环输出 |
| 12 | [高级功能与集成](./advanced) | 事件、插件、SaaS、挂载设计器 |

## 预备知识

- JavaScript / TypeScript 基础（模块、async/await）。
- 不需要 Vue：教程全程使用 `createPrintStudio()` 命令式 API。

## 环境准备

任选其一：

1. **在线 Playground**（零安装）：每课提供入口，代码可改即跑。
2. **本地项目**：`pnpm add print-studio`（或本仓库 `dist/lib` 路径安装），按各课代码新建 `main.mjs` 运行于浏览器页面。
