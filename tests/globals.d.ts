import type { EditorContext } from '../packages/print-studio/src/designer/context/editor-context'

declare global {
  interface Window {
    __designer: EditorContext
  }
}
