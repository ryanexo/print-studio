import { createApp, defineAsyncComponent, h } from 'vue'
import 'print-studio/style.css'

const examples = {
  workspace: defineAsyncComponent(() => import('../examples/quick-start.vue')),
  output: defineAsyncComponent(() => import('./output-lab.vue')),
  extension: defineAsyncComponent(
    () => import('../examples/advanced-designer.vue'),
  ),
  'code-first': defineAsyncComponent(() => import('./code-first.vue')),
  studio: defineAsyncComponent(() => import('./studio-cases.vue')),
  elements: defineAsyncComponent(() => import('./elements.vue')),
  document: defineAsyncComponent(() => import('./document.vue')),
  layout: defineAsyncComponent(() => import('./layout.vue')),
  order: defineAsyncComponent(() => import('./order.vue')),
  renderer: defineAsyncComponent(() => import('./renderer.vue')),
  events: defineAsyncComponent(() => import('./events.vue')),
  mount: defineAsyncComponent(() => import('./mount.vue')),
}
const requested = new URLSearchParams(location.search).get('example')
const example =
  examples[requested as keyof typeof examples] ?? examples.workspace

createApp({ render: () => h(example) }).mount('#app')
