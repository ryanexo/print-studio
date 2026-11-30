import type { Point } from '../../core/geometry'
import type { PageNode } from '../../core/types'
import type { EditorContext } from '../context/editor-context'

export async function importElementFile(
  ctx: EditorContext,
  file: File,
  page: PageNode,
  point: Point,
): Promise<void> {
  const definition = ctx.elements.list().find((candidate) => {
    return candidate.fileDrop?.accepts(file)
  })
  if (!definition?.fileDrop) {
    return
  }
  const store = ctx.store()
  const document = store.document.data
  const patch = await definition.fileDrop.create({
    file,
    imageLoadTimeoutMs: store.config.data.rendering.imageLoadTimeoutMs,
    page,
    point,
  })
  // 目标容器：文档页面或页面模板容器（模板编辑态拖入图片落到模板上）
  const containerExists =
    store.page.has(page.id) || store.template.isContainer(page.id)
  if (
    store.document.data !== document ||
    !containerExists ||
    ctx.elements.get(definition.type) !== definition
  ) {
    return
  }
  store.element.add(
    definition.type,
    {
      ...patch,
      props: { ...definition.createProps(), ...patch.props },
    },
    page.id,
  )
}
