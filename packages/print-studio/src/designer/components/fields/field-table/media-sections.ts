import type { ElementRegistry } from '../../../../core/element-registry'
import type { TableMediaDisplay } from '../../../../elements/table/table-style'

import { trans } from '../../../../locales/runtime'

export const heightLabels = {
  barcode: 'designer.fieldTable.barcodeHeight',
  image: 'designer.fieldTable.imageHeight',
  qrcode: 'designer.fieldTable.qrSide',
} as const
export function mediaPageTitle(
  elements: ElementRegistry,
  display: TableMediaDisplay,
): string {
  return trans('designer.tableStructure.mediaSettings', {
    type: elements.get(display.type)?.label ?? display.type,
  })
}
/** 页面与搜索共用独立元素的字段定义和显隐规则；Logo 单独成组。 */
export function mediaSections(
  elements: ElementRegistry,
  display: TableMediaDisplay,
) {
  const definition = elements.get(display.type)
  const appearance = { ...definition?.createProps(), ...display }
  return (definition?.inspectorSections ?? []).flatMap((section) => {
    const visible = section.fields.filter(
      (field) =>
        field.key !== 'value' &&
        field.key !== 'src' &&
        (field.showIf?.(appearance) ?? true),
    )
    const logos = visible.filter(
      (field) => field.key === 'logo' || field.key === 'logoSize',
    )
    return [
      {
        fields: visible.filter((field) => !logos.includes(field)),
        optional: visible.some((field) => field.type === 'color'),
        title: section.title,
      },
      {
        fields: logos,
        optional: true,
        title: trans('elements.qrcodeElement.logoLabel'),
      },
    ].filter((group) => group.fields.length)
  })
}
