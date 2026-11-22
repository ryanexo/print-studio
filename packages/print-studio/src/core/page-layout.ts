import { trans } from '@/locales/runtime'

import type { Rect } from './geometry'
import type { PageMargins, PageNode } from './types'

import { DesignerException } from './errors'

/** 页面布局子集：尺寸与页边距。 */
export type PageLayout = Pick<PageNode, 'height' | 'margins' | 'width'>

/** 校验并归一化页面布局：边距经 {@link resolvePageMargins} 归一化，且内容区必须为正，非法时抛 {@link DesignerException}。 */
export function resolvePageLayout(page: PageLayout): PageLayout {
  getPageContentRect(page)

  return {
    height: page.height,
    margins:
      page.margins === undefined ? undefined : resolvePageMargins(page.margins),
    width: page.width,
  }
}

/** 归一化页边距：缺省为零边距；四边必须为非负有限数值，否则抛出领域异常（code `'page.invalid-margins'`）。 */
export function resolvePageMargins(margins?: PageMargins): PageMargins {
  if (margins === undefined) {
    return { bottom: 0, left: 0, right: 0, top: 0 }
  }

  if (
    !margins ||
    !['bottom', 'left', 'right', 'top'].every((side) => {
      const value = margins[side as keyof PageMargins]
      return typeof value === 'number' && Number.isFinite(value) && value >= 0
    })
  ) {
    throw new DesignerException(trans('core.pageLayout.invalidMargins'), {
      code: 'page.invalid-margins',
    })
  }

  return {
    bottom: margins.bottom,
    left: margins.left,
    right: margins.right,
    top: margins.top,
  }
}

/** 计算页面扣除页边距后的内容区矩形（页面局部坐标，mm）；边距非法或内容区非正时抛出领域异常（code `'page.empty-content'`）。 */
export function getPageContentRect(page: PageLayout): Rect {
  const margins = resolvePageMargins(page.margins)
  const width = page.width - margins.left - margins.right
  const height = page.height - margins.top - margins.bottom

  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    throw new DesignerException(trans('core.pageLayout.emptyContent'), {
      code: 'page.empty-content',
    })
  }

  return { height, width, x: margins.left, y: margins.top }
}
