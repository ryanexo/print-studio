import { createErrorRuntime } from '@printstack/print-studio'
import { isCancel } from 'axios'
import { ref } from 'vue'

/**
 * 应用级错误提示文案，绑定到界面错误横幅。
 */
export const errorMessage = ref('')

/**
 * 应用级错误运行时单例：设计器、打印器与全局错误捕获共用同一出口。
 */
export const errorRuntime = createErrorRuntime({
  report(event) {
    if (
      event.error instanceof DOMException &&
      event.error.name === 'AbortError'
    ) {
      return
    }
    if (isCancel(event.error)) {
      return
    }
    errorMessage.value =
      event.error instanceof Error ? event.error.message : String(event.error)
  },
})
