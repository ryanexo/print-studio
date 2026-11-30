import type { PDFPage } from 'pdf-lib'

import {
  concatTransformationMatrix,
  drawObject,
  PDFArray,
  PDFDict,
  PDFName,
  PDFNumber,
  PDFStream,
  popGraphicsState,
  pushGraphicsState,
} from 'pdf-lib'

import { PrintPreparationError } from '@/main/core/queue'

const ANNOTATION_HIDDEN_FLAG = 1 << 1
const ANNOTATION_PRINT_FLAG = 1 << 2
const ANNOTATION_NO_ROTATE_FLAG = 1 << 4

/** 仅处理设置了 Print 且未设置 Hidden 的批注。 */
function isPrintable(flags: number): boolean {
  return (
    (flags & ANNOTATION_PRINT_FLAG) !== 0 &&
    (flags & ANNOTATION_HIDDEN_FLAG) === 0
  )
}

/** 读取控件的正常外观。多状态控件按自身的 /AS 选择外观流。 */
function widgetAppearance(widget: PDFDict): PDFStream {
  const appearances = widget.lookupMaybe(PDFName.of('AP'), PDFDict)
  const normal = appearances?.lookup(PDFName.of('N'))
  let appearance = normal
  if (normal instanceof PDFDict) {
    const state = widget.lookupMaybe(PDFName.of('AS'), PDFName)
    appearance = state ? normal.lookup(state) : undefined
  }

  if (
    !(appearance instanceof PDFStream) ||
    appearance.dict.lookup(PDFName.of('Subtype')) !== PDFName.of('Form')
  ) {
    throw new Error('Missing widget appearance form')
  }
  return appearance
}

/** 计算外观边界经过 Form 自身矩阵变换后的轴对齐包围盒。 */
function appearanceBounds(
  appearance: PDFStream,
): ReturnType<PDFArray['asRectangle']> {
  const box = appearance.dict.lookup(PDFName.of('BBox'), PDFArray).asRectangle()
  const matrix = appearance.dict.lookupMaybe(PDFName.of('Matrix'), PDFArray)
  if (!matrix) {
    return box
  }
  if (matrix.size() !== 6) {
    throw new Error('Invalid widget appearance matrix')
  }
  const [a, b, c, d, e, f] = [0, 1, 2, 3, 4, 5].map((index) =>
    matrix.lookup(index, PDFNumber).asNumber(),
  )
  const widthX = a * box.width
  const widthY = b * box.width
  const heightX = c * box.height
  const heightY = d * box.height
  return {
    height: Math.abs(widthY) + Math.abs(heightY),
    width: Math.abs(widthX) + Math.abs(heightX),
    x: a * box.x + c * box.y + e + Math.min(0, widthX) + Math.min(0, heightX),
    y: b * box.x + d * box.y + f + Math.min(0, widthY) + Math.min(0, heightY),
  }
}

/** 避免将当前页的控件资源写入其他页面共用的资源字典。 */
function isolatePageResources(page: PDFPage): void {
  const resources = page.node.Resources()?.clone() ?? page.doc.context.obj({})
  const xObjects = resources.lookupMaybe(PDFName.of('XObject'), PDFDict)
  if (xObjects) {
    resources.set(PDFName.of('XObject'), xObjects.clone())
  }
  page.node.set(PDFName.of('Resources'), resources)
}

/** 将控件现有外观映射到页面上的 /Rect，不重新生成字段外观。 */
function drawWidget(page: PDFPage, widget: PDFDict): void {
  const rectangle = widget.lookup(PDFName.of('Rect'), PDFArray).asRectangle()
  const rect = {
    height: Math.abs(rectangle.height),
    width: Math.abs(rectangle.width),
    x: rectangle.x + Math.min(0, rectangle.width),
    y: rectangle.y + Math.min(0, rectangle.height),
  }
  if (rect.width === 0 || rect.height === 0) {
    return
  }

  const appearance = widgetAppearance(widget)
  const bounds = appearanceBounds(appearance)
  const scaleX = rect.width / bounds.width
  const scaleY = rect.height / bounds.height
  const x = rect.x - bounds.x * scaleX
  const y = rect.y - bounds.y * scaleY
  if (
    ![scaleX, scaleY, x, y].every(Number.isFinite) ||
    scaleX <= 0 ||
    scaleY <= 0
  ) {
    throw new Error('Invalid widget appearance bounds')
  }

  const key = page.node.newXObject(
    'PrintWidget',
    page.doc.context.register(appearance),
  )
  page.pushOperators(
    pushGraphicsState(),
    concatTransformationMatrix(scaleX, 0, 0, scaleY, x, y),
    drawObject(key),
    popGraphicsState(),
  )
}

/** 嵌入页面前仅展平当前页的可打印表单控件，拒绝无法保留的可打印批注。 */
export function preparePrintAnnotations(
  page: PDFPage,
  pageNumber: number,
): void {
  try {
    const annotations = page.node.Annots()
    if (!annotations) {
      return
    }
    let resourcesIsolated = false
    for (let index = 0; index < annotations.size(); index += 1) {
      const annotation = annotations.lookup(index, PDFDict)
      const flags =
        annotation.lookupMaybe(PDFName.of('F'), PDFNumber)?.asNumber() ?? 0
      if (!isPrintable(flags)) {
        continue
      }
      if (annotation.lookup(PDFName.of('Subtype')) !== PDFName.of('Widget')) {
        throw new PrintPreparationError(
          `PDF page ${pageNumber} contains printable annotations; flatten them before printing`,
        )
      }
      if (
        (flags & ANNOTATION_NO_ROTATE_FLAG) !== 0 &&
        page.getRotation().angle % 360 !== 0
      ) {
        throw new Error('Widget appearance does not follow page rotation')
      }
      if (!resourcesIsolated) {
        isolatePageResources(page)
        resourcesIsolated = true
      }
      drawWidget(page, annotation)
    }
  } catch (cause) {
    if (cause instanceof PrintPreparationError) {
      throw cause
    }
    throw new PrintPreparationError(
      `PDF page ${pageNumber} has a printable form field or invalid annotation whose appearance could not be preserved. Flatten the form or export a flattened PDF before printing`,
      { cause },
    )
  }

  // 输出只使用页面内容，避免嵌入时复制交互批注及其关联对象。
  page.node.delete(PDFName.of('Annots'))
}
