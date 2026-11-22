import { createDesigner } from '@/create-designer'

import type { MountDesignerOptions, MountedDesigner } from './types'

import { mountDesignerHost } from './mount-designer-host'
import { createPresetDocument } from './presets'

/**
 * 创建设计器并把可视化界面挂载到指定容器。
 *
 * @param container - 挂载容器元素，需要有明确高度。
 * @param options - 设计器与视图配置；传入 `studio` 时复用已有门面，
 * 否则按其余选项创建新实例（含 `presets` 预置项）。
 * @returns 已挂载的设计器句柄；`ready` 就绪后即可编辑。
 * @throws 同一容器重复挂载或挂载失败时抛出错误；自建实例会随之释放。
 *
 * @example
 * ```ts
 * import { attachDesigner } from '@printstack/print-studio/designer'
 *
 * const mounted = attachDesigner(document.getElementById('designer')!, {
 *   onError: (error) => console.error(error),
 * })
 * await mounted.ready
 * ```
 */
export function attachDesigner(
  container: HTMLElement,
  options: MountDesignerOptions = {},
): MountedDesigner {
  if (options.studio) {
    return mountDesignerHost(options.studio, container, options)
  }

  const studio = createDesigner({
    ...options,
    createDocument:
      options.createDocument ??
      (options.presets
        ? () => createPresetDocument(options.presets)
        : undefined),
  })
  try {
    return mountDesignerHost(studio, container, options, studio.dispose)
  } catch (error) {
    studio.dispose()
    throw error
  }
}
