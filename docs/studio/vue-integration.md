# Vue 3 组件集成

`@printstack/print-studio/vue` 为 Vue 3 项目提供组合式函数 `useDesigner()` 与可视化组件 `<PrintDesigner>`，使设计器实例的生命周期自动跟随组件树管理，并支持父组件与设计器共用同一实例进行业务联动。

::: tip 非 Vue 宿主提示
React、Angular 或原生 TypeScript 项目无需使用本子入口，直接通过主入口 `createDesigner()` + `studio.mount({ el })`（或 `attachDesigner()`）挂载即可，见 [快速开始](/getting-started/quick-start)。
:::

## 基础用法

通过 `useDesigner()` 创建业务实例并显式传给 `<PrintDesigner :studio="studio" />`，容器必须具备明确高度：

```vue
<script setup lang="ts">
import { ref } from 'vue'
import { PrintDesigner, useDesigner } from '@printstack/print-studio/vue'
import type { PrintDocument } from '@printstack/print-studio'

const saving = ref(false)
const dirty = ref(false)

const studio = useDesigner({
  storage: false,
  persistPreferences: true,
  onSave: async (document: PrintDocument) => {
    saving.value = true
    try {
      const response = await fetch('/api/templates/current', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(document),
      })
      if (!response.ok) {
        throw new Error(`保存失败：HTTP ${response.status}`)
      }
    } finally {
      saving.value = false
    }
  },
})

async function handleSave(): Promise<void> {
  await studio.document.save()
}

async function handlePreview(): Promise<void> {
  await studio.preview(
    { order: { number: 'SO-2026-001' } },
    { mode: 'designer' },
  )
}
</script>

<template>
  <div style="display: flex; flex-direction: column; height: 80vh">
    <header style="display: flex; gap: 8px; padding: 8px">
      <button type="button" :disabled="saving" @click="handleSave">
        {{ saving ? '保存中...' : dirty ? '保存*' : '保存' }}
      </button>
      <button type="button" @click="handlePreview">打印预览</button>
    </header>
    <div style="flex: 1; min-height: 0">
      <PrintDesigner
        :studio="studio"
        @dirty-change="(value) => (dirty = value)"
        @error="(error) => console.error('设计器错误：', error)"
      />
    </div>
  </div>
</template>
```

## 上下文选择与共享规则

`useDesigner(options)` 选择底层上下文的顺序为：

1. 显式传入的 `options.context`；
2. 祖先组件通过 Vue `provide` 注入的上下文；
3. 自动新建一个独立的编辑器上下文。

注意事项：

- **自动清理**：仅当本次调用**新建了上下文**时，才会在当前 Vue 作用域销毁时自动调用 `dispose()`；借用或复用的上下文由原始创建方释放。
- **跨组件共享实例**：Vue 依赖注入只能从祖先流向后代，兄弟组件分别调用 `useDesigner()` 会创建各自独立的实例。需要在同一页面联动外部工具栏与画布时，应将同一个 `studio` 显式传给 `<PrintDesigner :studio="studio" />`。
- **跨路由复用实例**：若需要在路由切换期间保持模板状态不销毁，请在业务模块（如 Pinia store）中用 `createDesigner()` 创建实例并自行管理 `dispose()`，再传入 `<PrintDesigner :studio="studio" />`。

## 界面裁剪与配置

`<PrintDesigner>` 支持通过 `ui`、`settings`、`plugins`、`presets`、`classPrefix`、`startup` 等 prop 定制界面：

```vue
<template>
  <div style="height: 80vh">
    <PrintDesigner
      :studio="studio"
      :ui="{
        menuBar: true,
        toolBar: true,
        optionsBar: true,
        panels: true,
        infoBar: false,
      }"
      :settings="{
        previewWithData: true,
        showMargins: true,
      }"
      :z-index="1000"
    />
  </div>
</template>
```

## 限制与注意事项

- **不支持热切换 `studio` / `context` / `classPrefix`**：这些 prop 仅在组件挂载时确定；需要切换实例或类名前缀时，请通过修改组件 `:key` 重建组件。
- 组件自建工作区时可通过 `<PrintDesigner :default-preferences="{ themeMode: 'light' }" />` 设置默认主题。传入已有 `studio` 实例时，请在创建实例时配置 `defaultPreferences`、`onSave`、`storage`、`persistPreferences`、`rendering`、`elements`、`parsers` 和 `resources`。
- **避免双源驱动文档**：`initialDocument` prop 带有独立 watcher，传入 `studio` 后推荐统一通过 `studio.document.load()` / `loadJson()` 切换文档。
- **页面离开拦截**：设计器挂载期间若文档处于 `dirty` 状态，浏览器在刷新或关闭页签时会触发离开确认；组件卸载后自动取消拦截。
- 完整 Props、事件、ref 暴露成员及低阶挂载入口见 [Vue 集成 API](/api/vue)。
