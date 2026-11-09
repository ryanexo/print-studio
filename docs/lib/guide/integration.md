# 接入总览

本页面向把 Print Studio 接入业务项目的开发者，给出从安装到销毁的完整接入路线。每个环节的详细配置与参数见后续四页；只想先看到运行结果可跳转[快速上手](./getting-started)。

## 环境要求

- 浏览器环境：设计器、预览、打印和 PDF 导出都依赖浏览器 DOM / Canvas，不承诺 Node.js / SSR 服务端渲染。
- Vue `^3.5.0` 已作为发布包的运行时依赖自动安装；已有 Vue 项目应使用兼容版本。非 Vue 宿主无需编写 Vue 组件或安装 Pinia 插件。
- 库提供 ESM。示例中的相对接口地址、字体文件需替换为宿主自己的资源。

## 安装

在业务项目中安装 `print-studio`：

```bash
pnpm add print-studio
```

仓库源码不代表已发布 npm 包。若包源中没有此包，先在本仓库执行 `pnpm install && pnpm build:lib`，再回到业务项目安装本地产物，路径替换为你的仓库绝对路径：

```bash
pnpm add "C:/path/to/print-studio/dist/lib"
```

两种安装方式任选一种。样式无需手动导入：设计器界面渲染在库自管的隔离 iframe 中，样式随界面内联加载，不会污染宿主页面。

## 包入口

| 入口 | 职责 |
| --- | --- |
| `print-studio` | 工作区工厂 `createPrintStudio`、文档与 facade 类型、错误运行时 |
| `print-studio/vue` | Vue 组合式函数 `usePrintStudio`、设计器组件 `PrintDesigner`、上下文与插件类型 |
| `print-studio/designer` | 命令式挂载 `mountPrintDesigner` 及其类型 |
| `print-studio/runtime` | 已有模板的纯输出运行时 `createPrintRenderer` |
| `print-studio/core` | 文档反序列化、元素定义、核心类型等扩展契约 |
| `print-studio/style.css` | 兼容保留的作用域样式导出；当前接入无需导入 |

## 接入流程

完整接入按以下顺序执行，方括号内是每步使用的核心 API：

1. **初始化工作区** [`createPrintStudio()` / `usePrintStudio()`]：创建编辑工作区，配置初始文档、保存与草稿策略。
2. **挂载设计器** [`PrintDesigner` / `studio.mount({ el })`]：把可视化设计器接入页面，代码与界面编辑同一份文档。
3. **编辑与保存** [`studio.document.*` / `studio.page.*` / `studio.elements.*`]：用户在界面编辑，或业务代码直接修改；通过 `onSave`、`storage` 或 `export.json()` 持久化打印模板。
4. **加载指定模板** [`studio.document.loadJson()` / `initialDocument`]：把业务服务保存的模板 JSON 加载回工作区。
5. **预览 / 打印** [`studio.preview()` / `studio.print()`]：注入本次打印数据，调用浏览器预览或打印。
6. **导出文件** [`studio.toHTML()` / `studio.toPDF()`]：生成 HTML、PDF Blob 交给宿主下载或上传。
7. **销毁** [`studio.unmount()` / `studio.dispose()`]：随页面或路由释放资源。

```text
宿主项目
  │
  ├─ createPrintStudio(options) ──→ studio（编辑工作区）
  │                                    │
  ├─ <PrintDesigner :studio> 或      │ 同一份文档
  │    studio.mount({ el }) ──→ 可视化编辑
  │                                    │
  ├─ studio.document.loadJson(json) ──→ 加载业务模板
  │                                    │
  ├─ studio.preview(input) / studio.print(input) ──→ 浏览器预览 / 打印
  │
  └─ studio.toHTML(input) / studio.toPDF(input) ──→ HTML / PDF Blob
```

两个容易混淆的对象在这一步需要分清：

- **打印模板**：整个可复用文档（页面、元素、数据源、循环配置），保存为 JSON，用 `studio.document` 管理。
- **打印数据 `input`**：本次输出的订单、客户、明细等业务数据，注入模板后即丢弃，不写回模板。

## 环节衔接

| 环节 | 前置条件 | 调用 | 结果 |
| --- | --- | --- | --- |
| 初始化 | 已安装 | `createPrintStudio(options)` | 返回 `DesignStudio` 工作区 |
| 挂载 | 工作区已创建；容器有明确高度 | `<PrintDesigner :studio>` 或 `studio.mount({ el })` | 界面与代码操作同一份文档 |
| 编辑保存 | 界面或代码产生修改 | `studio.document.save()`、`studio.export.json()` | 模板 JSON 持久化到服务器或本地 |
| 加载模板 | 业务接口返回模板 JSON | `studio.document.loadJson(json)` | 工作区切换到该模板，历史重置 |
| 预览打印 | 模板已就绪；有打印数据 | `studio.preview(input)`、`studio.print(input)` | 打开预览句柄或调起系统打印 |
| 导出 | 同上 | `studio.toHTML(input)`、`studio.toPDF(input)` | HTML 字符串 / PDF Blob 与告警 |
| 销毁 | 不再使用工作区 | `studio.unmount()` 卸载视图、`studio.dispose()` 释放运行时 | 释放运行时、监听与待完成任务 |

## 最小接入示例

以下 Vue 组件串起全部环节，可直接作为接入骨架（网络地址需替换）。非 Vue 宿主把 `usePrintStudio` 换成 `createPrintStudio`、`<PrintDesigner :studio>` 换成 `await studio.mount({ el: '#designer' })` 即可，其余调用完全一致：

```vue
<script setup lang="ts">
import { onScopeDispose, ref } from 'vue'
import { PrintDesigner, usePrintStudio } from 'print-studio/vue'

const status = ref('未加载模板')
const studio = usePrintStudio({
  storage: false,
  async onSave(document) {
    const response = await fetch('/api/print-templates/receipt', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(document),
    })
    if (!response.ok) {
      throw new Error(`保存失败：${response.status}`)
    }
  },
})

async function loadTemplate() {
  const response = await fetch('/api/print-templates/receipt')
  if (!response.ok) {
    throw new Error(`加载失败：${response.status}`)
  }
  studio.document.loadJson(await response.text())
  status.value = '模板已加载，可编辑或打印'
}

async function save() {
  await studio.document.save()
  status.value = '模板已保存'
}

async function print() {
  const input = { customer: { name: '张女士' }, items: [] }
  const result = await studio.print(input)
  status.value = `已调起打印；告警 ${result.warnings.length} 条`
}

onScopeDispose(() => studio.dispose())
</script>

<template>
  <main style="height: 100vh; display: grid; grid-template-rows: auto 1fr">
    <div style="display: flex; gap: 12px; padding: 12px">
      <button @click="loadTemplate">加载模板</button>
      <button @click="save">保存模板</button>
      <button @click="print">打印</button>
      <span>{{ status }}</span>
    </div>
    <PrintDesigner :studio="studio" />
  </main>
</template>
```

下一步：逐项配置初始化选项见[初始化工作区](./integration-studio)，挂载细节见[挂载设计器](./integration-mount)，输出环节见[预览与打印](./integration-print)与[导出文件](./integration-export)。
