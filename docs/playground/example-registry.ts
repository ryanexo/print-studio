import type { Component } from 'vue'

import { defineAsyncComponent } from 'vue'

/** 文档内的专用预览；多个示例 ID 可以共用同一预览组件。 */
const previewCases: { component: Component; ids: string[] }[] = [
  {
    component: defineAsyncComponent(() => import('./cases/workspace.vue')),
    ids: ['workspace', 'quick-start'],
  },
  {
    component: defineAsyncComponent(() => import('./cases/code-first.vue')),
    ids: ['code-first'],
  },
  {
    component: defineAsyncComponent(() => import('./cases/studio-cases.vue')),
    ids: ['studio'],
  },
  {
    component: defineAsyncComponent(() => import('./cases/elements.vue')),
    ids: ['elements'],
  },
  {
    component: defineAsyncComponent(() => import('./cases/document.vue')),
    ids: ['document', 'data-binding'],
  },
  {
    component: defineAsyncComponent(() => import('./cases/table-fill.vue')),
    ids: ['table-fill'],
  },
  {
    component: defineAsyncComponent(() => import('./cases/layout.vue')),
    ids: ['layout'],
  },
  {
    component: defineAsyncComponent(() => import('./cases/order.vue')),
    ids: ['order', 'order-full'],
  },
  {
    component: defineAsyncComponent(() => import('./cases/output-lab.vue')),
    ids: ['output'],
  },
  {
    component: defineAsyncComponent(() => import('./cases/renderer.vue')),
    ids: ['renderer'],
  },
  {
    component: defineAsyncComponent(() => import('./cases/events.vue')),
    ids: ['events'],
  },
  {
    component: defineAsyncComponent(() => import('./cases/mount.vue')),
    ids: ['mount', 'mount-designer'],
  },
  {
    component: defineAsyncComponent(() => import('./cases/extension.vue')),
    ids: ['extension'],
  },
  {
    component: defineAsyncComponent(() => import('./cases/customization.vue')),
    ids: ['customization'],
  },
  {
    component: defineAsyncComponent(() => import('./cases/state.vue')),
    ids: ['state'],
  },
  {
    component: defineAsyncComponent(() => import('./cases/errors.vue')),
    ids: ['errors'],
  },
  {
    component: defineAsyncComponent(() => import('./cases/labels.vue')),
    ids: ['labels'],
  },
  {
    component: defineAsyncComponent(() => import('./cases/batch-export.vue')),
    ids: ['batch-export'],
  },
  {
    component: defineAsyncComponent(() => import('./cases/preview.vue')),
    ids: ['preview'],
  },
  {
    component: defineAsyncComponent(() => import('./cases/print.vue')),
    ids: ['print'],
  },
]

export function findPreviewCase(id: string): Component | undefined {
  return previewCases.find(({ ids }) => ids.includes(id))?.component
}
