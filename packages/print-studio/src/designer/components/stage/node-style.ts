import type { Rect } from '../../../core/geometry'

/** 元素毫米几何 → 页面像素定位样式（选中框 / 成员高亮等覆盖层共用） */
export function nodeBoxStyle(
  node: Rect & { rotation?: number },
  pxPerMm: number,
): Record<string, string> {
  const style: Record<string, string> = {
    height: `${node.height * pxPerMm}px`,
    left: '0px',
    top: '0px',
    transform: `translate3d(${node.x * pxPerMm}px, ${node.y * pxPerMm}px, 0)`,
    width: `${node.width * pxPerMm}px`,
  }
  if (node.rotation) {
    style.transform += ` rotate(${node.rotation}deg)`
  }
  return style
}
