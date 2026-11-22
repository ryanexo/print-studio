/** 渲染用画布：浏览器环境为 HTMLCanvasElement，其他环境为 OffscreenCanvas。 */
export type RenderCanvas = HTMLCanvasElement | OffscreenCanvas

/** 创建指定尺寸（像素）的渲染画布。 */
export function createRenderCanvas(width = 1, height = 1): RenderCanvas {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    return canvas
  }
  return new OffscreenCanvas(width, height)
}

/** 获取画布的 2D 渲染上下文；不可用时抛错。 */
export function getRenderContext(canvas: RenderCanvas) {
  const context = canvas.getContext('2d') as
    CanvasRenderingContext2D | null | OffscreenCanvasRenderingContext2D
  if (!context) {
    throw new Error('Canvas 2D rendering is unavailable')
  }
  return context
}
