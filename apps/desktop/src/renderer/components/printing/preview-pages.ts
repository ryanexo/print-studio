import { trans } from '../../locales/runtime'

/** 将整数页码限制在预览范围内；空白和非整数输入不触发翻页。 */
export function resolvePreviewPage(
  value: number | string,
  pages: number,
): number | undefined {
  if (typeof value === 'string' && !value.trim()) {
    return undefined
  }
  const page = Number(value)
  if (Number.isSafeInteger(page) && pages > 0) {
    return Math.max(1, Math.min(pages, page))
  }
}

/** 为分页导航与预览内容生成当前页的无障碍文案。 */
export function previewPageLabel(page: number, pages: number): string {
  return trans('client.printPreview.page', {
    page: String(page),
    total: String(pages),
  })
}
