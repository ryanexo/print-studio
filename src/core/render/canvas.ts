export type RenderCanvas = HTMLCanvasElement | OffscreenCanvas

export function createRenderCanvas(width = 1, height = 1): RenderCanvas {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    return canvas
  }
  return new OffscreenCanvas(width, height)
}

export function getRenderContext(canvas: RenderCanvas) {
  const context = canvas.getContext('2d') as
    CanvasRenderingContext2D | null | OffscreenCanvasRenderingContext2D
  if (!context) {
    throw new Error('Canvas 2D rendering is unavailable')
  }
  return context
}
