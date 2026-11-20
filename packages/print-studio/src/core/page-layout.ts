import { trans } from '@/locales/runtime'

import type { Rect } from './geometry'
import type { PageMargins, PageNode } from './types'

import { DesignerException } from './errors'

export type PageLayout = Pick<PageNode, 'height' | 'margins' | 'width'>

export function resolvePageLayout(page: PageLayout): PageLayout {
  getPageContentRect(page)

  return {
    height: page.height,
    margins:
      page.margins === undefined ? undefined : resolvePageMargins(page.margins),
    width: page.width,
  }
}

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
