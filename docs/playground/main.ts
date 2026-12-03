import { createApp, defineAsyncComponent, h } from 'vue'

import './styles.css'
import AppShell from './cases/app-shell.vue'
import { findPreviewCase } from './example-registry'

const params = new URLSearchParams(window.location.search)
const exampleId = params.get('example')
const previewOnly = params.get('mode') === 'preview'
const previewCase =
  previewOnly && exampleId && !params.has('source')
    ? findPreviewCase(exampleId)
    : undefined
const EditorPage = defineAsyncComponent(
  () => import('./editor/editor-page.vue'),
)

createApp({
  render() {
    if (previewCase) {
      return h(AppShell, null, { default: () => h(previewCase) })
    }
    return h(EditorPage, { exampleId: exampleId ?? 'quick-start', previewOnly })
  },
}).mount('#app')
