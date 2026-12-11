import { trans } from '../../locales/runtime'

/** 条形码元素和表格列共用的码制选项。 */
export const barcodeFormatOptions = [
  {
    get label() {
      return trans('elements.barcodeElement.code128Format')
    },
    value: 'CODE128',
  },
  {
    get label() {
      return trans('elements.barcodeElement.code39Format')
    },
    value: 'CODE39',
  },
  {
    get label() {
      return trans('elements.barcodeElement.ean13Format')
    },
    value: 'EAN13',
  },
  {
    get label() {
      return trans('elements.barcodeElement.ean8Format')
    },
    value: 'EAN8',
  },
  {
    get label() {
      return trans('elements.barcodeElement.upcFormat')
    },
    value: 'UPC',
  },
  {
    get label() {
      return trans('elements.barcodeElement.itf14Format')
    },
    value: 'ITF14',
  },
  {
    get label() {
      return trans('elements.barcodeElement.itfFormat')
    },
    value: 'ITF',
  },
  {
    get label() {
      return trans('elements.barcodeElement.msiFormat')
    },
    value: 'MSI',
  },
  {
    get label() {
      return trans('elements.barcodeElement.pharmacodeFormat')
    },
    value: 'pharmacode',
  },
  {
    get label() {
      return trans('elements.barcodeElement.codabarFormat')
    },
    value: 'codabar',
  },
]
