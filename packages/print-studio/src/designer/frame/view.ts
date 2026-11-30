import { createApp, h } from 'vue'

import type { Designer, PreviewDialogOptions } from '../../designer-types'
import type { PrintPreviewSource } from '../components/dialogs/print-preview-source'
import type { StartupWorkspace } from '../startup/bootstrap'
import type { ThemeMode } from '../stores/types'
import type { PrintDesignerProps } from '../types'

import PrintDesigner from '../print-designer.vue'
import PrintPreview from '../print-preview.vue'

export interface DesignerFrameProps extends PrintDesignerProps {
  'onDirty-change'?: (dirty: boolean) => void
  onDispose(): void
  onError(error: unknown): void
  onReady?(): void
  preview?: {
    dialog?: PreviewDialogOptions
    onError?(error: unknown): void
    onReady?(element: HTMLIFrameElement, warnings: string[]): void
    source: PrintPreviewSource
    themeMode?: ThemeMode
    timeoutMs?: number
  }
  registerWorkspace?(workspace: StartupWorkspace): void
  setup?: (host: Pick<Designer, 'use'>) => Promise<void> | void
  standalone?: boolean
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
  app.config.errorHandler = (error) => {
    props.onError(error)
  }

  try {
    app.mount(container)
  } catch (error) {
    app.unmount()
    throw error
  }

  return () => app.unmount()
}
