import { computed, nextTick, onUnmounted } from 'vue'
import { usePrintStudio } from 'print-studio/vue'

export function useWorkspaceEvents() {
  const studio = usePrintStudio({ storage: false })
  const dirty = computed(() => studio.document.dirty)
  const canUndo = computed(() => studio.history.canUndo)
  const canRedo = computed(() => studio.history.canRedo)

  console.log('初始文档：', studio.document.data)

  const offDocument = studio.events.on('document:changed', () => {
    console.log('当前文档：', studio.document.data)
  })
  const offHistory = studio.events.on('history:changed', (state) => {
    console.log('撤销 / 重做：', state)
  })
  const offCommit = studio.events.on('history:pushed', (state) => {
    console.log('历史提交：', state)
  })
  const offFirstPage = studio.events.on('page:added', ({ pageId }) => {
    offFirstPage()
    console.log('首次新增页面：', pageId)
  })

  async function traceChanges() {
    const off = studio.events.on('*', (type, payload) => {
      console.log(type, payload)
    })

    try {
      studio.page.create({ name: '事件演示' })
      await nextTick()
    } finally {
      off()
    }
  }

  onUnmounted(() => {
    offDocument()
    offHistory()
    offCommit()
    offFirstPage()
  })

  return { studio, dirty, canUndo, canRedo, traceChanges }
}
