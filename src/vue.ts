import 'tdesign-vue-next/dist/tdesign.css'

import './styles/tdesign-theme.css'
import './styles/main.css'

export { createEditorContext } from './designer/context/editor-context'
export type { EditorContext } from './designer/context/editor-context'
export { usePrintStudio } from './designer/facade/use-print-studio'
export type { UsePrintStudioOptions } from './designer/facade/use-print-studio'
export type { DesignerPlugin } from './designer/plugins/types'
export type { DesignerPresets } from './designer/presets'
export { default as PrintDesigner } from './designer/print-designer.vue'
export type { DesignerOptions, PrintDesignerProps } from './designer/types'
export type * from './studio-types'
