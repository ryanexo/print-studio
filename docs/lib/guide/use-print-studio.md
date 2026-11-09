# usePrintStudio()

<script setup>
import ExampleFrame from '../.vitepress/components/example-frame.vue'
</script>

在 Vue 中获取编辑工作区的业务操作入口。优先复用已有上下文，没有可复用上下文时创建独立工作区，并在当前 Vue 作用域销毁时自动释放本次 facade。

## 导入与签名

```ts
import { usePrintStudio } from 'print-studio/vue'
import type { DesignStudio, UsePrintStudioOptions } from 'print-studio/vue'

// usePrintStudio(options?: UsePrintStudioOptions): DesignStudio
```

返回值与 `createPrintStudio()` 相同，完整业务方法见[工作区 API](./api)。推荐在 `<script setup>` 或 `setup()` 中同步调用一次，并保留返回值供事件处理函数使用。

## 普通 Vue 页面

```vue
<script setup lang="ts">
import { PrintDesigner, usePrintStudio } from 'print-studio/vue'

const studio = usePrintStudio({ storage: false })
</script>

<template>
  <div style="height: 90vh">
    <PrintDesigner :studio="studio" />
  </div>
</template>
```

普通宿主页面没有祖先提供编辑器上下文，因此这里会创建工作区。组件卸载时自动销毁，不需要再注册 `studio.dispose()`。添加文本、保存、预览和打印的完整页面见[快速开始](./getting-started)：

<ExampleFrame example="state" title="usePrintStudio 演示" />

## 上下文选择与选项

`UsePrintStudioOptions` 扩展 `PrintStudioOptions`，额外提供 `context?: EditorContext`。选择顺序为：

1. 提供了 `options.context`，包装这个上下文。
2. 否则尝试获取祖先通过 Vue 注入的编辑器上下文。
3. 两者均不存在时，调用 `createPrintStudio(options)` 创建工作区。

| 当前调用 | 生效选项 | `dispose()` 释放内容 |
| --- | --- | --- |
| 创建工作区 | 全部 `PrintStudioOptions` | 本次 facade 和创建的运行时 |
| 复用显式或注入上下文 | `context` 选择上下文，`defaultElementType` 配置本次 facade | 仅本次 facade |

复用时 `initialDocument/createDocument/onSave/storage/errors/rendering/elements/parsers` 不会重新应用。应在上下文最初创建时配置这些选项；已有文档需通过 `studio.document.load/loadJson` 替换。完整创建选项见 [createPrintStudio](./create-print-studio#选项)。

同一上下文上的多次 `usePrintStudio()` 调用返回不同 facade，共享文档、历史、事件等运行时状态。没有可复用上下文时，多次调用分别创建工作区，不会按组件或参数自动缓存。

## 父页面、兄弟组件与注入边界

下面的结构中，业务按钮和设计器应使用父页面中同一个 `studio`：

```vue
<BusinessToolbar :studio="studio" />
<PrintDesigner :studio="studio" />
```

`BusinessToolbar` 是宿主自己编写的组件，通过 props 接收 `DesignStudio`。不要在工具栏中再次调用无参数的 `usePrintStudio()` 来期望共享：兄弟组件之间不提供注入，父页面也不能注入子设计器的上下文。

`PrintDesigner` 会向其后代提供上下文，实际位于设计器组件树内的自定义面板可以复用它。宿主页面通常使用 props 共享实例；初次接入无需创建 `EditorContext`。

## 显式复用上下文（进阶）

已有外部上下文，或需要直接扩展命令和插件时，可以显式包装：

<<< ../examples/context.ts

在组件 `setup` 中调用 `createSharedWorkspace()`，本次 facade 会随组件作用域自动释放；外部 `context` 仍由其持有方负责。若业务模块在组件作用域外调用此函数，工作区最终关闭时必须调用返回的 `dispose()`，它会依次释放 facade 和 context。

销毁一个借用的 facade 不会销毁外部上下文，也不会销毁其他 facade。外部上下文应晚于所有使用者释放。该规则也适用于祖先注入的上下文。

## 自动清理的边界

自动清理绑定的是**调用时的当前 Vue 作用域**，包括组件的 setup 作用域和活动的 `effectScope`。在普通模块或没有活动作用域的回调中调用，必须手动 `dispose()`。不要在异步等待之后依赖仍存在当前作用域；推荐在 setup 顶层同步获取，在按钮回调中使用已有变量。

事件订阅返回的解绑函数仍应由订阅方保存并清理，尤其在复用外部上下文时。`studio.dispose()` 不会替你移除共享总线上单独注册的业务监听。清理预览与异步任务见[错误与告警](./errors#清理资源)。
