import type { RenderWorkerRequest } from './worker-protocol'

import { handleRenderWorkerRequest } from './worker-handler'

let pending = Promise.resolve()

globalThis.addEventListener(
  'message',
  (event: MessageEvent<RenderWorkerRequest>) => {
    pending = pending.then(async () => {
      const response = await handleRenderWorkerRequest(event.data)
      globalThis.postMessage(response)
    })
  },
)
