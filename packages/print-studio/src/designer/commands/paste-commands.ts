import type { Point } from '@/core/geometry'
import type { EditorContext } from '@/designer/context/editor-context'

import { trans } from '@/locales/runtime'

import type { CommandDefinition, CommandMenuEntry } from './types'

const variants = [
  {
    id: 'edit.pasteInPlace',
    position: 'in-place',
    shortcut: 'Ctrl+Shift+V',
    title: 'pasteInPlaceTitle',
  },
  {
    id: 'edit.pasteAtCursor',
    position: 'cursor',
    shortcut: 'Ctrl+Alt+V',
    title: 'pasteAtCursorTitle',
  },
  {
    id: 'edit.pasteSamePagePosition',
    position: 'same-page-position',
    title: 'pasteSamePagePositionTitle',
  },
] as const

/**
 * 构造右键菜单的粘贴条目清单：默认粘贴 + 全部粘贴变体。
 * 「粘贴到光标位置」条目携带光标坐标作为命令实参。
 */
export function pasteMenuEntries(
  cursor: Point,
): ((CommandMenuEntry & { id: string }) | string)[] {
  return [
    'edit.paste',
    ...variants.map(({ id, position }) => {
      if (position === 'cursor') {
        return { args: [cursor], id }
      }

      return id
    }),
  ]
}

function isPoint(value: unknown): value is Point {
  return (
    typeof value === 'object' &&
    value !== null &&
    'x' in value &&
    typeof value.x === 'number' &&
    Number.isFinite(value.x) &&
    'y' in value &&
    typeof value.y === 'number' &&
    Number.isFinite(value.y)
  )
}

/**
 * 执行粘贴：按位置变体转发到剪贴板 store 的 `paste`。
 *
 * @param position - 粘贴位置变体（'in-place' / 'cursor' / 'same-page-position' /
 *   'viewport'）；缺省走默认粘贴行为。
 * @param cursor - position 为 'cursor' 时的光标坐标。
 */
export function runPaste(
  ctx: EditorContext,
  position?: unknown,
  cursor?: unknown,
): void {
  if (
    position === 'in-place' ||
    position === 'cursor' ||
    position === 'same-page-position' ||
    position === 'viewport'
  ) {
    ctx.store().clipboard.paste(position, isPoint(cursor) ? cursor : undefined)
    return
  }

  ctx.store().clipboard.paste()
}

/** 创建粘贴变体命令（原位 / 光标位置 / 同页同位置），归入编辑菜单分组。 */
export function createPasteVariantCommands(
  ctx: EditorContext,
): CommandDefinition[] {
  return variants.map(({ id, position, title, ...options }, index) => {
    return {
      ...options,
      enabled: () => !ctx.store().clipboard.isEmpty,
      group: 'edit',
      icon: 'paste',
      id,
      order: 12.1 + index / 10,
      run: (context, cursor) => runPaste(context, position, cursor),
      get title() {
        return trans(`designer.builtins.${title}`)
      },
    }
  })
}
