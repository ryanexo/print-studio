import { defineStore } from 'pinia'
import { ref } from 'vue'

import type { RuntimeConfigOptions } from '@/core/runtime-config'

import { createRuntimeConfig } from '@/core/runtime-config'

export function createConfigStore() {
  return defineStore('editor-config', () => {
    const data = ref(createRuntimeConfig())

    function configure(options: RuntimeConfigOptions): void {
      data.value = createRuntimeConfig({
        rendering: { ...data.value.rendering, ...options.rendering },
      })
    }

    function reset(): void {
      data.value = createRuntimeConfig()
    }

    return { configure, data, reset }
  })()
}
