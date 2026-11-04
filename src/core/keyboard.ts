/**
 * 快捷键解析与匹配：把 'Ctrl+Shift+Z' 这类规范化字符串与 KeyboardEvent 互相换算。
 * 命令注册表基于此实现「键盘事件 → 命令」查找；扩展只需声明 shortcut 字符串。
 */

export interface ShortcutCombo {
  alt: boolean
  ctrl: boolean
  /** 归一化后的主键（小写；'+'/'Plus' 归一为 '='，'Esc'→'escape'，'Del'→'delete'） */
  key: string
  shift: boolean
}

/** 归一化按键别名，保证 'Ctrl+=' 与 '+' 键、'Esc' 与 'Escape' 等写法等价 */
export function normalizeKey(key: string): string {
  const lowered = key.trim().toLowerCase()
  if (lowered === '+' || lowered === 'plus') {
    return '='
  }
  if (lowered === 'del') {
    return 'delete'
  }
  if (lowered === 'esc') {
    return 'escape'
  }
  return lowered
}

/** 解析快捷键字符串，如 'Ctrl+Shift+Z' / 'Delete' / 'ArrowUp' */
export function parseShortcut(shortcut: string): ShortcutCombo {
  const parts = shortcut
    .split('+')
    .map((part) => part.trim())
    .filter(Boolean)
  const key = normalizeKey(parts.pop() ?? '')
  const combo: ShortcutCombo = { alt: false, ctrl: false, key, shift: false }
  for (const part of parts) {
    const lowered = part.toLowerCase()
    if (
      lowered === 'ctrl' ||
      lowered === 'cmd' ||
      lowered === 'meta' ||
      lowered === 'mod'
    ) {
      combo.ctrl = true
    } else if (lowered === 'shift') {
      combo.shift = true
    } else if (lowered === 'alt' || lowered === 'option') {
      combo.alt = true
    }
  }
  return combo
}

const MODIFIER_KEYS = new Set([
  'alt',
  'command',
  'control',
  'ctrl',
  'meta',
  'shift',
])

/**
 * 键盘事件是否匹配快捷键字符串。
 * Ctrl 与 Cmd 等价（跨平台）；主键经 normalizeKey 归一后比较。
 */
export function matchesShortcut(
  event: KeyboardEvent,
  shortcut: string,
): boolean {
  const combo = parseShortcut(shortcut)
  const eventKey = normalizeKey(event.key)
  if (MODIFIER_KEYS.has(eventKey)) {
    return false
  }
  const ctrl = event.ctrlKey || event.metaKey
  if (
    combo.ctrl !== ctrl ||
    combo.shift !== event.shiftKey ||
    combo.alt !== event.altKey
  ) {
    return false
  }
  return combo.key === eventKey
}
