import {
  CheckboxGroup,
  DatePicker,
  DateRangePicker,
  Input,
  InputNumber,
  RadioGroup,
  Select,
  Switch,
  Textarea,
  TimePicker,
} from 'tdesign-vue-next'

import FlexLayout from './layouts/FlexLayout'
import GridLayout from './layouts/GridLayout'
import { registerSFormComponents, registerSFormLayouts } from './registry'

/**
 * 内置预注册（import 即生效，SForm 已内置引入，业务方无需手动 import）。
 * 类型层的对应映射见 types.ts 的 SFormComponentRegistry / SFormLayoutRegistry。
 */
registerSFormComponents({
  checkbox: CheckboxGroup,
  datePicker: DatePicker,
  dateRangePicker: DateRangePicker,
  input: Input,
  inputNumber: InputNumber,
  radioGroup: RadioGroup,
  select: Select,
  switch: Switch,
  textarea: Textarea,
  timePicker: TimePicker,
})

registerSFormLayouts({
  flex: FlexLayout,
  grid: GridLayout,
})
