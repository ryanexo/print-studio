import { createApp, defineAsyncComponent, h } from 'vue'

import './styles.css'
import AppShell from './cases/app-shell.vue'
import {
  findPlaygroundExample,
  resolvePlaygroundExample,
} from './example-registry'

const params = new URLSearchParams(window.location.search)
const mode = params.get('mode')
const exampleId = params.get('example')
const previewOnly = mode === 'preview'
const sourcePreview = previewOnly && params.has('source')
const entry = previewOnly
  ? findPlaygroundExample(exampleId ?? '')
  : resolvePlaygroundExample(exampleId)
const EditorPage = defineAsyncComponent(
  () => import('./editor/editor-page.vue'),
)

createApp({
  render() {
    if (mode === 'editor' || sourcePreview || !entry) {
      return h(EditorPage, {
        exampleId: exampleId ?? 'quick-start',
        previewOnly,
      })
    }
    return h(
      AppShell,
      { embedded: previewOnly || params.has('embed'), example: entry.id },
      { default: () => h(entry.component) },
    )
  },
}).mount('#app')
