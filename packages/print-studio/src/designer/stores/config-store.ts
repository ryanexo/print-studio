import { defineStore } from 'pinia'
import { ref } from 'vue'

import type { RuntimeConfigOptions } from '../../core/runtime-config'

import { createRuntimeConfig } from '../../core/runtime-config'

/**
 * 运行时配置 store：渲染配置（图片加载超时、自定义字体）的唯一来源。
 *
 * - `data`：当前生效的运行时配置（经 `createRuntimeConfig` 校验）；
 * - `configure(options)`：合并渲染配置；
 * - `reset()`：恢复内置默认配置。
 *
 * 通过 `store.config.*` 命名空间访问。
 *
 * @example
 * ```ts
 * store.config.configure({ rendering: { imageLoadTimeoutMs: 10_000 } })
 * ```
 */
export function createConfigStore() {
  return defineStore('editor-config', () => {
    const data = ref(createRuntimeConfig())

    /** 合并渲染配置：给定字段覆盖当前值，其余字段保持不变。 */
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
