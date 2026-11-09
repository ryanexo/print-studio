import { createApp, defineAsyncComponent, h } from 'vue'

const examples = {
  'code-first': defineAsyncComponent(() => import('./code-first.vue')),
  document: defineAsyncComponent(() => import('./document.vue')),
  elements: defineAsyncComponent(() => import('./elements.vue')),
  events: defineAsyncComponent(() => import('./events.vue')),
  extension: defineAsyncComponent(
    () => import('../examples/advanced-designer.vue'),
  ),
  layout: defineAsyncComponent(() => import('./layout.vue')),
  mount: defineAsyncComponent(() => import('./mount.vue')),
  order: defineAsyncComponent(() => import('./order.vue')),
  output: defineAsyncComponent(() => import('./output-lab.vue')),
  renderer: defineAsyncComponent(() => import('./renderer.vue')),
  studio: defineAsyncComponent(() => import('./studio-cases.vue')),
  workspace: defineAsyncComponent(() => import('../examples/quick-start.vue')),
}
const requested = new URLSearchParams(location.search).get('example')
const example =
  examples[requested as keyof typeof examples] ?? examples.workspace

createApp({ render: () => h(example) }).mount('#app')
