import type { EditorContext } from '../src/designer/context/editor-context'

declare global {
  interface Window {
    __designer: EditorContext
  }
}
