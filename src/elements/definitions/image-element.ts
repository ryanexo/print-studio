/**
 * 图片元素：src 支持 dataURL（推荐，可离线打印）或任意 URL。
 * PDF 端由解析器把 URL 转 dataURL（受 CORS 限制，失败时绘制占位）。
 */

import { defineElement } from '@/core/element-registry'
import { imageToDataUrl } from '@/core/render/image'
import type { InspectorSection } from '@/core/types'
import ImagePreview from '../previews/image-preview.vue'

const inspectorSections: InspectorSection[] = [
  {
    title: '图片',
    fields: [
      { key: 'src', label: '图片来源', type: 'image', bindable: true },
      {
        key: 'fit',
        label: '填充方式',
        type: 'select',
        options: [
          { label: '等比包含', value: 'contain' },
          { label: '等比覆盖', value: 'cover' },
          { label: '拉伸填满', value: 'fill' },
        ],
      },
    ],
  },
]

export const imageElement = defineElement({
  type: 'image',
  label: '图片',
  icon: 'image',
  order: 50,
  shortcut: 'i',
  defaultSize: { width: 50, height: 50 },
  createProps: () => ({
    src: '',
    fit: 'contain',
  }),
  inspectorSections,
  previewComponent: ImagePreview,
  toHtml(ctx) {
    const src = typeof ctx.props.src === 'string' ? ctx.props.src : ''
    const fit = typeof ctx.props.fit === 'string' ? ctx.props.fit : 'contain'
    const escaped = src.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')
    return `<img src="${escaped}" style="width:100%;height:100%;display:block;object-fit:${fit}" />`
  },
  async toPdf(ctx) {
    const src = typeof ctx.props.src === 'string' ? ctx.props.src : ''
    const fit = typeof ctx.props.fit === 'string' ? ctx.props.fit : 'contain'
    const dataUrl = await imageToDataUrl(src)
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
      ctx.draw.image(dataUrl, null, ctx.node.x, ctx.node.y, ctx.node.width, ctx.node.height)
      return
    }
    const image = await decode(dataUrl)
    if (!image) {
      ctx.draw.image(dataUrl, null, ctx.node.x, ctx.node.y, ctx.node.width, ctx.node.height)
      return
    }
    const scale = fit === 'cover'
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
      ctx.draw.image(dataUrl, null, ctx.node.x + offsetX, ctx.node.y + offsetY, drawWidth, drawHeight)
      ctx.pdf.restoreGraphicsState()
      return
    }
    ctx.draw.image(dataUrl, null, ctx.node.x + offsetX, ctx.node.y + offsetY, drawWidth, drawHeight)
  },
})

function decode(dataUrl: string): Promise<{ width: number, height: number } | null> {
  return new Promise((resolve) => {
    const image = new Image()
    image.onload = () => {
      resolve({ width: image.naturalWidth, height: image.naturalHeight })
    }
    image.onerror = () => {
      resolve(null)
    }
    image.src = dataUrl
  })
}
