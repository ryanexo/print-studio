import type { Component } from 'vue'

import { defineComponent, h } from 'vue'

/** [x, y, width, height]，24×24 视口内的矩形 */
type IconRect = [number, number, number, number]

/**
 * 分布图标：参考线 + 对象块，沿所属轴等距排布，风格与 TDesign 线性图标保持一致。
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
function distributeRects(kind: 'center' | 'left' | 'right'): IconRect[] {
  const blockWidth = 4.5
  const guides = [2.5, 11.25, 20]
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
