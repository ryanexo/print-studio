import type { InspectorSection } from '@/core/types'
/**
 * 图片元素：src 支持 dataURL（推荐，可离线打印）或任意 URL。
 * PDF 端由解析器把 URL 转 dataURL（受 CORS 限制，失败时绘制占位）。
 */

import { defineElement } from '@/core/element-registry'
import { imageToDataUrl, loadImageElement } from '@/core/render/image'
import { trans } from '@/locales/runtime'

import { imageFileDrop } from '../shared/image-drop'

const inspectorSections: InspectorSection[] = [
  {
    fields: [
      {
        bindable: true,
        key: 'src',
        get label() {
          return trans('elements.imageElement.sourceLabel')
        },
        type: 'image',
      },
      {
        key: 'fit',
        get label() {
          return trans('elements.imageElement.fitLabel')
        },
        options: [
          {
            get label() {
              return trans('elements.imageElement.containOption')
            },
            value: 'contain',
          },
          {
            get label() {
              return trans('elements.imageElement.coverOption')
            },
            value: 'cover',
          },
          {
            get label() {
              return trans('elements.imageElement.stretchOption')
            },
            value: 'fill',
          },
        ],
        type: 'select',
      },
    ],
    get title() {
      return trans('elements.imageElement.imageSection')
    },
  },
]

/**
 * 图片元素定义（type `image`）：src 支持 dataURL 或 URL，fit 控制
 * contain / cover / fill 缩放方式；声明文件拖放创建能力（fileDrop），
 * PDF 端图片加载失败时绘制占位矩形。
 */
export const imageElement = defineElement({
  createProps: () => {
    return {
      fit: 'contain',
      src: '',
    }
  },
  defaultSize: { height: 50, width: 50 },
  fileDrop: imageFileDrop,
  icon: 'image',
  inspectorSections,
  get label() {
    return trans('elements.imageElement.imageSection')
  },
  order: 50,
  shortcut: 'i',
  toHtml(ctx) {
    const src = typeof ctx.props.src === 'string' ? ctx.props.src : ''
    const fit = typeof ctx.props.fit === 'string' ? ctx.props.fit : 'contain'
    const escaped = src
      .replaceAll('&', '&amp;')
      .replaceAll('"', '&quot;')
      .replaceAll('<', '&lt;')
    return `<img src="${escaped}" style="width:100%;height:100%;display:block;object-fit:${fit}" />`
  },
  toolOptions: ['src', 'fit'],
  async toPdf(ctx) {
    const src = typeof ctx.props.src === 'string' ? ctx.props.src : ''
    const fit = typeof ctx.props.fit === 'string' ? ctx.props.fit : 'contain'
    const dataUrl = await imageToDataUrl(
      src,
      ctx.signal,
      ctx.imageLoadTimeoutMs,
    )
    if (!dataUrl) {
      ctx.draw.rect(ctx.node.x, ctx.node.y, ctx.node.width, ctx.node.height, {
        fill: '#f3f3f3',
        stroke: '#999999',
        strokeWidthMm: 0.2,
      })
      return
    }
    // fill（拉伸）直接铺满；contain/cover 通过绘制前裁剪实现
    if (fit === 'fill') {
      ctx.draw.image(
        dataUrl,
        null,
        ctx.node.x,
        ctx.node.y,
        ctx.node.width,
        ctx.node.height,
      )
      return
    }
    const image = await decode(dataUrl, ctx.signal, ctx.imageLoadTimeoutMs)
    if (!image) {
      ctx.draw.image(
        dataUrl,
        null,
        ctx.node.x,
        ctx.node.y,
        ctx.node.width,
        ctx.node.height,
      )
      return
    }
    const scale =
      fit === 'cover'
        ? Math.max(ctx.node.width / image.width, ctx.node.height / image.height)
        : Math.min(ctx.node.width / image.width, ctx.node.height / image.height)
    const drawWidth = image.width * scale
    const drawHeight = image.height * scale
    const offsetX = (ctx.node.width - drawWidth) / 2
    const offsetY = (ctx.node.height - drawHeight) / 2
    if (fit === 'cover') {
      // 超出部分用 jsPDF 内置裁剪矩形裁掉
      ctx.pdf.saveGraphicsState()
      ctx.pdf.rect(ctx.node.x, ctx.node.y, ctx.node.width, ctx.node.height)
      ctx.pdf.clip()
      ctx.draw.image(
        dataUrl,
        null,
        ctx.node.x + offsetX,
        ctx.node.y + offsetY,
        drawWidth,
        drawHeight,
      )
      ctx.pdf.restoreGraphicsState()
      return
    }
    ctx.draw.image(
      dataUrl,
      null,
      ctx.node.x + offsetX,
      ctx.node.y + offsetY,
      drawWidth,
      drawHeight,
    )
  },
  type: 'image',
  worker: { canExpand: () => true, html: true },
})

/** 加载 dataURL 图片并返回自然尺寸（px）；加载失败返回 null。 */
async function decode(
  dataUrl: string,
  signal?: AbortSignal,
  imageLoadTimeoutMs?: number,
): Promise<null | { height: number; width: number }> {
  try {
    const image = await loadImageElement(dataUrl, signal, imageLoadTimeoutMs)
    return { height: image.naturalHeight, width: image.naturalWidth }
  } catch {
    signal?.throwIfAborted()
    return null
  }
}
