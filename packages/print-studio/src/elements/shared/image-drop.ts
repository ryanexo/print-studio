import type { FileDropCapability } from '../../core/element-registry'

import { DesignerException } from '../../core/errors'
import { loadImageElement } from '../../core/render/image'
import { trans } from '../../locales/runtime'

export const imageFileDrop: FileDropCapability = {
  accepts(file) {
    return file.type.startsWith('image/')
  },
  async create({ file, imageLoadTimeoutMs, page, point }) {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = function () {
        resolve(String(reader.result))
      }
      reader.onerror = function () {
        reject(
          new DesignerException(
            trans('designer.pageView.imageReadFailed', { fileName: file.name }),
          ),
        )
      }
      reader.readAsDataURL(file)
    })
    const image = await loadImageElement(dataUrl, undefined, imageLoadTimeoutMs)
    const aspect =
      image.naturalHeight > 0 ? image.naturalWidth / image.naturalHeight : 1
    const width = Math.min(page.width / 2, (page.height - 4) * aspect)
    const height = width / (aspect || 1)
    return {
      height,
      props: { src: dataUrl },
      width,
      x: Math.max(0, point.x - width / 2),
      y: Math.max(0, point.y - height / 2),
    }
  },
}
