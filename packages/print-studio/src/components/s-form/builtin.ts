import {
  CheckboxGroup,
  DatePicker,
  DateRangePicker,
  Input,
  InputNumber,
  RadioGroup,
  Switch,
  Textarea,
  TimePicker,
} from 'tdesign-vue-next'

import { PopupLayerSelect } from '../popup-layer/popup-layer-select'
import { withPopupLayer } from '../popup-layer/with-popup-layer'
import FlexLayout from './layouts/FlexLayout'
import GridLayout from './layouts/GridLayout'
import { registerSFormComponents, registerSFormLayouts } from './registry'

/**
 * 内置预注册（import 即生效，SForm 已内置引入，业务方无需手动 import）。
 * 类型层的对应映射见 types.ts 的 SFormComponentRegistry / SFormLayoutRegistry。
 */
registerSFormComponents({
  checkbox: CheckboxGroup,
  datePicker: withPopupLayer(DatePicker),
  dateRangePicker: withPopupLayer(DateRangePicker),
  input: Input,
  inputNumber: InputNumber,
  radioGroup: RadioGroup,
  select: PopupLayerSelect,
  switch: Switch,
  textarea: Textarea,
  timePicker: withPopupLayer(TimePicker),
})

registerSFormLayouts({
  flex: FlexLayout,
  grid: GridLayout,
})
