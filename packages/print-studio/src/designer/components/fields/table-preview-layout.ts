export const MINIMUM_PREVIEW_COLUMN_WIDTH = 80
const DEFAULT_PREVIEW_COLUMN_WIDTH = 120

/** 每列预留操作空间，其余空间按实际列宽分配；总宽度不依赖最窄列。 */
export function resolveTablePreviewLayout(widthsMm: readonly number[]) {
  const totalMm = widthsMm.reduce((sum, value) => sum + value, 0) || 1
  const reservedWidth = widthsMm.length * MINIMUM_PREVIEW_COLUMN_WIDTH
  return {
    columnRatios: widthsMm.map((value) => value / totalMm),
    minimumWidth: Math.max(280, widthsMm.length * DEFAULT_PREVIEW_COLUMN_WIDTH),
    pixelsPerMm(renderedWidth: number) {
      return (renderedWidth - reservedWidth) / totalMm
    },
    reservedWidth,
  }
}
