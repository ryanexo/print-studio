import { createPrintStudio } from '@printstack/print-studio'

export async function openDesigner(container: HTMLElement) {
  const studio = createPrintStudio({ storage: false })

  try {
    await studio.mount({
      el: container,
      onDirtyChange(dirty) {
        console.log('未保存：', dirty)
      },
      onError(error) {
        console.error('设计器错误', error)
      },
    })
  } catch (error) {
    studio.dispose()
    throw error
  }

  function renderState() {
    const state = studio.state.getSnapshot()
    console.log(state.activePageId, state.canUndo, state.dirty)
  }

  const offState = studio.state.subscribe(renderState)
  renderState()
  studio.document.rename('订单模板')

  return {
    close() {
      offState()
      studio.unmount()
    },
    studio,
  }
}
