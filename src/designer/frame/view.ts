import { createApp, h } from 'vue'

import type { PrintDesignerProps } from '../types'

import PrintDesigner from '../print-designer.vue'

export interface DesignerFrameProps extends PrintDesignerProps {
  'onDirty-change'?: (dirty: boolean) => void
  onDispose(): void
  onError(error: unknown): void
  onReady(): void
}

export function mountDesignerView(
  container: HTMLElement,
  props: DesignerFrameProps,
): () => void {
  const app = createApp({
    render() {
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
