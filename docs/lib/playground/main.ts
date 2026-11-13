import { createApp, defineAsyncComponent, h } from 'vue'

import './styles.css'
import AppShell from './cases/app-shell.vue'
import { resolvePlaygroundExample } from './example-registry'

const params = new URLSearchParams(window.location.search)
const embedded = params.has('embed')

// 编辑模式：独立布局，不经过 AppShell 与案例切换器
if (params.get('mode') === 'editor') {
  const EditorPage = defineAsyncComponent(
    () => import('./editor/editor-page.vue'),
  )
  createApp({ render: () => h(EditorPage) }).mount('#app')
} else {
  const entry = resolvePlaygroundExample(params.get('example'))
  createApp({
    render: () =>
      h(
        AppShell,
        { example: entry.id, embedded },
        { default: () => h(entry.component) },
      ),
  }).mount('#app')
}
