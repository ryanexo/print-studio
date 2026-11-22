/**
 * jspdf 懒加载：PDF 导入 / 导出在编辑会话中低频出现且非启动必需，
 * 动态引入可将 jspdf 及其压缩依赖（pako 等）移出首屏 chunk，
 * 首次 PDF 操作时才拉取对应异步分块。
 */

/** 动态加载 jspdf 模块，首次 PDF 操作时才拉取对应异步分块。 */
export function loadJspdf(): Promise<typeof import('jspdf')> {
  return import('jspdf')
}
