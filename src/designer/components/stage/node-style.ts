import type { ElementNode } from '@/core/types'

/** 元素毫米几何 → 页面像素定位样式（选中框 / 成员高亮等覆盖层共用） */
export function nodeBoxStyle(
  node: ElementNode,
  pxPerMm: number,
): Record<string, string> {
  const style: Record<string, string> = {
    height: `${node.height * pxPerMm}px`,
    left: `${node.x * pxPerMm}px`,
    top: `${node.y * pxPerMm}px`,
    width: `${node.width * pxPerMm}px`,
  }
  if (node.rotation) {
    style.transform = `rotate(${node.rotation}deg)`
  }
  return style
}
