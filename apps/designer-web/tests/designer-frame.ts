import type { EditorContext } from '@printstack/print-studio/vue'

import { createApp, h } from 'vue'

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
const entry = parameters.has('release') ? '/dist/print-studio/' : '/@sdk/'
let designer: { ready: Promise<void>; unmount(): void }

if (mode === 'vue') {
  const { PrintDesigner }: typeof import('@printstack/print-studio/vue') =
    await import(
      /* @vite-ignore */ `${entry}vue.${parameters.has('release') ? 'js' : 'ts'}`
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
  const { attachDesigner }: typeof import('@printstack/print-studio/designer') =
    await import(
      /* @vite-ignore */ `${entry}designer.${parameters.has('release') ? 'js' : 'ts'}`
    )
  designer = attachDesigner(container, options)
}

Object.assign(window, { designer })
