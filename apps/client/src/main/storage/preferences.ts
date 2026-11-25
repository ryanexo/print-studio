import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

import type { DesktopThemeMode } from '@/shared/preferences'

import { isDesktopThemeMode } from '@/shared/preferences'

/** 读取并原子保存桌面用户偏好。 */
export function createPreferenceStore(path: string) {
  return {
    load(): DesktopThemeMode | undefined {
      let value: unknown
      try {
        value = JSON.parse(readFileSync(path, 'utf8'))
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
          return undefined
        }
        throw error
      }
      if (
        typeof value !== 'object' ||
        value === null ||
        !('theme' in value) ||
        !isDesktopThemeMode(value.theme)
      ) {
        throw new Error('Invalid desktop preferences')
      }
      return value.theme
    },
    save(theme: DesktopThemeMode): void {
      mkdirSync(dirname(path), { recursive: true })
      const temporary = `${path}.tmp`
      writeFileSync(temporary, JSON.stringify({ theme }, null, 2), {
        mode: 0o600,
      })
      renameSync(temporary, path)
    },
  }
}
