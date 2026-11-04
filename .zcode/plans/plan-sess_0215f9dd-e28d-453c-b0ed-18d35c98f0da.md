# s-form 改造：对齐 antd Form States（引擎上收 + 状态一等化）

## Context

s-form 目前的校验状态完全黑盒在 TDesign FormItem 内部：FormItem 持有私有 `errorList` 不向外吐，`validate()` 只返回一次性结果，全库没有 touched / error / warning / validating 概念，disabled/readonly 仅靠 formProps 黑盒透传（换 adapter 即失效）。这与 antd 的「状态可查询、实时响应」（`useStatus`/`isFieldTouched`/`validateStatus` 生命周期）差异巨大。用户已确认：**引擎上收、完整对齐**，并**顺带**完成 memory 中待批准的 lastEmitted 回流加固。

## 关键调研结论（设计依据）

- TDesign 导出可复用校验原语 `validate(value, rules, { formData, name }): Promise<AllValidateResult[]>`（`tdesign-vue-next/es/form/utils/form-model`，package.json 无 exports map 限制、tsconfig 为 bundler 解析，深导入可行；该文件为 adapter 专属，版本耦合收敛在此）。结果项 `{ result, message, type: 'error'|'warning'|'success' }` —— warning 语义经自定义 validator 返回 `type:'warning'` 获得，规则格式/语义与现状 100% 兼容。
- TDesign Form 级 `disabled`（provide formDisabled）与 `readonly`（provide formReadonly）对内置 10 控件原生级联；**自定义控件（colorField/collectionPicker）不消费该 inject**，需 s-form 显式下发。
- FormItem `status: 'error'|'warning'|'success'`（手动覆盖优先）、`help: string | TNode`、`requiredMark` 星号原本由透传 rules 的 `required` 推导 —— rules 移出后需补偿。
- antd 对齐面：`validateStatus`(success/warning/error/validating)、`help`、`required`、`dependencies`、`validateTrigger`、form 级 `disabled`；实例方法 `isFieldTouched`/`isFieldsTouched`/`getFieldError`/`getFieldsError`/`setFields`/`validateFields({validateOnly, dirty})`；`Form.Item.useStatus()`；warning 不阻塞提交。
- 现有 4 个弹窗消费方均未用 rules/validate —— adapter 契约与 `SFormValidateResult` 结构化属破坏性变更但**零消费方受影响**。规则上收后 FormItem 的 `watch(value)` 自动校验自然停用（不传 rules），无双重校验。

## 架构设计

```
用户输入 ──update:modelValue──▶ FieldRenderer（touch + scheduleValidation('change')）
控件 blur ──onBlur──▶ FieldRenderer（scheduleValidation('blur')）
                                        │
                     states.ts 状态层（reactive fieldStates）
                     per-field 去抖 → 跳过 hidden → rules 按 trigger 匹配
                     → adapter.validateField(value, rules, ctx)（异步期间 validating）
                     → 结果按 type 分流 errorMessages/warningMessages
                     → dependencies 索引联动重校验
                                        │
              ┌─────────────────────────┴──────────────────────┐
   adapter.itemBindings(field, label, rules, props, fieldState)     实例方法/上下文
   → t-form-item: status + help(TNode 堆叠消息) + requiredMark      isFieldTouched / getFieldError /
   （不再透传 rules，杜绝双重校验）                                  getFieldsError / setFieldState /
                                                                   validateFields({fields,validateOnly,dirty})
                                                                   useSFormFieldStatus()（antd useStatus 对等）
```

## 语义决策表

| 决策点 | 定案 |
|---|---|
| touched | 仅用户输入路径（控件 update:modelValue）置 true；程序化 setValues/setFieldValue 不置、不清状态不触发校验（antd setFieldsValue 语义） |
| 校验触发 | 默认 change（用户输入）+ blur；rule.trigger（'blur'/'change'，undefined=全部触发）匹配过滤；挂载不校验 |
| 状态展示优先级 | item.status 手动 > validating > error > warning；不自动生成 success（可手动 `status: 'success'`） |
| 消息展示 | 错误/警告消息受 formProps.showErrorMessage 控制（默认 true）；item.help 恒展示；多条消息 TDesign adapter 用 TNode 渲染堆叠 div |
| warning | 不阻塞 submit（对齐 antd warningOnly）；valid 以 errorMessages 判定 |
| hidden 字段 | 不调度新校验、validateFields 跳过；已有状态保留；maxRows 折叠字段保持挂载→保持校验（现状不变） |
| requiredMark 补偿 | rules 含 required 且 formProps/itemProps 均未设 requiredMark → itemBindings 补传 true |
| reset() | 恢复默认值 + 清全部字段状态 + adapter.clearValidate |

## 文件改动

1. **`types.ts`**（核心类型）
   - 新增：`SFormValidateStatus`、`SFormFieldState { touched; validating; errorMessages[]; warningMessages[] }`、结构化 `SFormValidateResult { valid; fields: Record<field, {errorMessages; warningMessages}> }`（迁移至 types，adapter 引用）
   - `SFormProps` 增一等 `disabled?: boolean`、`readonly?: boolean`
   - `SFormSchemaItemBase` 增一等：`status?: SFormValidateStatus`、`help?: string`、`required?: boolean`、`dependencies?: string[]`（rules 格式不变）
   - `SFormInstance` 增：`isFieldTouched`/`isFieldsTouched(fields?, allTouched?)`/`getFieldError`/`getFieldWarnings`/`getFieldsError`/`setFieldState(field, partial)`/`validateFields(options?)`（validate 扩展同名 options，向后兼容）

2. **`adapter.ts`**（契约重构）：删 `validate`/`getFirstErrorField`；`itemBindings` 增第 5 参 `fieldState`（映射 status/help/requiredMark 补偿，**不透传 rules**）；新增 `validateField(value, rules, context)`（TDesign 实现深导入 `form-model` 的 `validate`）；`clearValidate`/`formBindings` 保留

3. **`states.ts`**（新）：`createFormStateStore(...)` 工厂 —— reactive fieldStates、per-field microtask 去抖调度、trigger 匹配、validating 置位、type 分流、dependencies 倒排索引、validateFields 聚合、touch/clear/reset/setFieldState。独立模块便于单测

4. **`context.ts` + `field-status.ts`**（新）：context 扩展 disabled/readonly/调度入口/状态读取；`useSFormFieldStatus()` 返回 `{ status, touched, errors, warnings }`（FieldRenderer per-field provide，自定义控件注入）

5. **`SForm.tsx`**：一等 disabled/readonly 合并（顶层优先于 formProps，透传 t-form + context 下发双通道）；集成状态层；submit/validate 用聚合结果；**lastEmitted 回流加固**：`emitValues()` 前缓存快照引用，`syncModelValue` 入口比对 `incoming === lastEmitted` 直接早退（O(1) 断回流；deep watch 保留，父组件原地改对象仍同步）

6. **`FieldRenderer.tsx`**：onUpdate:modelValue 路径 touch + change 调度（用户 onXxx 先调，现状不变）；组合 props.onBlur + blur 调度；itemBindings 传状态；控件 bindings 显式合并表单级 disabled/readonly（`Boolean(userProps.disabled) || formDisabled` 等，自定义控件可用）；per-field provide

7. **`index.ts`**：导出新类型与 `useSFormFieldStatus`

8. **测试**：`__tests__/s-form.test.ts` 桩 adapter 适配新契约；新 `__tests__/form-states.test.ts`：touched 标记/程序化不标记、change+blur 实时校验、warning 不阻塞、validating 生命周期、手动 status 覆盖、help/required 星号渲染、disabled/readonly 合并（含桩自定义控件）、isFieldTouched 系列、setFieldState、validateOnly/dirty、dependencies、reset/setValues 清状态、lastEmitted 桩控件 render 计数防回流

## 保持不变的能力

schema/rules 格式、hidden（函数式显隐）、group/layout、v-model 受控语义、omitHiddenValues、reveal 定位链、getFieldRef、maxRows 折叠保持校验、formProps 透传；**4 个弹窗消费方零改动**；遵循 AGENTS.md 语法约束（花括号 if、显式 return、无嵌套三元、await 先存变量）。

## 验证

1. `pnpm test` 全绿（新 form-states + 既有回归适配）
2. `pnpm build`（vue-tsc + vite build）必过
3. dev 冒烟（127.0.0.1）：guide-dialog 编辑态 disabled 不回归、repeat-dialog hidden 联动、page-dialog 正常；临时加 rules 的表单验证实时校验/星号/help/错误消息展示；console 无 s-form 报告
