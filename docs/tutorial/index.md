---
title: 循序渐进教程
---

# 循序渐进教程

12 课从零掌握库集成：每课聚焦一个环节。核心 API 全部为命令式代码；第 8、12 课涉及挂载设计器界面。第 1、4、6、8、9、10、11、12 课页面内提供可在线运行的 Playground 案例。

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

| 课  | 内容                              | 你将学会                       |
| --- | --------------------------------- | ------------------------------ |
| 1   | [创建实例](./create-studio)       | `createDesigner` 与生命周期    |
| 2   | [创建打印模板](./create-template) | 文档、页面、元素三层数据       |
| 3   | [页面尺寸与方向](./page-size)     | mm 坐标系、横竖版、预设        |
| 4   | [绘制内置元素](./elements)        | 八种元素的代码创建             |
| 5   | [样式与层级](./style-layout)      | props、旋转、不透明度、叠放    |
| 6   | [动态数据绑定](./data-binding)    | 表达式、结构化绑定、格式化     |
| 7   | [模板保存与加载](./save-load)     | 序列化、加载与兼容处理         |
| 8   | [模板预览](./preview)             | 预览、打印、导出三类动作的选择 |
| 9   | [执行打印](./print)               | `print()` 调用与结果语义       |
| 10  | [导出 PDF 与 HTML](./export)      | toPDF / toHTML 选项与宿主保存  |
| 11  | [批量打印与导出](./batch)         | 循环区块、批量循环输出         |
| 12  | [高级功能与业务集成](./advanced)  | 事件、插件、挂载设计器         |

## 预备知识

- JavaScript / TypeScript 基础（模块、async/await、DOM 基本操作）。
- 不需要 Vue 框架经验：第 1–7、9–11 课全部使用 `createDesigner()` 命令式 API；第 8、12 课涉及挂载设计器界面（Vue 组件 `PrintDesigner`），了解组件的基本用法即可跟随。

## 环境准备

任选其一：

1. **在线 Playground**（零安装）：第 1、4、6、8、9、10、11、12 课页面内嵌可运行的案例，可直接观察效果。
2. **本地项目**：创建一个 Vite 项目并安装库，各课代码片段放入 `src/main.ts` 即可运行。

```bash
npm create vite@latest my-print-app -- --template vanilla-ts
cd my-print-app
npm install @printstack/print-studio
```

教程面向浏览器环境（渲染依赖浏览器能力），代码以 TypeScript 编写。
