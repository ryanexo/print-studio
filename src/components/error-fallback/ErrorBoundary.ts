import type { PropType } from 'vue'

import { defineComponent, onErrorCaptured, shallowRef } from 'vue'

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

    onErrorCaptured(function capture(error, _instance, info) {
      failure.value = { error }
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
