import { win32 } from 'node:path'

/** 识别 Windows 便携启动器的原始 exe 路径，用于迁移、重新启动和开机自启。 */
export function resolvePortableExecutable(options: {
  executablePath?: string
  isPackaged: boolean
  platform: NodeJS.Platform
}): string | undefined {
  const { executablePath, isPackaged, platform } = options
  if (!isPackaged || platform !== 'win32' || !executablePath) {
    return undefined
  }

  return win32.isAbsolute(executablePath) ? executablePath : undefined
}
