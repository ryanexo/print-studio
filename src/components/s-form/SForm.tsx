import type { PropType, VNodeChild } from 'vue'

import {
  computed,
  defineComponent,
  h,
  markRaw,
  nextTick,
  provide,
  reactive,
  ref,
  watch,
} from 'vue'

import './builtin'
import type { SFormValidateResult } from './adapter'
import type {
  SFormLayoutConfig,
  SFormLayoutHandle,
  SFormLayoutItem,
  SFormLayoutType,
  SFormSchema,
  SFormSchemaNode,
  SFormValues,
} from './types'

import { getSFormAdapter } from './adapter'
import { SFormContextKey } from './context'
import { reportError } from './diagnostics'
import FieldRenderer from './FieldRenderer'
import { getSFormLayout } from './registry'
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

    function emitValues() {
      emit('update:modelValue', snapshotValues())
    }

    function setFieldValue(field: string, value: unknown) {
      setByPath(values, field, value)
      emitValues()
    }

    /**
     * 受控语义：外部 modelValue 为唯一真值源，变化时整体对齐进内部——
     * 含删除外部已不存在的顶层 key，支持父组件整体重置 / 回填
     */
    function syncModelValue(incoming: SFormValues | undefined) {
      if (!incoming) {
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

    /* ---------------- 显隐（字段与分组统一按 id） ---------------- */

    function resolveHidden(node: SFormSchemaNode): boolean {
      const { hidden } = node
      if (typeof hidden === 'function') {
        return !!hidden({ values })
      }
      return !!hidden
    }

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

    async function validate(): Promise<SFormValidateResult> {
      if (!formRef.value) {
        reportError(
          'validate() 调用时表单尚未挂载，本次校验被跳过（请检查表单的渲染条件与调用时序）',
        )
        return true
      }
      const result = await adapter.validate(formRef.value)
      if (result !== true) {
        const field = adapter.getFirstErrorField(result)
        if (field) {
          revealField(field)
        }
      }
      return result
    }

    async function submit(): Promise<SFormValues> {
      const result = await validate()
      if (result === true) {
        const snapshot = snapshotValues()
        emit('submit', snapshot)
        return snapshot
      }
      return Promise.reject(result)
    }

    function reset(): void {
      for (const key of Object.keys(values)) delete values[key]
      applyDefaults()
      emitValues()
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
      }
      emitValues()
    }

    function clearFormValidate(fields?: string[]) {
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
        setFieldValue,
        slots,
        values,
      }),
    )

    expose({
      clearValidate: clearFormValidate,
      getFieldRef,
      getValues,
      reset,
      revealField,
      setFieldValue,
      setValues,
      submit,
      validate,
    })

    return () => {
      const { component: LayoutComponent, params: layoutParams } =
        rootLayout.value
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
        { ref: formRef, ...adapter.formBindings(values, props.formProps) },
        { default: () => [layoutVNode, slots.default?.()] },
      )
    }
  },
})
