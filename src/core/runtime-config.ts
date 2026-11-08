import type { PrintFont } from './render/fonts'

export interface RuntimeConfig {
  rendering: {
    fonts?: PrintFont[]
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
      worker: false,
      workerTimeoutMs: 60000,
      ...options.rendering,
    },
  }

  if (
    typeof config.rendering.worker !== 'boolean' ||
    !Number.isFinite(config.rendering.workerTimeoutMs) ||
    config.rendering.workerTimeoutMs <= 0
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
