import type { EditorContext } from '@printstack/print-studio/vue'

declare global {
  interface Window {
    __designer: EditorContext
  }
}
