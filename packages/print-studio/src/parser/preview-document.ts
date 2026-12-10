/** 单页显示几何，尺寸与完整 HTML 的纸张一致。 */
export interface PreviewPageSize {
  height: number
  width: number
}

/** 已展开分页的预览：保留页面索引，按需生成页面 HTML。 */
export interface PagedPreview {
  dispose(): void
  frameHtml(body: string, extraStyle?: string): string
  pages: readonly PreviewPageSize[]
  renderPage(index: number, signal?: AbortSignal): Promise<string>
  toHTML(signal?: AbortSignal): Promise<string>
}

/** 不支持按页预览的解析器继续返回完整 HTML。 */
export type PreviewContent = (
  | { html: string; paged?: undefined }
  | { html?: undefined; paged: PagedPreview }
) & { warnings: string[] }
