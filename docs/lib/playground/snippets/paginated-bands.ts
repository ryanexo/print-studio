import { defineElement, DesignerException } from '@printstack/print-studio/core'

function readCount(value: unknown, fallback: number, maximum: number) {
  const count = Number(value)
  if (!Number.isFinite(count)) {
    return fallback
  }
  return Math.min(maximum, Math.max(1, Math.floor(count)))
}

function bandColor(props: Record<string, unknown>) {
  return props.tone === 'green' ? '#167349' : '#164b85'
}

export const paginatedBands = defineElement({
  type: 'business-bands',
  label: '分页色带',
  icon: 'rect',
  order: 110,
  defaultSize: { width: 60, height: 80 },
  createProps() {
    return { rows: 12, rowHeight: 10, tone: 'blue' }
  },
  inspectorSections: [
    {
      title: '色带内容',
      fields: [
        {
          key: 'rows',
          label: '色带数量',
          type: 'number',
          min: 1,
          max: 100,
          step: 1,
        },
        {
          key: 'rowHeight',
          label: '每条高度',
          type: 'number',
          min: 1,
          max: 30,
          unit: 'mm',
        },
        {
          key: 'tone',
          label: '配色',
          type: 'select',
          options: [
            { label: '蓝色', value: 'blue' },
            { label: '绿色', value: 'green' },
          ],
        },
      ],
    },
  ],
  paginate(ctx) {
    let remaining = readCount(ctx.props.rows, 12, 100)
    const rowHeight = readCount(ctx.props.rowHeight, 10, 30)
    const chunks: {
      height: number
      y: number
      props: Record<string, unknown>
    }[] = []
    while (remaining > 0) {
      const page = ctx.getPage?.(chunks.length) ?? ctx.page
      const top = page.margins?.top ?? 0
      const bottom = page.height - (page.margins?.bottom ?? 0)
      const y = chunks.length === 0 ? Math.max(top, ctx.node.y) : top
      const capacity = Math.floor((bottom - y) / rowHeight)
      if (capacity < 1) {
        throw new DesignerException('页面剩余高度不足以容纳一条色带')
      }
      const rows = Math.min(capacity, remaining)
      chunks.push({
        height: rows * rowHeight,
        y,
        props: { ...ctx.props, rows, rowHeight },
      })
      remaining -= rows
    }
    return chunks
  },
  toHtml(ctx) {
    const rows = readCount(ctx.props.rows, 12, 100)
    const height = readCount(ctx.props.rowHeight, 10, 30)
    const bands = Array.from({ length: rows }, () => {
      return `<div style="height:${height}mm;box-sizing:border-box;border-bottom:1mm solid white;background:${bandColor(ctx.props)}"></div>`
    })
    return `<div>${bands.join('')}</div>`
  },
  toPdf(ctx) {
    const rows = readCount(ctx.props.rows, 12, 100)
    const height = readCount(ctx.props.rowHeight, 10, 30)
    for (let index = 0; index < rows; index += 1) {
      ctx.draw.rect(
        ctx.node.x,
        ctx.node.y + index * height,
        ctx.node.width,
        height - 1,
        { fill: bandColor(ctx.props) },
      )
    }
  },
})
