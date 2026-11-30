import type { ElementNode } from '../../core/types'

/** 将端点映射为以起点为旋转中心的 CSS 线段。 */
export function lineGeometryStyle(
  node: ElementNode,
  scale: number,
  unit: 'mm' | 'px',
): Record<string, string> {
  const first = node.points?.[0] ?? { x: node.x, y: node.y + node.height / 2 }
  const second = node.points?.[1] ?? {
    x: node.x + node.width,
    y: node.y + node.height / 2,
  }
  const dx = second.x - first.x
  const dy = second.y - first.y

  return {
    left: `${(first.x - node.x) * scale}${unit}`,
    position: 'absolute',
    top: `${(first.y - node.y) * scale}${unit}`,
    transform: `rotate(${Math.atan2(dy, dx)}rad)`,
    transformOrigin: '0 0',
    width: `${Math.hypot(dx, dy) * scale}${unit}`,
  }
}

export function lineBorderStyle(
  color: string,
  dash: unknown,
  width: number,
  unit: 'mm' | 'px',
): Record<string, string> {
  const borderStyle = dash === 'dashed' || dash === 'dotted' ? dash : 'solid'
  return {
    borderTopColor: color,
    borderTopStyle: borderStyle,
    borderTopWidth: `${width}${unit}`,
    boxSizing: 'border-box',
    height: '0',
    position: 'absolute',
    top: `${-width / 2}${unit}`,
    width: '100%',
  }
}
