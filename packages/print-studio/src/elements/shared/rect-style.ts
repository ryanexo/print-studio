import type { ShapeProps } from './shape-props'

import { isNoColor } from '../../core/render/color'

export interface RectStyleProps extends ShapeProps {
  radius?: number
}

/** 描边位于边界内；scale 为每毫米对应的 CSS 长度单位数。 */
export function rectStyle(
  props: RectStyleProps,
  scale: number,
  unit: 'mm' | 'px',
): Record<string, string> {
  const width = isNoColor(props.stroke)
    ? 0
    : Math.max(0, props.strokeWidth ?? 0)
  const radius = Math.max(0, props.radius ?? 0)
  const borderStyle =
    props.dash === 'dashed' || props.dash === 'dotted' ? props.dash : 'solid'

  return {
    background: isNoColor(props.fill) ? 'transparent' : props.fill,
    borderColor: isNoColor(props.stroke) ? 'transparent' : props.stroke,
    borderRadius: `${(radius > 0 ? radius + width / 2 : 0) * scale}${unit}`,
    borderStyle,
    borderWidth: `${width * scale}${unit}`,
    boxSizing: 'border-box',
    height: '100%',
    width: '100%',
  }
}
