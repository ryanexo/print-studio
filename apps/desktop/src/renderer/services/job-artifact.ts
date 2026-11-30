import type { HtmlPrintArtifact } from '../../shared/contracts'

/** 渲染产物中的 HTML 版面或 PDF 数据。 */
export type JobArtifact =
  | { artifact: HtmlPrintArtifact; format: 'html' }
  | { bytes: Uint8Array; format: 'pdf' }

/** 校验保存的 HTML 版面及预览所需的纸张信息。 */
function isHtmlArtifact(value: unknown): value is HtmlPrintArtifact {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  if (
    !('format' in value) ||
    value.format !== 'html' ||
    !('html' in value) ||
    typeof value.html !== 'string' ||
    !value.html.trim() ||
    !('pages' in value) ||
    typeof value.pages !== 'number' ||
    !Number.isSafeInteger(value.pages) ||
    value.pages < 1 ||
    ('grayscale' in value && typeof value.grayscale !== 'boolean') ||
    !('sheet' in value)
  ) {
    return false
  }
  const { sheet } = value
  return (
    typeof sheet === 'object' &&
    sheet !== null &&
    'width' in sheet &&
    typeof sheet.width === 'number' &&
    Number.isFinite(sheet.width) &&
    sheet.width > 0 &&
    'height' in sheet &&
    typeof sheet.height === 'number' &&
    Number.isFinite(sheet.height) &&
    sheet.height > 0
  )
}

/** 解码任务保存的 HTML 或 PDF 产物，拒绝不可识别的内容。 */
export function decodeJobArtifact(content: string): JobArtifact {
  const binary = atob(content)
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0))
  if (binary.startsWith('{')) {
    const artifact: unknown = JSON.parse(new TextDecoder().decode(bytes))
    if (!isHtmlArtifact(artifact)) {
      throw new Error('Invalid HTML print artifact')
    }
    return { artifact, format: 'html' }
  }
  if (!binary.slice(0, 1024).includes('%PDF-')) {
    throw new Error('Invalid PDF print artifact')
  }
  return { bytes, format: 'pdf' }
}
