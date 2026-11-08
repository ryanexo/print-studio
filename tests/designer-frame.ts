import { createApp, h } from 'vue'

import type { EditorContext } from '@/designer/context/editor-context'

const container = document.querySelector<HTMLElement>('#designer')
if (!container) {
  throw new Error('Missing designer container')
}
const options = {
  plugins: [
    {
      name: 'test:frame',
      setup(ctx: EditorContext) {
        Object.assign(window, { __designer: ctx })
      },
    },
  ],
}
const parameters = new URLSearchParams(location.search)
const mode = parameters.get('mode')
const entry = parameters.has('lib') ? '/dist/lib/' : '/src/'
let designer: { ready: Promise<void>; unmount(): void }

if (mode === 'vue') {
  const { PrintDesigner }: typeof import('@/vue') = await import(
    /* @vite-ignore */ `${entry}vue.${parameters.has('lib') ? 'js' : 'ts'}`
  )
  let resolveReady: () => void
  const ready = new Promise<void>((resolve) => {
    resolveReady = resolve
  })
  const app = createApp({
    render() {
      return h(PrintDesigner, { ...options, onReady: () => resolveReady() })
    },
  })
  app.mount(container)
  designer = { ready, unmount: () => app.unmount() }
} else {
  const { mountPrintDesigner }: typeof import('@/designer') = await import(
    /* @vite-ignore */ `${entry}designer.${parameters.has('lib') ? 'js' : 'ts'}`
  )
  designer = mountPrintDesigner(container, options)
}

Object.assign(window, { designer })
