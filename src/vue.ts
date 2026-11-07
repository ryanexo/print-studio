import 'tdesign-vue-next/dist/tdesign.css'

import './styles/tdesign-theme.css'
import './styles/main.css'

export { createEditorContext } from './designer/context/editor-context'
export type { EditorContext } from './designer/context/editor-context'
export type { ElementOptions, ElementPatch } from './designer/facade/elements'
export type { EntityReference } from './designer/facade/entities'
export type { PageOptions, PagePatch } from './designer/facade/pages'
export { usePrintStudio } from './designer/facade/print-studio'
export type {
  DesignStudio,
  UsePrintStudioOptions,
} from './designer/facade/print-studio'
export type { DesignerPlugin } from './designer/plugins/types'
export type { DesignerPresets } from './designer/presets'
export { default as PrintDesigner } from './designer/print-designer.vue'
export type { DocumentStorage } from './designer/stores/document-store'
