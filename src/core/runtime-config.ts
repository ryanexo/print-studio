export interface RuntimeConfig {
  rendering: {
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

  return config
}
