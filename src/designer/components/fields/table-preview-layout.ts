export const MINIMUM_PREVIEW_COLUMN_WIDTH = 80
const DEFAULT_PREVIEW_COLUMN_WIDTH = 120

/** 每列预留操作空间，其余空间按实际列宽分配；总宽度不依赖最窄列。 */
export function resolveTablePreviewLayout(
  widthsMm: number[],
  viewportWidth: number,
) {
  const width = Math.max(
    280,
    viewportWidth,
    widthsMm.length * DEFAULT_PREVIEW_COLUMN_WIDTH,
  )
  const totalMm = widthsMm.reduce((sum, value) => sum + value, 0)
  const pixelsPerMm =
    (width - widthsMm.length * MINIMUM_PREVIEW_COLUMN_WIDTH) / (totalMm || 1)

  return {
    columnWidths: widthsMm.map((value) => {
      return MINIMUM_PREVIEW_COLUMN_WIDTH + value * pixelsPerMm
    }),
    pixelsPerMm,
    width,
  }
}
