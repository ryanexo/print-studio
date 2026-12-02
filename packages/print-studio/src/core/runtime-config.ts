import type { PrintFont } from './render/fonts'

/** 单张图片加载与解码的默认等待上限（毫秒）。 */
export const DEFAULT_IMAGE_LOAD_TIMEOUT_MS = 15_000

/** 渲染运行时的最终配置（经 {@link createRuntimeConfig} 解析与校验）。 */
export interface RuntimeConfig {
  /** 渲染与资源加载相关配置。 */
  rendering: {
    /** 渲染可用的自定义字体列表。 */
    fonts?: PrintFont[]
    /** 单张图片加载与解码的等待上限（毫秒）。 */
    imageLoadTimeoutMs: number
    /** 是否在 Web Worker 中执行渲染。 */
    worker: boolean
    /** Worker 执行的超时上限（毫秒）。 */
    workerTimeoutMs: number
  }
}

/** 渲染运行时的配置项，缺省字段由 {@link createRuntimeConfig} 以默认值补全。 */
export interface RuntimeConfigOptions {
  /** 渲染与资源加载相关配置（缺省项自动回退默认值）。 */
  rendering?: Partial<RuntimeConfig['rendering']>
}

/** 合并默认值并校验配置：超时必须为正有限数值、字体必须声明 `family` 与 `url`，非法时抛 `Error`。 */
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
