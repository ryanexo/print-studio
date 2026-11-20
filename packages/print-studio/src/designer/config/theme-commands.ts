import type { ThemeMode } from '@/designer/stores/types'

export function themeCommandId(mode: ThemeMode): `view.theme.${ThemeMode}` {
  return `view.theme.${mode}`
}

export const THEME_COMMANDS = [
  { icon: 'sunny', mode: 'light' },
  { icon: 'moon', mode: 'dark' },
  { icon: 'desktop', mode: 'system' },
] as const satisfies readonly { icon: string; mode: ThemeMode }[]
