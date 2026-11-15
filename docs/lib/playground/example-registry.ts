import type { Component } from 'vue'

import { defineAsyncComponent } from 'vue'

export interface PlaygroundExample {
  component: Component
  /** true 时内容铺满视口且不出现页面级滚动（设计器类案例） */
  fill: boolean
  /** URL 中 `?example=` 使用的标识，与指南页 ExampleFrame 的 example prop 一致 */
  id: string
  /** 顶部切换器展示的中文名称 */
  label: string
}

/**
 * 案例注册表：playground 顶部切换器与 main.ts 入口共用此清单，
 * 新增案例在数组中登记即可，无需改动入口逻辑。
 */
export const playgroundExamples: PlaygroundExample[] = [
  {
    component: defineAsyncComponent(() => import('./cases/workspace.vue')),
    fill: true,
    id: 'workspace',
    label: '设计器首例',
  },
  {
    component: defineAsyncComponent(() => import('./cases/code-first.vue')),
    fill: false,
    id: 'code-first',
    label: '生成客户通知单',
  },
  {
    component: defineAsyncComponent(() => import('./cases/studio-cases.vue')),
    fill: false,
    id: 'studio',
    label: '页面与元素操作',
  },
  {
    component: defineAsyncComponent(() => import('./cases/elements.vue')),
    fill: false,
    id: 'elements',
    label: '内置元素一览',
  },
  {
    component: defineAsyncComponent(() => import('./cases/document.vue')),
    fill: false,
    id: 'document',
    label: '数据源与绑定',
  },
  {
    component: defineAsyncComponent(() => import('./cases/table-fill.vue')),
    fill: false,
    id: 'table-fill',
    label: '出入库单固定行数补空行',
  },
  {
    component: defineAsyncComponent(() => import('./cases/layout.vue')),
    fill: false,
    id: 'layout',
    label: '页面模板与循环标签',
  },
  {
    component: defineAsyncComponent(() => import('./cases/order.vue')),
    fill: false,
    id: 'order',
    label: '完整订单',
  },
  {
    component: defineAsyncComponent(() => import('./cases/output-lab.vue')),
    fill: false,
    id: 'output',
    label: '打印数据与分页',
  },
  {
    component: defineAsyncComponent(() => import('./cases/renderer.vue')),
    fill: false,
    id: 'renderer',
    label: '纯输出渲染',
  },
  {
    component: defineAsyncComponent(() => import('./cases/events.vue')),
    fill: false,
    id: 'events',
    label: '事件日志',
  },
  {
    component: defineAsyncComponent(() => import('./cases/mount.vue')),
    fill: true,
    id: 'mount',
    label: '命令式挂载',
  },
  {
    component: defineAsyncComponent(() => import('./cases/extension.vue')),
    fill: true,
    id: 'extension',
    label: '分页色带与业务面板',
  },
  {
    component: defineAsyncComponent(() => import('./cases/customization.vue')),
    fill: true,
    id: 'customization',
    label: '插件与自定义元素',
  },
  {
    component: defineAsyncComponent(() => import('./cases/state.vue')),
    fill: true,
    id: 'state',
    label: '设计器状态',
  },
  {
    component: defineAsyncComponent(() => import('./cases/errors.vue')),
    fill: false,
    id: 'errors',
    label: '错误与告警',
  },
  // 全部案例 id 与 playground/editor/editor-examples.ts 的示例一一对应（含以上别名条目）：
  // 文档页 DemoFrame 用同一 id 同时构造预览（?example=）与编辑（?mode=editor&example=）链接，
  // 案例页「查看代码」也按同 id 跳转编辑模式；缺少任一侧登记会使链接静默回落到首个案例。
  {
    component: defineAsyncComponent(() => import('./cases/workspace.vue')),
    fill: true,
    id: 'quick-start',
    label: '快速上手',
  },
  {
    component: defineAsyncComponent(() => import('./cases/document.vue')),
    fill: false,
    id: 'data-binding',
    label: '数据绑定演示',
  },
  {
    component: defineAsyncComponent(() => import('./cases/order.vue')),
    fill: false,
    id: 'order-full',
    label: '完整订单工作流',
  },
  {
    component: defineAsyncComponent(() => import('./cases/mount.vue')),
    fill: true,
    id: 'mount-designer',
    label: '设计器挂载演示',
  },
  {
    component: defineAsyncComponent(() => import('./cases/labels.vue')),
    fill: false,
    id: 'labels',
    label: '商品标签批量',
  },
  {
    component: defineAsyncComponent(() => import('./cases/batch-export.vue')),
    fill: false,
    id: 'batch-export',
    label: 'PDF 批量导出',
  },
  {
    component: defineAsyncComponent(() => import('./cases/preview.vue')),
    fill: false,
    id: 'preview',
    label: '打印预览两种模式',
  },
  {
    component: defineAsyncComponent(() => import('./cases/print.vue')),
    fill: false,
    id: 'print',
    label: '浏览器打印',
  },
]

export function findPlaygroundExample(
  id: string,
): PlaygroundExample | undefined {
  return playgroundExamples.find((item) => item.id === id)
}

export function resolvePlaygroundExample(id: null | string): PlaygroundExample {
  const fallback = playgroundExamples[0]
  if (!fallback) {
    throw new Error('playground 案例注册表为空')
  }
  return findPlaygroundExample(id ?? '') ?? fallback
}
