import { ErrorCodes, getCurrentInstance, handleError, reactive } from 'vue'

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

/**
 * 字段校验触发时机。
 *
 * - `'change'`：用户输入值变更时触发，同时作为规则未声明 `trigger` 时的默认时机。
 * - `'blur'`：控件失焦时触发。
 * - `'all'`：匹配全部规则（用于 `validateFields` 全量校验，或同一微任务内同时触发 `change` 与 `blur` 时合并执行）。
 */
export type SFormValidateTrigger = 'all' | 'blur' | 'change'

/**
 * 创建表单状态存储（{@link createSFormStateStore}）所需的依赖配置，由 `SForm` 注入适配器、schema 索引与表单值访问器。
 */
export interface SFormStateStoreConfig {
  /** 用于执行单字段校验规则的 UI 库适配器。 */
  adapter: SFormAdapter
  /**
   * 查询依赖指定字段的所有下游字段路径列表（由 schema 中各字段的 `dependencies` 倒排索引派生）。
   *
   * @param field - 上游字段路径。
   */
  getDependents(field: string): string[]
  /** 获取 schema 中声明的全部字段路径列表（按 schema 遍历顺序，含隐藏字段）。 */
  getFields(): string[]
  /**
   * 按字段路径查找对应的 schema 字段条目（用于读取 `rules`、`label` 等配置）。
   *
   * @param field - 目标字段路径。
   */
  getItem(field: string): SFormSchemaItem | undefined
  /**
   * 按字段路径读取当前表单中该字段的值。
   *
   * @param field - 目标字段路径。
   */
  getValue(field: string): unknown
  /** 获取当前表单的完整实时值对象，供校验上下文使用。 */
  getValues(): SFormValues
  /**
   * 判断指定字段当前是否处于隐藏状态；隐藏字段跳过校验。
   *
   * @param field - 目标字段路径。
   */
  isHidden(field: string): boolean
}

/**
 * 表单字段校验与交互状态的运行时存储实例，负责微任务合并调度、在途异步校验防竞态处理与字段状态查询。
 */
export interface SFormStateStore {
  /**
   * 清空指定字段的错误与警告消息（保留 `touched` 标记）；缺省 `fields` 时清空全部已有状态记录的字段。
   *
   * @param fields - 待清空校验消息的字段路径列表。
   */
  clearFieldStates(fields?: string[]): void
  /** 销毁状态存储，清空待执行队列与在途校验令牌，阻止后续异步校验结果写回（组件卸载时调用）。 */
  dispose(): void
  /** 字段路径到响应式状态对象的映射表，仅在字段发生交互、校验或手动写入后建档。 */
  fieldStates: Record<string, SFormFieldState>
  /**
   * 获取指定字段的状态对象；尚未建档的字段返回共享只读空态。
   *
   * @param field - 目标字段路径。
   */
  getFieldState(field: string): SFormFieldState
  /**
   * 批量检查目标字段的 `touched` 状态；`fields` 缺省时检查全部 schema 字段。
   *
   * @param fields - 待检查的字段路径列表。
   * @param allTouched - 为 `true` 时要求目标字段全部被操作过才返回 `true`；缺省或为 `false` 时任一被操作即返回 `true`。
   */
  isFieldsTouched(fields?: string[], allTouched?: boolean): boolean
  /**
   * 判断指定字段是否已被用户操作过；尚未建档时返回 `false`。
   *
   * @param field - 目标字段路径。
   */
  isFieldTouched(field: string): boolean
  /**
   * 记录控件失焦事件，在当前微任务中合并调度该字段的 `blur` 校验。
   *
   * @param field - 目标字段路径。
   */
  markFieldBlur(field: string): void
  /**
   * 记录控件用户输入事件，将字段 `touched` 置为 `true`，并调度本字段及全部 `dependencies` 下游字段的 `change` 校验。
   *
   * @param field - 目标字段路径。
   */
  markFieldInput(field: string): void
  /** 清空全部字段状态记录、待执行触发队列与在途校验令牌。 */
  resetStates(): void
  /**
   * 以增量方式更新指定字段的错误消息、警告消息或 `touched` 标记（传空数组清空对应消息）；不触发规则校验。
   *
   * @param field - 目标字段路径。
   * @param patch - 待合并的状态增量。
   */
  setFieldState(field: string, patch: SFormFieldStatePatch): void
  /**
   * 并发执行目标可见字段的全量规则校验，并按目标字段顺序汇总返回结构化校验结果。
   *
   * @param options - 校验范围与模式选项。
   */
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
  const instance = getCurrentInstance()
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
    void runValidation(field, trigger).catch((error: unknown) => {
      handleError(error, instance, ErrorCodes.NATIVE_EVENT_HANDLER)
    })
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
