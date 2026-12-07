<script setup lang="ts">
import { computed, h, ref, watch } from 'vue'

import type {
  ActionProps,
  ButtonGroupClickContext,
} from '../../../components/button-group'
import type { SFormSchema, SFormValues } from '../../../components/s-form'
import type { DialogSession } from '../../stores/types'

import { BaseDialog } from '../../../components/base-dialog'
import { ButtonGroup } from '../../../components/button-group'
import { useClassPrefix } from '../../../composables/use-class-prefix'
import {
  NO_TEMPLATE_ID,
  resolveTemplateBackground,
} from '../../../core/document-model'
import { DesignerException } from '../../../core/errors'
import {
  getPageContentRect,
  resolvePageMargins,
} from '../../../core/page-layout'
import { PAGE_PRESETS } from '../../../core/types'
import { trans } from '../../../locales/runtime'
import { useDialogSession } from '../../composables/use-dialog-session'
import { useRestoredUiState } from '../../composables/use-restored-ui-state'
import { useEditorContext } from '../../context/editor-context'
import DesignerField from '../forms/designer-field.vue'
import DesignerForm from '../forms/designer-form.vue'
import HintText from '../ui/hint-text.vue'
import Icon from '../ui/icon.vue'

const bem = useClassPrefix()
const props = defineProps<{ session?: DialogSession }>()
const ctx = useEditorContext()
const store = ctx.store()
const { cancel, confirm, dialog, isActive } = useDialogSession(
  'page',
  () => props.session,
)
const validationRequested = ref(false)
const marginFields = [
  ['marginTop', 'height', 'bottom'],
  ['marginRight', 'width', 'left'],
  ['marginBottom', 'height', 'top'],
  ['marginLeft', 'width', 'right'],
] as const

/**
 * 页面设置草稿；预设与宽高联动，纸张方向由宽高派生。
 */
const values = ref<SFormValues>({
  background: '#ffffff',
  height: 297,
  marginBottom: 0,
  marginLeft: 0,
  marginRight: 0,
  marginTop: 0,
  name: '',
  preset: '',
  templateMode: NO_TEMPLATE_ID,
  width: 210,
})

const schema = computed<SFormSchema>(() => {
  const {
    height,
    orientation,
    preset: selectedPreset,
    width,
  } = formValues.value
  return [
    {
      field: 'name',
      label: trans('designer.pageDialog.nameLabel'),
      type: 'input',
    },
    ...(isTemplatePage.value ? [] : [templateField.value]),
    {
      field: 'preset',
      label: trans('designer.pageDialog.presetLabel'),
      props: {
        disabled: inheritedTemplate.value !== undefined,
        onChange: onPresetChange,
        options: [
          { label: trans('designer.pageDialog.customPresetOption'), value: '' },
          ...PAGE_PRESETS.map((preset) => {
            const key = toCombo(preset.width, preset.height)
            const isSwappedPreset =
              selectedPreset === key && toCombo(height, width) === key
            const size = isSwappedPreset
              ? `${width} × ${height}`
              : `${preset.width} × ${preset.height}`
            return {
              label: `${preset.label}（${size} mm）`,
              value: key,
            }
          }),
        ],
      },
      type: 'select',
    },
    {
      field: 'orientation',
      label: trans('designer.pageDialog.orientationLabel'),
      props: {
        disabled: inheritedTemplate.value !== undefined || !orientation,
        label: trans('designer.pageDialog.orientationLabel'),
        onChange: onOrientationChange,
        options: [
          {
            icon: 'paper-portrait',
            label: trans('designer.pageDialog.portraitOption'),
            value: 'portrait',
          },
          {
            icon: 'paper-landscape',
            label: trans('designer.pageDialog.landscapeOption'),
            value: 'landscape',
          },
        ],
        showLabels: true,
      },
      type: 'iconChoiceField',
    },
    {
      field: 'width',
      label: trans('designer.pageDialog.widthLabel'),
      props: {
        disabled: inheritedTemplate.value !== undefined,
        max: 2000,
        min: 10,
        onChange: function (value: unknown) {
          return syncPreset(Number(value) || 210, values.value.height)
        },
        step: 1,
        suffix: trans('designer.pageDialog.distanceUnit'),
        theme: 'normal',
      },
      type: 'validatedNumber',
    },
    {
      field: 'height',
      label: trans('designer.pageDialog.heightLabel'),
      props: {
        disabled: inheritedTemplate.value !== undefined,
        max: 2000,
        min: 10,
        onChange: function (value: unknown) {
          return syncPreset(values.value.width, Number(value) || 297)
        },
        step: 1,
        suffix: trans('designer.pageDialog.distanceUnit'),
        theme: 'normal',
      },
      type: 'validatedNumber',
    },
    {
      field: 'background',
      label: trans('designer.pageDialog.backgroundLabel'),
      props: {
        disabled: inheritedTemplate.value !== undefined,
        resetValue: '#ffffff',
      },
      type: 'colorField',
    },
    ...marginFields.map(([field, dimension, opposite]): SFormSchema[number] => {
      return {
        field,
        label: trans(`designer.pageDialog.${field}Label`),
        props: {
          disabled: inheritedTemplate.value !== undefined,
          exclusiveMax:
            pageLayout.value[dimension] -
            (pageLayout.value.margins?.[opposite] ?? 0),
          min: 0,
          step: 0.5,
          suffix: trans('designer.pageDialog.distanceUnit'),
          theme: 'normal',
        },
        type: 'validatedNumber',
      }
    }),
  ]
})

const editingPage = computed(() => {
  const pageId = dialog.value.pageId
  if (!pageId) {
    return null
  }
  return store.scope.get(pageId) ?? store.page.get(pageId) ?? null
})

const isTemplatePage = computed(() => {
  return !!editingPage.value && store.template.isContainer(editingPage.value.id)
})

const appliedTemplate = computed(() => {
  return editingPage.value && !isTemplatePage.value
    ? store.template.resolveFor(editingPage.value)
    : undefined
})

const availableTemplate = computed(() => {
  if (isTemplatePage.value) {
    return undefined
  }
  return (
    appliedTemplate.value ??
    store.template.resolveFor(
      { id: editingPage.value?.id },
      editingPage.value ? undefined : store.document.data.pages.length + 1,
    )
  )
})

const templateField = computed<SFormSchema[number]>(() => {
  return {
    field: 'templateMode',
    label: trans('designer.applyTemplateDialog.templateLabel'),
    props: {
      options: [
        ...(availableTemplate.value
          ? [
              {
                label: availableTemplate.value.name,
                value: availableTemplate.value.id,
              },
            ]
          : []),
        {
          label: trans('designer.pageDialog.noTemplateOption'),
          value: NO_TEMPLATE_ID,
        },
      ],
    },
    type: 'select',
  }
})

const inheritedTemplate = computed(() => {
  return values.value.templateMode === availableTemplate.value?.id
    ? availableTemplate.value
    : undefined
})

const formValues = computed<SFormValues>({
  get() {
    const template = inheritedTemplate.value
    if (!template) {
      const { height, width } = values.value
      return { ...values.value, orientation: getOrientation(width, height) }
    }
    const { height, width } = template.page
    const margins = resolvePageMargins(template.page.margins)
    return {
      ...values.value,
      background: resolveTemplateBackground(template),
      height,
      marginBottom: margins.bottom,
      marginLeft: margins.left,
      marginRight: margins.right,
      marginTop: margins.top,
      orientation: getOrientation(width, height),
      preset: getPreset(width, height),
      width,
    }
  },
  set(value) {
    if (inheritedTemplate.value) {
      values.value = {
        ...values.value,
        name: value.name,
        templateMode: value.templateMode,
      }
    } else {
      const draft = { ...value }
      delete draft.orientation
      values.value = draft
    }
  },
})

const pageLayout = computed(() => {
  const template = inheritedTemplate.value
  return {
    height:
      template?.page.height ??
      Math.min(2000, Math.max(10, Number(values.value.height) || 297)),
    margins: template
      ? template.page.margins
      : {
          bottom: Number(values.value.marginBottom ?? 0),
          left: Number(values.value.marginLeft ?? 0),
          right: Number(values.value.marginRight ?? 0),
          top: Number(values.value.marginTop ?? 0),
        },
    width:
      template?.page.width ??
      Math.min(2000, Math.max(10, Number(values.value.width) || 210)),
  }
})

const layoutError = computed(() => {
  try {
    getPageContentRect(pageLayout.value)
    return ''
  } catch (error) {
    if (!(error instanceof DesignerException)) {
      throw error
    }
    return error.userMessage
  }
})

const footerActions = computed<ActionProps[]>(() => {
  return [
    {
      id: 'cancel',
      slots: { icon: () => [h(Icon, { class: 'h-3.5 w-3.5', name: 'close' })] },
      text: trans('designer.pageDialog.cancelButton'),
      theme: 'default',
      variant: 'outline',
    },
    {
      id: 'apply',
      slots: {
        icon: () => [
          h(Icon, {
            class: 'h-3.5 w-3.5',
            name: editingPage.value ? 'check' : 'plus',
          }),
        ],
      },
      text: editingPage.value
        ? trans('designer.pageDialog.applyButton')
        : trans('designer.pageDialog.addButton'),
      theme: 'primary',
      variant: 'base',
    },
  ]
})

function toCombo(width: unknown, height: unknown): string {
  return `${Number(width) || 0}x${Number(height) || 0}`
}

function getPreset(width: unknown, height: unknown): string {
  const combo = toCombo(width, height)
  const swapped = toCombo(height, width)
  const presets = PAGE_PRESETS.map((item) => toCombo(item.width, item.height))
  if (presets.includes(combo)) {
    return combo
  }
  return presets.includes(swapped) ? swapped : ''
}

/** 用宽高判断纸张方向；正方形没有方向。 */
function getOrientation(width: unknown, height: unknown): string | undefined {
  if (Number(width) === Number(height)) {
    return undefined
  }
  return Number(width) > Number(height) ? 'landscape' : 'portrait'
}

/** 切换方向只交换草稿中的宽高，保留各边页边距。 */
function onOrientationChange(value: number | string): void {
  const { height, width } = values.value
  const orientation = getOrientation(width, height)
  if (inheritedTemplate.value || !orientation || value === orientation) {
    return
  }
  values.value = {
    ...values.value,
    height: width,
    preset: getPreset(height, width),
    width: height,
  }
}

/** 宽高变化后回推 preset 字段：命中预设显示预设，否则回到「自定义」 */
function syncPreset(width: unknown, height: unknown): void {
  values.value = { ...values.value, preset: getPreset(width, height) }
}

function onPresetChange(value: unknown): void {
  const preset = PAGE_PRESETS.find((item) => {
    return toCombo(item.width, item.height) === value
  })
  if (preset) {
    values.value = {
      ...values.value,
      height: preset.height,
      width: preset.width,
    }
  }
}

function onFooterClick(context: ButtonGroupClickContext): void {
  if (context.id === 'cancel') {
    cancel()
  } else if (context.id === 'apply') {
    apply()
  }
}

function editTemplate(): void {
  const template = inheritedTemplate.value
  if (template) {
    void ctx.commands.dispatch('template.pageSetup', template.page.id)
  }
}

function apply(): void {
  if (!isActive.value) {
    return
  }

  const page = editingPage.value
  if (dialog.value.pageId !== undefined && !page) {
    cancel()
    return
  }

  validationRequested.value = true
  if (layoutError.value) {
    return
  }

  const { height, margins, width } = pageLayout.value
  const name =
    String(values.value.name ?? '').trim() ||
    trans('designer.pageDialog.defaultPageName')
  const backgroundPatch = inheritedTemplate.value
    ? {}
    : { background: String(values.value.background || '#ffffff') }
  const patch = { ...backgroundPatch, height, margins, name, width }
  if (page) {
    if (
      !isTemplatePage.value &&
      inheritedTemplate.value?.id !== appliedTemplate.value?.id
    ) {
      ctx.commands.invoke('page.update', page.id, {
        ...patch,
        templateId: inheritedTemplate.value ? undefined : NO_TEMPLATE_ID,
      })
    } else if (store.scope.get(page.id)) {
      ctx.commands.invoke('scope.updatePage', page.id, patch)
    } else {
      ctx.commands.invoke('page.update', page.id, patch)
    }
  } else {
    ctx.commands.invoke('page.create', width, height, name, {
      ...backgroundPatch,
      margins,
      templateId: inheritedTemplate.value ? undefined : NO_TEMPLATE_ID,
    })
  }
  confirm()
}

useRestoredUiState('values', (restored) => {
  if (restored && isActive.value) {
    values.value = { ...values.value, ...restored }
    syncPreset(values.value.width, values.value.height)
  }
})

watch(
  [() => dialog.value.name, () => dialog.value.pageId],
  ([name]) => {
    if (name !== 'page') {
      return
    }
    validationRequested.value = false
    const page = editingPage.value
    const layout = appliedTemplate.value?.page ?? page
    const width = layout ? layout.width : 210
    const height = layout ? layout.height : 297
    const margins = resolvePageMargins(layout?.margins)
    values.value = {
      background: appliedTemplate.value
        ? resolveTemplateBackground(appliedTemplate.value)
        : (page?.background ?? '#ffffff'),
      height,
      marginBottom: margins.bottom,
      marginLeft: margins.left,
      marginRight: margins.right,
      marginTop: margins.top,
      name: page
        ? page.name
        : trans('designer.pageDialog.numberedPageName', {
            pageNumber: store.document.data.pages.length + 1,
          }),
      preset: getPreset(width, height),
      templateMode:
        (page ? appliedTemplate.value?.id : availableTemplate.value?.id) ??
        NO_TEMPLATE_ID,
      width,
    }
  },
  { immediate: true },
)

watch(
  [isActive, () => dialog.value.pageId, editingPage],
  ([active, pageId, page]) => {
    if (active && pageId !== undefined && !page) {
      cancel()
    }
  },
  { immediate: true },
)
</script>

<template>
  <base-dialog
    :key="store.ui.restoreRevision"
    :visible="isActive"
    :title="
      editingPage
        ? trans('designer.pageDialog.editTitle')
        : trans('designer.pageDialog.createTitle')
    "
    :width="320"
    @close="cancel"
  >
    <designer-field
      v-if="inheritedTemplate"
      data-test-part="page-dialog__inheritance"
      :class="bem('page-dialog__inheritance')"
      :help="
        trans('designer.pageDialog.inheritedLayoutMessage', {
          templateName: inheritedTemplate.name,
        })
      "
    >
      <t-button variant="outline" theme="primary" @click="editTemplate">
        <template #icon><icon name="template" class="h-3.5 w-3.5" /></template>
        {{ trans('designer.pageDialog.editTemplateButton') }}
      </t-button>
    </designer-field>
    <designer-form v-model="formValues" :schema="schema" />
    <hint-text
      v-if="validationRequested && layoutError"
      class="mt-2"
      :class="bem('page-dialog__validation')"
      role="alert"
      variant="danger"
      :text="layoutError"
    />
    <template #footer>
      <button-group :actions="footerActions" @click="onFooterClick" />
    </template>
  </base-dialog>
</template>
