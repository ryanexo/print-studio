import { createApp, defineAsyncComponent, h } from 'vue'
import 'print-studio/style.css'

const examples = {
  workspace: defineAsyncComponent(() => import('../examples/quick-start.vue')),
  output: defineAsyncComponent(() => import('./output-lab.vue')),
  extension: defineAsyncComponent(
    () => import('../examples/advanced-designer.vue'),
  ),
}
const requested = new URLSearchParams(location.search).get('example')
const example =
  examples[requested as keyof typeof examples] ?? examples.workspace

createApp({ render: () => h(example) }).mount('#app')
