import type { Component } from 'vue'

import { defineComponent, h } from 'vue'

/** [x, y, width, height]，24×24 视口内的矩形 */
type IconRect = [number, number, number, number]

/**
 * 对齐与分布图标：参考线 + 对象块。
 * 水平方向以矩形列表给出，垂直方向由 transpose 交换 x / y 得到。
 */
function createRectIcon(rects: IconRect[], transpose: boolean): Component {
  return defineComponent({
    name: 'AlignRectIcon',
    setup() {
      return () => {
        return h(
          'svg',
          {
            class: 't-icon',
            fill: 'currentColor',
            height: '1em',
            viewBox: '0 0 24 24',
            width: '1em',
            xmlns: 'http://www.w3.org/2000/svg',
          },
          rects.map(([x, y, width, height]) => {
            return h('rect', {
              height: transpose ? width : height,
              width: transpose ? height : width,
              x: transpose ? y : x,
              y: transpose ? x : y,
            })
          }),
        )
      }
    },
  })
}

const GUIDE_WIDTH = 1.5

/** 四条文字行中的长短行，沿同一边缘或中心排列。 */
function textAlignRects(
  kind: 'center' | 'justify' | 'left' | 'right',
): IconRect[] {
  return [18, 12, 18, 10].map((length, index) => {
    const width = kind === 'justify' ? 18 : length
    let start = 3
    if (kind === 'center') {
      start = 12 - width / 2
    } else if (kind === 'right') {
      start = 21 - width
    }
    return [start, 5 + index * 4, width, 1.5]
  })
}

const paperOutline: IconRect[] = [
  [5, 2, 14, 1.5],
  [5, 20.5, 14, 1.5],
  [5, 3.5, 1.5, 17],
  [17.5, 3.5, 1.5, 17],
]

/** 文字排版及纸张方向使用的线条图标。 */
export const LAYOUT_ICON_COMPONENTS: Record<string, Component> = {
  'paper-landscape': createRectIcon(paperOutline, true),
  'paper-portrait': createRectIcon(paperOutline, false),
  'text-align-center': createRectIcon(textAlignRects('center'), false),
  'text-align-justify': createRectIcon(textAlignRects('justify'), false),
  'text-align-left': createRectIcon(textAlignRects('left'), false),
  'text-align-right': createRectIcon(textAlignRects('right'), false),
}

/** 两个不同宽度的对象共用一条边缘或中心参考线。 */
function alignRects(kind: 'center' | 'left' | 'right'): IconRect[] {
  const guidePositions = { center: 11.25, left: 2, right: 20.5 }
  const blockWidths = [18, 10]

  return [
    [guidePositions[kind], 2, GUIDE_WIDTH, 20],
    ...blockWidths.map((width, index): IconRect => {
      let x = 2

      if (kind === 'center') {
        x = 12 - width / 2
      } else if (kind === 'right') {
        x = 22 - width
      }

      return [x, 5 + index * 9, width, 5]
    }),
  ]
}

/** 参考线（贯穿高度）+ 对象块；offset 为块相对参考线的横向偏移 */
function guideWithBlock(
  guideX: number,
  blockWidth: number,
  blockHeight: number,
  blockOffset: number,
): IconRect[] {
  return [
    [guideX, 2, GUIDE_WIDTH, 20],
    [guideX + blockOffset, 12 - blockHeight / 2, blockWidth, blockHeight],
  ]
}

/** 按左边缘 / 中心点 / 右边缘分布：三条等距参考线，块分别位于其右侧 / 两侧 / 左侧 */
function distributeRects(
  kind: 'center' | 'left' | 'right',
  guides: [number, number, number] = [2.5, 11.25, 20],
): IconRect[] {
  const blockWidth = 4.5
  const heights = [10, 14, 8]
  const offsets: Record<typeof kind, number> = {
    center: (GUIDE_WIDTH - blockWidth) / 2,
    left: 0,
    right: GUIDE_WIDTH - blockWidth,
  }

  return guides.flatMap((guideX, index) => {
    return guideWithBlock(guideX, blockWidth, heights[index], offsets[kind])
  })
}

/** 分布间距：两侧参考线之间的对象块，相邻空白距离相等 */
const SPACING_RECTS: IconRect[] = [
  [2, 2, GUIDE_WIDTH, 20],
  [6.5, 7, 4.5, 10],
  [14, 5, 3.5, 14],
  [20.5, 2, GUIDE_WIDTH, 20],
]

/** 间距标记位于两个对象之间，和边缘 / 中心分布的贯穿参考线区分。 */
const OBJECT_SPACING_RECTS: IconRect[] = [
  [2, 8, 7, 14],
  [15, 8, 7, 9],
  [9, 2, GUIDE_WIDTH, 4],
  [13.5, 2, GUIDE_WIDTH, 4],
  [9, 3.25, 6, GUIDE_WIDTH],
]

export const OBJECT_ALIGN_ICON_COMPONENTS: Readonly<Record<string, Component>> =
  {
    'align-bottom': createRectIcon(alignRects('right'), true),
    'align-hcenter': createRectIcon(alignRects('center'), false),
    'align-left': createRectIcon(alignRects('left'), false),
    'align-right': createRectIcon(alignRects('right'), false),
    'align-top': createRectIcon(alignRects('left'), true),
    'align-vcenter': createRectIcon(alignRects('center'), true),
    'dist-bottom': createRectIcon(distributeRects('right', [5, 13, 21]), true),
    'dist-hcenter': createRectIcon(
      distributeRects('center', [3.75, 11.25, 18.75]),
      false,
    ),
    'dist-left': createRectIcon(distributeRects('left', [2, 10, 18]), false),
    'dist-right': createRectIcon(distributeRects('right', [5, 13, 21]), false),
    'dist-top': createRectIcon(distributeRects('left', [2, 10, 18]), true),
    'dist-vcenter': createRectIcon(
      distributeRects('center', [3.75, 11.25, 18.75]),
      true,
    ),
    'space-h': createRectIcon(OBJECT_SPACING_RECTS, false),
    'space-v': createRectIcon(OBJECT_SPACING_RECTS, true),
  }

export const ALIGN_ICON_COMPONENTS: Readonly<Record<string, Component>> = {
  'dist-bottom': createRectIcon(distributeRects('right'), true),
  'dist-hcenter': createRectIcon(distributeRects('center'), false),
  'dist-left': createRectIcon(distributeRects('left'), false),
  'dist-right': createRectIcon(distributeRects('right'), false),
  'dist-top': createRectIcon(distributeRects('left'), true),
  'dist-vcenter': createRectIcon(distributeRects('center'), true),
  'space-h': createRectIcon(SPACING_RECTS, false),
  'space-v': createRectIcon(SPACING_RECTS, true),
}
