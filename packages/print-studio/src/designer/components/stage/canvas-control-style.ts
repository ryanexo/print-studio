import { PX_PER_MM } from '../../../core/units'

export function canvasControlStyle(
  pxPerMm: number,
  anchor: 'left' | 'right',
  gap = 0,
): Record<string, string> {
  const scale = pxPerMm / PX_PER_MM

  return {
    transform: `scale(${scale}) translateY(calc(-100% - ${gap}px))`,
    transformOrigin: `top ${anchor}`,
  }
}
