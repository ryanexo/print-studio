import { defineAsyncComponent } from 'vue'
import type { Component } from 'vue'

export interface PlaygroundExample {
  /** URL 中 `?example=` 使用的标识，与指南页 ExampleFrame 的 example prop 一致 */
  id: string
  /** 顶部切换器展示的中文名称 */
  label: string
  /** true 时内容铺满视口且不出现页面级滚动（设计器类案例） */
  fill: boolean
  component: Component
}

/**
 * 案例注册表：playground 顶部切换器与 main.ts 入口共用此清单，
 * 新增案例在数组中登记即可，无需改动入口逻辑。
 */
export const playgroundExamples: PlaygroundExample[] = [
  {
    id: 'workspace',
    label: '设计器首例',
    fill: true,
    component: defineAsyncComponent(() => import('./cases/workspace.vue')),
  },
  {
    id: 'code-first',
    label: '生成客户通知单',
    fill: false,
    component: defineAsyncComponent(() => import('./cases/code-first.vue')),
  },
  {
    id: 'studio',
    label: '页面与元素操作',
    fill: false,
    component: defineAsyncComponent(() => import('./cases/studio-cases.vue')),
  },
  {
    id: 'elements',
    label: '内置元素一览',
    fill: false,
    component: defineAsyncComponent(() => import('./cases/elements.vue')),
  },
  {
    id: 'document',
    label: '数据源与绑定',
    fill: false,
    component: defineAsyncComponent(() => import('./cases/document.vue')),
  },
  {
    id: 'table-fill',
    label: '出入库单固定行数补空行',
    fill: false,
    component: defineAsyncComponent(() => import('./cases/table-fill.vue')),
  },
  {
    id: 'layout',
    label: '页面模板与循环标签',
    fill: false,
    component: defineAsyncComponent(() => import('./cases/layout.vue')),
  },
  {
    id: 'order',
    label: '完整订单',
    fill: false,
    component: defineAsyncComponent(() => import('./cases/order.vue')),
  },
  {
    id: 'output',
    label: '打印数据与分页',
    fill: false,
    component: defineAsyncComponent(() => import('./cases/output-lab.vue')),
  },
  {
    id: 'renderer',
    label: '纯输出渲染',
    fill: false,
    component: defineAsyncComponent(() => import('./cases/renderer.vue')),
  },
  {
    id: 'events',
    label: '事件日志',
    fill: false,
    component: defineAsyncComponent(() => import('./cases/events.vue')),
  },
  {
    id: 'mount',
    label: '命令式挂载',
    fill: true,
    component: defineAsyncComponent(() => import('./cases/mount.vue')),
  },
  {
    id: 'extension',
    label: '分页色带与业务面板',
    fill: true,
    component: defineAsyncComponent(() => import('./cases/extension.vue')),
  },
  {
    id: 'customization',
    label: '插件与自定义元素',
    fill: true,
    component: defineAsyncComponent(() => import('./cases/customization.vue')),
  },
  {
    id: 'state',
    label: '设计器状态',
    fill: true,
    component: defineAsyncComponent(() => import('./cases/state.vue')),
  },
  {
    id: 'errors',
    label: '错误与告警',
    fill: false,
    component: defineAsyncComponent(() => import('./cases/errors.vue')),
  },
  // 以下条目与 playground/editor/editor-examples.ts 的示例 id 对齐：
  // 文档页 DemoFrame 用同一 id 同时构造预览（?example=）与编辑（?mode=editor&example=）链接，
  // 缺少登记会使预览静默回落到首个案例。
  {
    id: 'quick-start',
    label: '快速上手',
    fill: true,
    component: defineAsyncComponent(() => import('./cases/workspace.vue')),
  },
  {
    id: 'data-binding',
    label: '数据绑定演示',
    fill: false,
    component: defineAsyncComponent(() => import('./cases/document.vue')),
  },
  {
    id: 'order-full',
    label: '完整订单工作流',
    fill: false,
    component: defineAsyncComponent(() => import('./cases/order.vue')),
  },
  {
    id: 'mount-designer',
    label: '设计器挂载演示',
    fill: true,
    component: defineAsyncComponent(() => import('./cases/mount.vue')),
  },
  {
    id: 'labels',
    label: '商品标签批量',
    fill: false,
    component: defineAsyncComponent(() => import('./cases/labels.vue')),
  },
  {
    id: 'batch-export',
    label: 'PDF 批量导出',
    fill: false,
    component: defineAsyncComponent(() => import('./cases/batch-export.vue')),
  },
  {
    id: 'preview',
    label: '打印预览两种模式',
    fill: false,
    component: defineAsyncComponent(() => import('./cases/preview.vue')),
  },
  {
    id: 'print',
    label: '浏览器打印',
    fill: false,
    component: defineAsyncComponent(() => import('./cases/print.vue')),
  },
]

export function findPlaygroundExample(
  id: string,
): PlaygroundExample | undefined {
  return playgroundExamples.find((item) => item.id === id)
}

export function resolvePlaygroundExample(id: string | null): PlaygroundExample {
  const fallback = playgroundExamples[0]
  if (!fallback) {
    throw new Error('playground 案例注册表为空')
  }
  return findPlaygroundExample(id ?? '') ?? fallback
}
