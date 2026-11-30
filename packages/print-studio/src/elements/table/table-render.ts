import type { TableLayoutOptions } from './table-layout'
import type { TableProps } from './table-style'

import { PX_PER_MM } from '../../core/units'
import { renderTableLayoutHtml } from './table-html'
import { buildTableLayout } from './table-layout'

export function renderTableHtml(
  props: TableProps,
  options: TableLayoutOptions,
  pxPerMm = PX_PER_MM,
): string {
  return renderTableLayoutHtml(
    props,
    options,
    buildTableLayout(props, options),
    pxPerMm,
  )
}
