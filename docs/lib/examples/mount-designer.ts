import { mountPrintDesigner } from 'print-studio/designer'
import 'print-studio/style.css'

export async function openDesigner(container: HTMLElement) {
  const mounted = mountPrintDesigner(container, {
    storage: false,
    onDirtyChange(dirty) {
      console.log('未保存：', dirty)
    },
    onError(error) {
      console.error('设计器错误', error)
    },
  })

  try {
    await mounted.ready
  } catch (error) {
    mounted.unmount()
    throw error
  }

  function renderState() {
    const state = mounted.studio.state.getSnapshot()
    console.log(state.activePageId, state.canUndo, state.dirty)
  }

  const offState = mounted.studio.state.subscribe(renderState)
  renderState()
  mounted.studio.document.rename('订单模板')

  return {
    studio: mounted.studio,
    close() {
      offState()
      mounted.unmount()
    },
  }
}
