import { defineStore } from 'pinia'
import { computed, reactive } from 'vue'

import type { ZIndexOptions } from '@/core/z-index'

import { createZIndexState, ZIndexManager } from '@/core/z-index'

export function createZIndexStore() {
  return defineStore('editor-z-index', () => {
    const state = reactive(createZIndexState())
    const manager = new ZIndexManager(state)
    const initialZIndex = computed(() => manager.initialZIndex)
    const currentZIndex = computed(() => manager.currentZIndex)
    const get = computed(() => manager.get.bind(manager))
    const isTop = computed(() => manager.isTop.bind(manager))

    function configure(value: number): void {
      manager.configure(value)
    }

    function nextZIndex(): number {
      return manager.nextZIndex()
    }

    function open(options?: ZIndexOptions): number {
      return manager.open(options)
    }

    function close(id: number): void {
      manager.close(id)
    }

    function bringToFront(id: number): number | undefined {
      return manager.bringToFront(id)
    }

    return {
      bringToFront,
      close,
      configure,
      currentZIndex,
      get,
      initialZIndex,
      isTop,
      nextZIndex,
      open,
      state,
    }
  })()
}
