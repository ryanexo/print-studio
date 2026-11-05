import type { PropType } from 'vue'

import {
  computed,
  defineComponent,
  h,
  markRaw,
  onUnmounted,
  provide,
  reactive,
  ref,
} from 'vue'

import { trans } from '@/locales/runtime'

import './builtin'
import type {
  SFormLayoutConfig,
  SFormLayoutHandle,
  SFormLayoutType,
  SFormSchema,
  SFormValidateOptions,
  SFormValidateResult,
  SFormValues,
} from './types'

import { getSFormAdapter } from './adapter'
import { SFormContextKey } from './context'
import { reportError } from './diagnostics'
import { buildSchemaIndex } from './schema'
import { createSFormStateStore } from './states'
import { useFormLayout } from './use-form-layout'
import { useFormModel } from './use-form-model'
import { getByPath } from './utils'

export default defineComponent({
  emits: {
    submit: (_value: SFormValues) => true,
    'update:modelValue': (_value: SFormValues) => true,
  },
  name: 'SForm',
  props: {
    disabled: { default: undefined, type: Boolean },
    formProps: {
      default: () => {
        return {}
      },
      type: Object as PropType<Record<string, unknown>>,
    },
    layout: {
      default: () => {
        return { type: 'grid' } as SFormLayoutConfig
      },
      type: [String, Object] as PropType<SFormLayoutConfig | SFormLayoutType>,
    },
    modelValue: {
      default: () => {
        return {}
      },
      type: Object as PropType<SFormValues>,
    },
    omitHiddenValues: { default: false, type: Boolean },
    readonly: { default: undefined, type: Boolean },
    schema: { required: true, type: Array as PropType<SFormSchema> },
  },
  setup(props, { emit, expose, slots }) {
    const fieldRefs = new Map<string, unknown>()
    const formRef = ref<unknown>(null)
    const adapter = getSFormAdapter()
    const model = useFormModel(
      props,
      (value) => emit('update:modelValue', value),
      clearMessagesByPath,
    )
    const schemaIndex = computed(() => buildSchemaIndex(props.schema))
    const stateStore = createSFormStateStore({
      adapter,
      getDependents(field) {
        return [...(schemaIndex.value.dependents.get(field) ?? [])]
      },
      getFields() {
        return [...schemaIndex.value.items.keys()]
      },
      getItem(field) {
        return schemaIndex.value.items.get(field)
      },
      getValue(field) {
        return getByPath(model.values, field)
      },
      getValues() {
        return model.values
      },
      isHidden(field) {
        const item = schemaIndex.value.items.get(field)
        return !item || model.isHidden(item)
      },
    })
    const layout = useFormLayout({
      getFormElement,
      getLayout: () => props.layout,
      getSchema: () => props.schema,
      isHidden: model.isHidden,
    })
    const formDisabled = computed(
      () => props.disabled ?? Boolean(props.formProps.disabled),
    )
    const formReadonly = computed(
      () => props.readonly ?? Boolean(props.formProps.readonly),
    )
    const showMessage = computed(() => {
      const pinned = props.formProps.showErrorMessage
      return typeof pinned === 'boolean' ? pinned : true
    })

    function clearMessagesByPath(path: string): void {
      for (const field of Object.keys(stateStore.fieldStates)) {
        if (field === path || field.startsWith(`${path}.`)) {
          stateStore.setFieldState(field, {
            errorMessages: [],
            warningMessages: [],
          })
        }
      }
    }

    function getFormElement(): HTMLElement | undefined {
      return (formRef.value as null | { $el?: HTMLElement })?.$el
    }

    async function validate(
      options?: SFormValidateOptions,
    ): Promise<SFormValidateResult> {
      if (!formRef.value) {
        reportError(trans('components.sForm.validationBeforeMount'))
        return { fields: {}, valid: true }
      }

      const result = await stateStore.validateFields(options)
      if (!result.valid) {
        layout.revealFirstErrorField(result)
      }
      return result
    }

    async function submit(): Promise<SFormValues> {
      const result = await validate()
      if (!result.valid) {
        return Promise.reject(result)
      }

      const snapshot = model.snapshotValues()
      emit('submit', snapshot)
      return snapshot
    }

    function reset(): void {
      model.resetValues()
      stateStore.resetStates()
      if (formRef.value) {
        adapter.clearValidate(formRef.value)
      }
    }

    function clearFormValidate(fields?: string[]): void {
      stateStore.clearFieldStates(fields)
      if (formRef.value) {
        adapter.clearValidate(formRef.value, fields)
      }
    }

    function getFieldRef(field: string): unknown {
      return fieldRefs.get(field)
    }

    function collectFieldRef(field: string, instance: unknown): void {
      if (instance == null) {
        fieldRefs.delete(field)
      } else {
        fieldRefs.set(field, instance)
      }
    }

    provide(
      SFormContextKey,
      reactive({
        adapter: markRaw(adapter),
        collectFieldRef,
        disabled: formDisabled,
        fieldStates: stateStore.fieldStates,
        markFieldBlur: stateStore.markFieldBlur,
        markFieldInput: stateStore.markFieldInput,
        readonly: formReadonly,
        requiredMarkPinned: computed(() => {
          const pinned = props.formProps.requiredMark
          return typeof pinned === 'boolean' ? pinned : undefined
        }),
        setFieldValue: model.setFieldValue,
        showMessage,
        slots,
        values: model.values,
      }),
    )

    expose({
      clearValidate: clearFormValidate,
      getFieldError(field: string): string[] {
        return [...stateStore.getFieldState(field).errorMessages]
      },
      getFieldRef,
      getFieldsError(fields?: string[]): Record<string, string[]> {
        const targetFields = fields ?? Object.keys(stateStore.fieldStates)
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
      getValues: model.snapshotValues,
      isFieldsTouched: stateStore.isFieldsTouched,
      isFieldTouched: stateStore.isFieldTouched,
      reset,
      revealField: layout.revealField,
      setFieldState: stateStore.setFieldState,
      setFieldValue: model.setFieldValue,
      setValues: model.setValues,
      submit,
      validate,
      validateFields: validate,
    })

    onUnmounted(() => {
      stateStore.dispose()
    })

    return () => {
      const { component: LayoutComponent, params: layoutParams } =
        layout.rootLayout.value
      const mergedFormProps = {
        ...props.formProps,
        disabled: formDisabled.value,
        readonly: formReadonly.value,
      }
      const layoutVNode = LayoutComponent
        ? h(LayoutComponent, {
            items: layout.layoutItems.value,
            ref: (instance: unknown) => {
              layout.layoutRef.value =
                (instance as null | SFormLayoutHandle) ?? null
            },
            ...layoutParams,
          })
        : null

      return h(
        adapter.form,
        {
          ref: formRef,
          ...adapter.formBindings(model.values, mergedFormProps),
        },
        { default: () => [layoutVNode, slots.default?.()] },
      )
    }
  },
})
