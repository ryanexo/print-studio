import { createApp, h, onBeforeUnmount, onMounted, ref } from 'vue'

import type { EditorContext } from '../src/designer/context/editor-context'

const container = document.querySelector<HTMLElement>('#designer')
if (!container) {
  throw new Error('Missing designer container')
}
const parameters = new URLSearchParams(location.search)
const mode = parameters.get('mode')
const entry = parameters.has('release')
  ? '/@sdk-release/index.js'
  : '/@sdk/index.ts'
const {
  attachDesigner,
  createDesigner,
}: typeof import('@printstack/print-studio') = await import(
  /* @vite-ignore */ entry
)
const options = {
  onError: (error: unknown) => console.error(error),
}

if (mode === 'vue-host') {
  const studio = createDesigner({ storage: false })
  let resolveReady: () => void
  let rejectReady: (error: unknown) => void
  const ready = new Promise<void>((resolve, reject) => {
    resolveReady = resolve
    rejectReady = reject
  })
  const app = createApp({
    setup() {
      const host = ref<HTMLDivElement>()
      onMounted(() => {
        if (!host.value) {
          rejectReady(new Error('Missing host mount target'))
          return
        }
        void studio
          .mount({ ...options, el: host.value })
          .then(resolveReady, rejectReady)
      })
      onBeforeUnmount(() => studio.dispose())
      return () => h('div', { ref: host, style: { height: '100%' } })
    },
  })
  app.mount(container)
  Object.assign(window, { designer: { ready, unmount: () => app.unmount() } })
} else {
  const designer = attachDesigner(container, options)
  // Only the test fixture reads the internal bridge to inspect the mounted workspace.
  void designer.ready.then(() => {
    const view = container.querySelector('iframe')?.contentWindow as
      | null
      | (Window & {
          __PRINT_STUDIO_FRAME__?: {
            shared: {
              bindings: {
                getDesignerContext(
                  studio: typeof designer.studio,
                ): EditorContext
              }
            }
          }
        })
    const bindings = view?.__PRINT_STUDIO_FRAME__?.shared.bindings
    if (!bindings) {
      throw new Error('Missing test access to the frame runtime')
    }
    window.__designer = bindings.getDesignerContext(designer.studio)
  })
  Object.assign(window, { designer })
}
