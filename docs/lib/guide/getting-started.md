# 快速开始

从新的 Vue 3 项目开始，完成「打开设计器 → 编辑模板 → 保存与恢复 → 预览与打印」的全流程。无需后端服务支持。可通过[在线 Playground](../playground/index.html?mode=editor) 在线修改并运行示例代码；本地代码接入方式参见[循序渐进教程](../tutorial/)。

以下示例展示完整的接入效果：

<DemoFrame example="workspace" title="快速上手演示" :height="700" />

## 创建 Vue 项目

```bash
pnpm create vite print-demo --template vue-ts
cd print-demo
pnpm install
```

已有 Vue 3.5+ 项目可跳过本步。

## 安装库

```bash
pnpm add print-studio
```

包未发布到 npm 时，需先从源码构建，再通过本地路径安装产物，详见[安装与项目集成](./installation#安装)。Vue 已作为运行时依赖自动安装。无需为工作区单独安装 Pinia 插件。

## 编写第一个设计器页面

不传任何模板时，设计器默认打开**内置欢迎模板**（横向 A4 艺术海报，自洽可试用）。将 `src/App.vue` 替换为：

```vue
<script setup lang="ts">
import { ref } from 'vue'
import { PrintDesigner, usePrintStudio } from 'print-studio/vue'

const STORAGE_KEY = 'print-demo:template'

const studio = usePrintStudio({
  storage: false, // 关闭自动草稿；点「保存模板」才写入
  onSave: (json) => {
    localStorage.setItem(STORAGE_KEY, json)
  },
})

const saved = ref(false)

async function saveTemplate() {
  await studio.document.save()
  saved.value = true
}

function restoreTemplate() {
  const json = localStorage.getItem(STORAGE_KEY)
  if (json) {
    studio.document.loadJson(json)
  }
}

async function preview() {
  await studio.preview()
}

async function print() {
  await studio.print()
}
</script>

<template>
  <div style="height: 80vh; display: flex; flex-direction: column">
    <div style="display: flex; gap: 8px; padding: 8px">
      <span>{{ studio.document.dirty || !saved ? '未保存' : '模板已保存' }}</span>
      <button @click="saveTemplate">保存模板</button>
      <button @click="restoreTemplate">恢复模板</button>
      <button @click="preview">预览</button>
      <button @click="print">打印</button>
    </div>
    <div style="flex: 1; min-height: 0">
      <PrintDesigner :studio="studio" />
    </div>
  </div>
</template>
```

若使用 Vite 模板，删除 `src/main.ts` 中模板自带的 `import './style.css'`，避免演示页样式影响设计器布局。

要点：

- `usePrintStudio()` 在页面 setup 作用域中创建工作区，传给 `PrintDesigner` 后代码与界面操作同一份文档；页面卸载时自动清理。
- 设计器容器需要明确高度（示例用 flex 撑满剩余空间）。
- 无 `initialDocument` 时默认打开内置欢迎模板；业务模板可用 `initialDocument` 传入或 `studio.document.loadJson()` 加载，见[模板保存与加载](../tutorial/save-load)。

## 运行并验证

```bash
pnpm dev
```

1. 设计器应显示欢迎模板（横向 A4 海报）。在画布选中任意文本，属性面板修改文案，应显示「未保存」。
2. 点击「保存模板」→「恢复模板」往返应内容一致。
3. 点击「预览」，应打开成品视图（欢迎模板为静态内容，无数据绑定告警）。
4. 点击「打印」，浏览器应打开打印交互；返回成功不代表设备出纸。

## 下一步

- 只用代码完成全流程：[完整打印工作流](../workflow/)
- 系统学习每个环节：[循序渐进教程](../tutorial/)
- 注入业务数据：[动态数据绑定](../tutorial/data-binding)
- 查 API 细节：[API 参考](../reference/studio)
