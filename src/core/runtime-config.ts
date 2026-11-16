import type { PrintFont } from './render/fonts'

/** 单张图片加载与解码的默认等待上限（毫秒）。 */
export const DEFAULT_IMAGE_LOAD_TIMEOUT_MS = 15_000

export interface RuntimeConfig {
  rendering: {
    fonts?: PrintFont[]
    /** 单张图片加载与解码的等待上限（毫秒）。 */
    imageLoadTimeoutMs: number
    worker: boolean
    workerTimeoutMs: number
  }
}

export interface RuntimeConfigOptions {
  rendering?: Partial<RuntimeConfig['rendering']>
}

export function createRuntimeConfig(
  options: RuntimeConfigOptions = {},
): RuntimeConfig {
  const config: RuntimeConfig = {
    rendering: {
      imageLoadTimeoutMs: DEFAULT_IMAGE_LOAD_TIMEOUT_MS,
      worker: false,
      workerTimeoutMs: 60000,
      ...options.rendering,
    },
  }

  if (
    typeof config.rendering.worker !== 'boolean' ||
    !Number.isFinite(config.rendering.workerTimeoutMs) ||
    config.rendering.workerTimeoutMs <= 0 ||
    !Number.isFinite(config.rendering.imageLoadTimeoutMs) ||
    config.rendering.imageLoadTimeoutMs <= 0
  ) {
    throw new Error('Invalid rendering configuration')
  }

  if (config.rendering.fonts) {
    for (const font of config.rendering.fonts) {
      if (!font.family?.trim() || !font.url?.trim()) {
        throw new Error('Font family and URL are required')
      }
    }
    config.rendering.fonts = config.rendering.fonts.map((font) => {
      return { ...font }
    })
  }

  return config
}
