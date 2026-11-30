import type { Point } from '../../../core/geometry'

export function resolveMenuAnchor(event: MouseEvent): Point {
  const { currentTarget } = event
  if (event.type === 'click' && currentTarget instanceof Element) {
    const rect = currentTarget.getBoundingClientRect()
    return { x: rect.left, y: rect.bottom }
  }

  return { x: event.clientX, y: event.clientY }
}
