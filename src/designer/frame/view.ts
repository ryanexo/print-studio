import { createApp, h } from 'vue'

import type { PrintPreviewSource } from '../components/dialogs/print-preview-source'
import type { ThemeMode } from '../stores/types'
import type { PrintDesignerProps } from '../types'

import PrintDesigner from '../print-designer.vue'
import PrintPreview from '../print-preview.vue'

export interface DesignerFrameProps extends PrintDesignerProps {
  'onDirty-change'?: (dirty: boolean) => void
  onDispose(): void
  onError(error: unknown): void
  onReady(): void
  preview?: {
    onError(error: unknown): void
    onReady(element: HTMLIFrameElement, warnings: string[]): void
    source: PrintPreviewSource
    themeMode?: ThemeMode
    timeoutMs?: number
  }
}

export function mountDesignerView(
  container: HTMLElement,
  props: DesignerFrameProps,
): () => void {
  const app = createApp({
    render() {
      if (props.preview) {
        return h(PrintPreview, props)
      }
      return h(PrintDesigner, props)
    },
  })
  app.config.errorHandler = props.onError

  try {
    app.mount(container)
  } catch (error) {
    app.unmount()
    throw error
  }

  return () => app.unmount()
}
