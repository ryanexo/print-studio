import type { PropType } from 'vue'

import { defineComponent, ErrorCodes, onErrorCaptured, shallowRef } from 'vue'

import type { ErrorRuntime } from './core'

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
