import type { PropType, VNodeChild } from 'vue'

import {
  computed,
  defineComponent,
  h,
  markRaw,
  nextTick,
  onUnmounted,
  provide,
  reactive,
  ref,
  toRaw,
  watch,
} from 'vue'

import './builtin'
import type {
  SFormLayoutConfig,
  SFormLayoutHandle,
  SFormLayoutItem,
  SFormLayoutType,
  SFormSchema,
  SFormSchemaItem,
  SFormSchemaNode,
  SFormValidateOptions,
  SFormValidateResult,
  SFormValues,
} from './types'

import { getSFormAdapter } from './adapter'
import { SFormContextKey } from './context'
import { reportError } from './diagnostics'
import FieldRenderer from './FieldRenderer'
import { getSFormLayout } from './registry'
import { createSFormStateStore } from './states'
import {
  buildAncestorGroups,
  cloneValues,
  collectHiddenFieldPaths,
  executeRevealChain,
  getByPath,
  isGroupSchemaNode,
  omitPaths,
  scrollFieldIntoView,
  setByPath,
} from './utils'

function resolveNodeId(node: SFormSchemaNode): string {
  if (isGroupSchemaNode(node)) {
    return node.id
  }
  return node.id ?? node.field
}

function normalizeLayoutConfig(
  config: SFormLayoutConfig | SFormLayoutType | undefined,
): SFormLayoutConfig {
  if (config == null) {
    return { type: 'grid' }
  }
  if (typeof config === 'string') {
    return { type: config } as SFormLayoutConfig
  }
  return config
}

export default defineComponent({
  emits: {
    submit: (_value: SFormValues) => true,
    'update:modelValue': (_value: SFormValues) => true,
  },
  name: 'SForm',
  props: {
    disabled: { default: undefined, type: Boolean },
    formProps: {
      default: () => ({}),
      type: Object as PropType<Record<string, unknown>>,
    },
    layout: {
      default: () => ({ type: 'grid' }) as SFormLayoutConfig,
      type: [String, Object] as PropType<SFormLayoutConfig | SFormLayoutType>,
    },
    modelValue: { default: () => ({}), type: Object as PropType<SFormValues> },
    omitHiddenValues: { default: false, type: Boolean },
    readonly: { default: undefined, type: Boolean },
    schema: { required: true, type: Array as PropType<SFormSchema> },
  },
  setup(props, { emit, expose, slots }) {
    const values = reactive<SFormValues>({})
    const fieldRefs = new Map<string, unknown>()
    const formRef = ref<unknown>(null)
    const adapter = getSFormAdapter()
    const layoutRef = ref<null | SFormLayoutHandle>(null)
    const groupHandles = new Map<string, SFormLayoutHandle>()

    /**
     * 输出快照：与内部状态断开引用；omitHiddenValues 开启时剔除当前隐藏字段的值
     */
    function snapshotValues(): SFormValues {
      const snapshot = cloneValues(values)
      if (!props.omitHiddenValues) {
        return snapshot
      }
      return omitPaths(
        snapshot,
        collectHiddenFieldPaths(props.schema, resolveHidden),
      )
    }

    /* ---------------- modelValue 回流（lastEmitted 断环） ---------------- */

    /**
     * 最近一次 emit 的快照引用；父组件原样回传时（v-model 直通场景）
     * syncModelValue 直接早退，消除「emit → 父 ref 更新 → deep watch 回写」的每按键双级联
     */
    let lastEmitted: SFormValues | undefined = undefined

    function emitValues() {
      const snapshot = snapshotValues()
      lastEmitted = snapshot
      emit('update:modelValue', snapshot)
    }

    function setFieldValue(field: string, value: unknown) {
      setByPath(values, field, value)
      // 与 setValues 同语义：程序化写值清掉该路径的过期校验消息
      clearMessagesByPath(field)
      emitValues()
    }

    /**
     * 受控语义：外部 modelValue 为唯一真值源，变化时整体对齐进内部——
     * 含删除外部已不存在的顶层 key，支持父组件整体重置 / 回填；
     * 父组件对值对象的修改必须整体替换引用（不可原地改 emit 快照）。
     * v-model 直通回传的是深代理包裹的同一快照（toRaw 同引用），直接早退
     * 断开「emit → 父 ref 更新 → deep watch 回写」的每按键回环
     */
    function syncModelValue(incoming: SFormValues | undefined) {
      if (!incoming) {
        return
      }
      if (toRaw(incoming) === lastEmitted) {
        return
      }
      for (const key of Object.keys(values)) {
        if (!(key in incoming)) {
          delete values[key]
        }
      }
      for (const [key, value] of Object.entries(incoming)) {
        values[key] = value
      }
    }

    function getModelValue(): SFormValues {
      return props.modelValue
    }

    function getSchema(): SFormSchema {
      return props.schema
    }

    // 外部 modelValue 变化时同步进内部（允许父组件整体重置 / 回填）
    watch(getModelValue, syncModelValue, { deep: true, immediate: true })

    function applyDefaults() {
      let changed = false
      function walk(nodes: SFormSchemaNode[]): void {
        for (const node of nodes) {
          if (isGroupSchemaNode(node)) {
            walk(node.group.children)
            continue
          }
          if (
            node.defaultValue !== undefined &&
            getByPath(values, node.field) === undefined
          ) {
            setByPath(values, node.field, node.defaultValue)
            changed = true
          }
        }
      }
      walk(props.schema)
      if (changed) {
        emitValues()
      }
    }

    function checkSchema() {
      applyDefaults()
      const seen = new Set<string>()
      function walk(nodes: SFormSchemaNode[]): void {
        for (const node of nodes) {
          const id = resolveNodeId(node)
          if (seen.has(id)) {
            reportError(`元素 id "${id}" 在 schema 中重复`)
          }
          seen.add(id)
          if (isGroupSchemaNode(node)) {
            walk(node.group.children)
          }
        }
      }
      walk(props.schema)
    }

    watch(getSchema, checkSchema, { immediate: true })

    /* ---------------- schema 索引（字段条目 + dependencies 倒排） ---------------- */

    const schemaIndex = computed(() => {
      const items = new Map<string, SFormSchemaItem>()
      const dependents = new Map<string, Set<string>>()
      function walk(nodes: SFormSchemaNode[]): void {
        for (const node of nodes) {
          if (isGroupSchemaNode(node)) {
            walk(node.group.children)
            continue
          }
          items.set(node.field, node)
          for (const upstream of node.dependencies ?? []) {
            let dependentSet = dependents.get(upstream)
            if (!dependentSet) {
              dependentSet = new Set()
              dependents.set(upstream, dependentSet)
            }
            dependentSet.add(node.field)
          }
        }
      }
      walk(props.schema)
      return { dependents, items }
    })

    /* ---------------- 表单状态层 ---------------- */

    const stateStore = createSFormStateStore({
      adapter,
      getDependents(field) {
        const dependentSet = schemaIndex.value.dependents.get(field)
        if (!dependentSet) {
          return []
        }
        return [...dependentSet]
      },
      getFields() {
        return [...schemaIndex.value.items.keys()]
      },
      getItem(field) {
        return schemaIndex.value.items.get(field)
      },
      getValue(field) {
        return getByPath(values, field)
      },
      getValues() {
        return values
      },
      isHidden(field) {
        const item = schemaIndex.value.items.get(field)
        if (!item) {
          return true
        }
        return resolveHidden(item)
      },
    })

    // 卸载后停止调度与在途校验，避免异步校验器继续写状态 / 触发副作用
    onUnmounted(() => {
      stateStore.dispose()
    })

    /**
     * 程序化写值（antd setFieldsValue 语义）：不触发校验、不置 touched，
     * 但清除所写字段路径（含子路径）的校验消息
     */
    function clearMessagesByPath(path: string): void {
      for (const field of Object.keys(stateStore.fieldStates)) {
        if (field === path || field.startsWith(`${path}.`)) {
          clearSingleFieldMessages(field)
        }
      }
    }

    function clearSingleFieldMessages(field: string): void {
      stateStore.setFieldState(field, {
        errorMessages: [],
        warningMessages: [],
      })
    }

    /* ---------------- 显隐（字段与分组统一按 id） ---------------- */

    function resolveHidden(node: SFormSchemaNode): boolean {
      const { hidden } = node
      if (typeof hidden === 'function') {
        return hidden({ values })
      }
      return !!hidden
    }

    /* ---------------- 表单级状态（一等 disabled / readonly） ---------------- */

    const formDisabled = computed(() => {
      if (props.disabled !== undefined) {
        return props.disabled
      }
      const fromFormProps = props.formProps.disabled
      return Boolean(fromFormProps)
    })

    const formReadonly = computed(() => {
      if (props.readonly !== undefined) {
        return props.readonly
      }
      const fromFormProps = props.formProps.readonly
      return Boolean(fromFormProps)
    })

    const showMessage = computed(() => {
      const pinned = props.formProps.showErrorMessage
      if (typeof pinned === 'boolean') {
        return pinned
      }
      return true
    })

    /* ---------------- 布局（递归：分组即嵌套布局实例） ---------------- */

    /**
     * 解析布局配置为组件与平铺参数（内置布局参数平铺，自定义布局参数收拢在 params 下）
     */
    function resolveLayout(
      config: SFormLayoutConfig | SFormLayoutType | undefined,
    ): {
      component: ReturnType<typeof getSFormLayout>
      params: Record<string, unknown>
    } {
      const normalized = normalizeLayoutConfig(config)
      const component = getSFormLayout(normalized.type)
      if (!component) {
        reportError(
          `布局 "${normalized.type}" 未注册，请先调用 registerSFormLayout 完成全局注册`,
        )
      }
      if (!('params' in normalized)) {
        const { type: _type, ...rest } = normalized
        return { component, params: rest }
      }
      // 自定义布局：具体接口无索引签名，运行时透传安全
      return {
        component,
        params: (normalized.params ?? {}) as Record<string, unknown>,
      }
    }

    const rootLayout = computed(() => resolveLayout(props.layout))

    const ancestorGroups = computed(() => buildAncestorGroups(props.schema))

    function buildLayoutItems(nodes: SFormSchemaNode[]): SFormLayoutItem[] {
      return nodes.map((node) => {
        const id = resolveNodeId(node)
        const isHidden = () => resolveHidden(node)

        if (isGroupSchemaNode(node)) {
          return {
            field: id,
            layoutConfig: node.layoutConfig,
            render: (): VNodeChild => {
              if (isHidden()) {
                return null
              }
              const { component, params } = resolveLayout(node.group.layout)
              if (!component) {
                return null
              }
              return h(component, {
                items: buildLayoutItems(node.group.children),
                ref: (instance: unknown) => {
                  if (instance) {
                    groupHandles.set(id, instance as SFormLayoutHandle)
                  } else {
                    groupHandles.delete(id)
                  }
                },
                ...params,
              })
            },
            visible: !isHidden(),
          }
        }

        return {
          field: node.field,
          layoutConfig: node.layoutConfig,
          render: (): VNodeChild => {
            if (isHidden()) {
              return null
            }
            return <FieldRenderer item={node} />
          },
          visible: !isHidden(),
        }
      })
    }

    const layoutItems = computed<SFormLayoutItem[]>(() =>
      buildLayoutItems(props.schema),
    )

    /* ---------------- 校验与提交 ---------------- */

    function getFormElement(): HTMLElement | undefined {
      return (formRef.value as unknown as null | { $el?: HTMLElement })?.$el
    }

    /**
     * 由外向内逐层定位：根布局（如切 tab）→ 各层分组布局（展开/滚动）→ 字段；
     * 链执行器抽离在 utils（executeRevealChain），任一层未处理则回退滚动定位
     */
    function revealField(field: string): void {
      const chain = ancestorGroups.value.get(field) ?? []
      const handled = executeRevealChain({
        chain,
        field,
        getGroupHandle: (groupId) => groupHandles.get(groupId),
        getRootHandle: () => layoutRef.value,
      })
      if (!handled) {
        void nextTick(() => {
          scrollFieldIntoView(getFormElement(), field)
        })
      }
    }

    /**
     * 定位第一个含错误消息的字段（validate / submit 失败时自动触发）
     */
    function revealFirstErrorField(result: SFormValidateResult): void {
      for (const [field, messages] of Object.entries(result.fields)) {
        if (messages.errorMessages.length > 0) {
          revealField(field)
          return
        }
      }
    }

    async function validate(
      options?: SFormValidateOptions,
    ): Promise<SFormValidateResult> {
      if (!formRef.value) {
        reportError(
          'validate() 调用时表单尚未挂载，本次校验被跳过（请检查表单的渲染条件与调用时序）',
        )
        return { fields: {}, valid: true }
      }
      const result = await stateStore.validateFields(options)
      if (!result.valid) {
        revealFirstErrorField(result)
      }
      return result
    }

    async function submit(): Promise<SFormValues> {
      const result = await validate()
      if (!result.valid) {
        return Promise.reject(result)
      }
      const snapshot = snapshotValues()
      emit('submit', snapshot)
      return snapshot
    }

    function reset(): void {
      for (const key of Object.keys(values)) delete values[key]
      applyDefaults()
      emitValues()
      stateStore.resetStates()
      if (formRef.value) {
        adapter.clearValidate(formRef.value)
      }
    }

    function getValues(): SFormValues {
      return snapshotValues()
    }

    function setValues(partial: SFormValues): void {
      for (const [key, value] of Object.entries(partial)) {
        setByPath(values, key, value)
        clearMessagesByPath(key)
      }
      emitValues()
    }

    function clearFormValidate(fields?: string[]) {
      stateStore.clearFieldStates(fields)
      if (formRef.value) {
        adapter.clearValidate(formRef.value, fields)
      }
    }

    function getFieldRef(field: string): unknown {
      return fieldRefs.get(field)
    }

    /* ---------------- 提供上下文 / 暴露方法 ---------------- */

    function collectFieldRef(field: string, instance: unknown) {
      if (instance == null) {
        fieldRefs.delete(field)
      } else {
        fieldRefs.set(field, instance)
      }
    }

    provide(
      SFormContextKey,
      reactive({
        // adapter 内含组件定义，标记 raw 避免被深度代理
        adapter: markRaw(adapter),
        collectFieldRef,
        disabled: formDisabled,
        fieldStates: stateStore.fieldStates,
        markFieldBlur: stateStore.markFieldBlur,
        markFieldInput: stateStore.markFieldInput,
        readonly: formReadonly,
        requiredMarkPinned: computed(() => {
          const pinned = props.formProps.requiredMark
          if (typeof pinned === 'boolean') {
            return pinned
          }
          return undefined
        }),
        setFieldValue,
        showMessage,
        slots,
        values,
      }),
    )

    expose({
      clearValidate: clearFormValidate,
      getFieldError(field: string): string[] {
        return [...stateStore.getFieldState(field).errorMessages]
      },
      getFieldRef,
      getFieldsError(fields?: string[]): Record<string, string[]> {
        const targetFields =
          fields ?? Object.keys(stateStore.fieldStates)
        const errorMap: Record<string, string[]> = {}
        for (const field of targetFields) {
          const errors = stateStore.getFieldState(field).errorMessages
          if (errors.length > 0) {
            errorMap[field] = [...errors]
          }
        }
        return errorMap
      },
      getFieldState: stateStore.getFieldState,
      getFieldWarnings(field: string): string[] {
        return [...stateStore.getFieldState(field).warningMessages]
      },
      getValues,
      isFieldsTouched: stateStore.isFieldsTouched,
      isFieldTouched: stateStore.isFieldTouched,
      reset,
      revealField,
      setFieldState: stateStore.setFieldState,
      setFieldValue,
      setValues,
      submit,
      validate,
      validateFields: validate,
    })

    return () => {
      const { component: LayoutComponent, params: layoutParams } =
        rootLayout.value
      const mergedFormProps = {
        ...props.formProps,
        disabled: formDisabled.value,
        readonly: formReadonly.value,
      }
      const layoutVNode = LayoutComponent
        ? h(LayoutComponent, {
            items: layoutItems.value,
            ref: (instance: unknown) => {
              layoutRef.value = (instance as null | SFormLayoutHandle) ?? null
            },
            ...layoutParams,
          })
        : null
      return h(
        adapter.form,
        {
          ref: formRef,
          ...adapter.formBindings(values, mergedFormProps),
        },
        { default: () => [layoutVNode, slots.default?.()] },
      )
    }
  },
})
