import type { PropType } from 'vue'

import { defineComponent, ErrorCodes, onErrorCaptured, shallowRef } from 'vue'

import type { ErrorRuntime } from './core'

/**
 * 错误边界组件：捕获子组件树的渲染错误并汇入错误运行时，渲染降级内容。
 *
 * 子树错误经 `runtime.capture` 汇入，并通过 `fallback` 插槽渲染降级内容
 * （插槽参数为 `error` 与 `reset`）；事件处理器中的错误只汇入运行时，不触发降级内容。
 *
 * @example
 * ```vue
 * <ErrorBoundary :runtime="errors">
 *   <EditorView />
 *   <template #fallback="{ error, reset }">
 *     <button @click="reset">重试</button>
 *   </template>
 * </ErrorBoundary>
 * ```
 */
export const ErrorBoundary = defineComponent({
  name: 'ErrorBoundary',
  props: {
    runtime: {
      required: true,
      type: Object as PropType<ErrorRuntime>,
    },
  },
  setup(props, { slots }) {
    const failure = shallowRef<{ error: unknown }>()

    function reset() {
      failure.value = undefined
    }

    onErrorCaptured((error, _instance, info) => {
      if (
        info !== 'native event handler' &&
        info !== 'component event handler' &&
        info !== String(ErrorCodes.NATIVE_EVENT_HANDLER) &&
        info !== String(ErrorCodes.COMPONENT_EVENT_HANDLER) &&
        info !==
          `https://vuejs.org/error-reference/#runtime-${ErrorCodes.NATIVE_EVENT_HANDLER}` &&
        info !==
          `https://vuejs.org/error-reference/#runtime-${ErrorCodes.COMPONENT_EVENT_HANDLER}`
      ) {
        failure.value = { error }
      }
      void props.runtime.capture(error, { info, source: 'vue.boundary' })

      return false
    })

    return function render() {
      if (failure.value) {
        return slots.fallback?.({ error: failure.value.error, reset }) ?? null
      }

      return slots.default?.()
    }
  },
})
