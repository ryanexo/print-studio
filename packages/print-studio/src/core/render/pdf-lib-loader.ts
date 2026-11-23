/** 动态加载 PDF 绘制库。 */
export function loadPdfLib(): Promise<typeof import('pdf-lib')> {
  return import('pdf-lib')
}
