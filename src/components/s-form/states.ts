import { reactive } from 'vue'

import { trans } from '@/locales/runtime'

import type { SFormAdapter } from './adapter'
import type {
  SFormFieldMessages,
  SFormFieldState,
  SFormFieldStatePatch,
  SFormSchemaItem,
  SFormValidateOptions,
  SFormValidateResult,
  SFormValidateStatus,
  SFormValues,
} from './types'

import { reportError } from './diagnostics'

/**
 * 校验触发时机（与 TDesign ValidateTrigger 对齐）；
 * validateFields 的全量校验以 'all' 匹配一切规则
 */
export type SFormValidateTrigger = 'all' | 'blur' | 'change'

export interface SFormStateStoreConfig {
  adapter: SFormAdapter
  /**
   * 依赖指定字段的其他字段（dependencies 倒排索引，SForm 从 schema 派生）
   */
  getDependents(field: string): string[]
  /**
   * schema 全部字段路径（含隐藏字段）
   */
  getFields(): string[]
  /**
   * 字段对应的 schema 条目（rules / label / status 一等覆盖）
   */
  getItem(field: string): SFormSchemaItem | undefined
  getValue(field: string): unknown
  getValues(): SFormValues
  /**
   * 字段当前是否隐藏（隐藏字段跳过校验）
   */
  isHidden(field: string): boolean
}

export interface SFormStateStore {
  clearFieldStates(fields?: string[]): void
  /**
   * 停止一切调度与在途校验（表单卸载时调用），结果不再写回
   */
  dispose(): void
  /**
   * 字段 → 响应式状态（touched / validating / 消息）
   */
  fieldStates: Record<string, SFormFieldState>
  getFieldState(field: string): SFormFieldState
  isFieldsTouched(fields?: string[], allTouched?: boolean): boolean
  isFieldTouched(field: string): boolean
  /**
   * 控件失焦路径：调度 blur 校验
   */
  markFieldBlur(field: string): void
  /**
   * 用户输入路径：标记字段已操作并调度 change 校验（联动 dependencies）
   */
  markFieldInput(field: string): void
  resetStates(): void
  setFieldState(field: string, patch: SFormFieldStatePatch): void
  validateFields(options?: SFormValidateOptions): Promise<SFormValidateResult>
}

/**
 * 解析字段的展示状态：手动覆盖 > validating > error > warning；
 * 校验通过不自动生成 success（如需绿色反馈可手动 status: 'success'）
 */
export function resolveFieldStatus(
  manualStatus: SFormValidateStatus | undefined,
  state: SFormFieldState | undefined,
): SFormValidateStatus | undefined {
  if (manualStatus) {
    return manualStatus
  }
  if (!state) {
    return undefined
  }
  if (state.validating) {
    return 'validating'
  }
  if (state.errorMessages.length > 0) {
    return 'error'
  }
  if (state.warningMessages.length > 0) {
    return 'warning'
  }
  return undefined
}

function createEmptyFieldState(): SFormFieldState {
  return {
    errorMessages: [],
    touched: false,
    validating: false,
    warningMessages: [],
  }
}

/** 只读共享空态：查询类 API 对未知字段返回它，不写入 fieldStates（防 Map 无限增长） */
const EMPTY_FIELD_STATE = createEmptyFieldState()

/**
 * TDesign trigger 匹配语义：规则未声明 trigger 时默认 'change'，'all' 全匹配
 */
function isTriggerMatched(
  ruleTrigger: unknown,
  validateTrigger: SFormValidateTrigger,
): boolean {
  const normalized = typeof ruleTrigger === 'string' ? ruleTrigger : 'change'
  return (
    normalized === 'all' ||
    validateTrigger === 'all' ||
    normalized === validateTrigger
  )
}

export function createSFormStateStore(
  config: SFormStateStoreConfig,
): SFormStateStore {
  const fieldStates = reactive<Record<string, SFormFieldState>>({})
  const pendingTriggers = new Map<string, Set<SFormValidateTrigger>>()
  const runTokens = new Map<string, number>()
  let disposed = false

  function ensureFieldState(field: string): SFormFieldState {
    let state = fieldStates[field]
    if (!state) {
      state = reactive(createEmptyFieldState())
      fieldStates[field] = state
    }
    return state
  }

  function clearFieldMessages(field: string): void {
    const state = fieldStates[field]
    if (!state) {
      return
    }
    state.errorMessages = []
    state.warningMessages = []
  }

  /**
   * 把失败结果按 type 分流；persist=false 时（validateOnly）只算不落
   */
  function splitFailures(
    failures: Array<{ message?: string; type?: string }>,
  ): SFormFieldMessages {
    return {
      errorMessages: failures
        .filter((failure) => (failure.type ?? 'error') !== 'warning')
        .map((failure) => failure.message ?? ''),
      warningMessages: failures
        .filter((failure) => failure.type === 'warning')
        .map((failure) => failure.message ?? ''),
    }
  }

  /**
   * 立即执行一次校验；persist 控制结果是否写回字段状态
   * （runToken 防止慢异步的旧结果覆盖新结果）
   */
  async function runValidation(
    field: string,
    trigger: SFormValidateTrigger,
    persist = true,
  ): Promise<SFormFieldMessages | undefined> {
    if (disposed) {
      return undefined
    }
    const item = config.getItem(field)
    const rules = item?.rules ?? []
    if (rules.length === 0) {
      // 字段无规则：清掉残留消息，避免 schema 变更后遗留旧错误
      clearFieldMessages(field)
      return undefined
    }
    const matchedRules = rules.filter((rule) => {
      if (typeof rule !== 'object' || rule === null) {
        return false
      }
      return isTriggerMatched(
        (rule as Record<string, unknown>).trigger,
        trigger,
      )
    })
    if (matchedRules.length === 0) {
      return undefined
    }

    const token = (runTokens.get(field) ?? 0) + 1
    runTokens.set(field, token)
    const state = ensureFieldState(field)
    state.validating = true
    try {
      const failures = await config.adapter.validateField(
        config.getValue(field),
        matchedRules,
        { field, label: item?.label, values: config.getValues() },
      )
      if (runTokens.get(field) !== token) {
        return undefined
      }
      const messages = splitFailures(failures)
      if (persist) {
        state.errorMessages = messages.errorMessages
        state.warningMessages = messages.warningMessages
      }
      return messages
    } catch (error) {
      // 校验器自身抛错属于业务代码问题，全环境报告且不吞状态
      if (runTokens.get(field) === token) {
        state.validating = false
      }
      reportError(
        trans('components.states.validationRuleFailed', {
          errorMessage: String(error),
          fieldName: field,
        }),
      )
      return undefined
    } finally {
      if (runTokens.get(field) === token) {
        state.validating = false
      }
    }
  }

  function flushField(field: string): void {
    const triggers = pendingTriggers.get(field)
    if (!triggers) {
      return
    }
    pendingTriggers.delete(field)
    if (disposed) {
      return
    }
    // 多个触发合并为一次执行：change + blur 并发时用 'all'，单一触发保持精确语义
    const hasBlur = triggers.has('blur')
    const hasChange = triggers.has('change')
    let trigger: SFormValidateTrigger = 'change'
    if (hasBlur && hasChange) {
      trigger = 'all'
    } else if (hasBlur) {
      trigger = 'blur'
    }
    if (config.isHidden(field)) {
      return
    }
    void runValidation(field, trigger)
  }

  function scheduleField(field: string, trigger: 'blur' | 'change'): void {
    if (disposed) {
      return
    }
    // 已有排程时合并触发即可，既有微任务 flush 会一并处理，避免连打 N 字排 N 个空转
    const existing = pendingTriggers.get(field)
    if (existing) {
      existing.add(trigger)
      return
    }
    pendingTriggers.set(field, new Set([trigger]))
    void Promise.resolve().then(() => flushField(field))
  }

  /* ---------------- 对外 API ---------------- */

  function markFieldInput(field: string): void {
    const state = ensureFieldState(field)
    if (!state.touched) {
      state.touched = true
    }
    scheduleField(field, 'change')
    for (const dependent of config.getDependents(field)) {
      scheduleField(dependent, 'change')
    }
  }

  function markFieldBlur(field: string): void {
    scheduleField(field, 'blur')
  }

  function getFieldState(field: string): SFormFieldState {
    // 只读语义：未知字段返回共享空态，不建档（避免查询类 API 撑大 fieldStates）
    return fieldStates[field] ?? EMPTY_FIELD_STATE
  }

  function isFieldTouched(field: string): boolean {
    return fieldStates[field]?.touched ?? false
  }

  function isFieldsTouched(fields?: string[], allTouched?: boolean): boolean {
    const targetFields = fields ?? config.getFields()
    if (targetFields.length === 0) {
      return false
    }
    if (allTouched) {
      return targetFields.every((field) => isFieldTouched(field))
    }
    return targetFields.some((field) => isFieldTouched(field))
  }

  function setFieldState(field: string, patch: SFormFieldStatePatch): void {
    const state = ensureFieldState(field)
    if (patch.errorMessages !== undefined) {
      state.errorMessages = [...patch.errorMessages]
    }
    if (patch.warningMessages !== undefined) {
      state.warningMessages = [...patch.warningMessages]
    }
    if (patch.touched !== undefined) {
      state.touched = patch.touched
    }
  }

  function clearFieldStates(fields?: string[]): void {
    const targetFields = fields ?? Object.keys(fieldStates)
    for (const field of targetFields) {
      clearFieldMessages(field)
    }
  }

  function resetStates(): void {
    for (const key of Object.keys(fieldStates)) {
      delete fieldStates[key]
    }
    pendingTriggers.clear()
    runTokens.clear()
  }

  async function validateFields(
    options?: SFormValidateOptions,
  ): Promise<SFormValidateResult> {
    let targetFields = options?.fields ?? config.getFields()
    if (options?.dirty) {
      targetFields = targetFields.filter((field) => isFieldTouched(field))
    }
    const persist = !options?.validateOnly
    const runnableFields = targetFields.filter(
      (field) => !config.isHidden(field),
    )
    const results = await Promise.all(
      runnableFields.map(async (field) => {
        return {
          field,
          messages: await runValidation(field, 'all', persist),
        }
      }),
    )

    // 按 schema 顺序重建结果：异步完成顺序不定，首个错误字段的定位依赖此顺序
    const resultFields: SFormValidateResult['fields'] = {}
    let valid = true
    for (const { field, messages } of results) {
      if (!messages) {
        continue
      }
      resultFields[field] = messages
      if (messages.errorMessages.length > 0) {
        valid = false
      }
    }
    return { fields: resultFields, valid }
  }

  function dispose(): void {
    disposed = true
    pendingTriggers.clear()
    runTokens.clear()
  }

  return {
    clearFieldStates,
    dispose,
    fieldStates,
    getFieldState,
    isFieldsTouched,
    isFieldTouched,
    markFieldBlur,
    markFieldInput,
    resetStates,
    setFieldState,
    validateFields,
  }
}
