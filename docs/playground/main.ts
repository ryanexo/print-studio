import { createApp, defineAsyncComponent, h } from 'vue'

import './styles.css'
import { defaultExampleId, findEditorExample } from './editor/editor-examples'

const params = new URLSearchParams(window.location.search)
const example = findEditorExample(params.get('example') ?? '')
const previewOnly = params.get('mode') === 'preview'
const EditorPage = defineAsyncComponent(
  () => import('./editor/editor-page.vue'),
)

createApp({
  render() {
    return h(EditorPage, {
      exampleId: example?.id ?? defaultExampleId,
      previewOnly,
      showPicker: !previewOnly && (!example || example.scene === true),
    })
  },
}).mount('#app')
