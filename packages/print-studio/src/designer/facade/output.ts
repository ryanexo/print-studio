import type {
  HtmlResult,
  PdfResult,
  PreviewOptions,
} from '../../designer-types'
import type {
  HtmlParseOptions,
  PdfParseOptions,
  RenderExecutionOptions,
} from '../../parser'
import type { createDocumentOutput } from '../../runtime/document-output'
import type {
  DefaultPrintOptions,
  PrintRouteOptions,
  PrintTargetId,
  PrintTargetOptions,
  PrintTargetResult,
} from '../../runtime/print-target'
import type { FacadeAccess } from './entities'

/**
 * 创建输出门面：对应 `Designer` 的 `toHTML` / `toPDF` / `export` / `preview` /
 * `print` 域，按打印输入把文档渲染为 HTML、PDF、JSON 或触发打印预览。
 *
 * @param access - 门面访问层。
 */
export function createOutputFacade(access: FacadeAccess) {
  function toHTML(
    input?: Record<string, unknown>,
    options?: HtmlParseOptions,
    execution?: RenderExecutionOptions,
  ) {
    return access.command<Promise<HtmlResult>>(
      'output.html',
      input,
      options,
      execution,
    )
  }

  function toPDF(
    input?: Record<string, unknown>,
    options?: PdfParseOptions,
    execution?: RenderExecutionOptions,
  ) {
    return access.command<Promise<PdfResult>>(
      'output.pdf',
      input,
      options,
      execution,
    )
  }

  /** 经输出命令调用插件声明的打印目标。 */
  function print<T extends PrintTargetId>(
    input: Record<string, unknown> | undefined,
    options: NoInfer<PrintTargetOptions<T>> & { target: T },
  ): Promise<PrintTargetResult<T>>
  function print(
    input?: Record<string, unknown>,
    options?: DefaultPrintOptions,
  ): Promise<unknown>
  function print(input?: Record<string, unknown>, options?: PrintRouteOptions) {
    return access.command<Promise<unknown>>('output.print', input, options)
  }

  return {
    export: {
      html: toHTML,
      json: () => access.command<string>('output.json'),
      pdf: toPDF,
    },
    preview: (input?: Record<string, unknown>, options?: PreviewOptions) =>
      access.command<
        ReturnType<ReturnType<typeof createDocumentOutput>['preview']>
      >('output.preview', input, options),
    print,
    toHTML,
    toPDF,
  }
}
