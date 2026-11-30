import type { RenderProgress } from '../../core/render/render-task'
import type {
  RenderWorkerContinue,
  RenderWorkerRequest,
} from './worker-protocol'

import { handleRenderWorkerRequest } from './worker-handler'

let pending = Promise.resolve()
let nextCheckpoint = 0
const continuations = new Map<number, () => void>()

globalThis.addEventListener(
  'message',
  (event: MessageEvent<RenderWorkerContinue | RenderWorkerRequest>) => {
    const request = event.data
    if ('resume' in request) {
      continuations.get(request.resume)?.()
      continuations.delete(request.resume)
      return
    }
    pending = pending.then(async () => {
      let progress: RenderProgress | undefined
      const response = await handleRenderWorkerRequest(request, {
        onProgress(value) {
          progress = value
        },
        waitIfPaused() {
          return new Promise<void>((resolve) => {
            const checkpoint = ++nextCheckpoint
            continuations.set(checkpoint, resolve)
            globalThis.postMessage({ checkpoint, id: request.id, progress })
          })
        },
      })
      globalThis.postMessage(response)
    })
  },
)
