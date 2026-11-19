import { watch } from 'vue'

export function guardDocumentUnload(
  host: Window,
  isDirty: () => boolean,
): () => void {
  function preventUnload(event: BeforeUnloadEvent): void {
    event.preventDefault()
    event.returnValue = true
  }

  return watch(
    isDirty,
    (dirty, _, onCleanup) => {
      if (dirty) {
        host.addEventListener('beforeunload', preventUnload)
        onCleanup(() => host.removeEventListener('beforeunload', preventUnload))
      }
    },
    { flush: 'sync', immediate: true },
  )
}
