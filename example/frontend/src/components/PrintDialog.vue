<script setup lang="ts">
import { trans } from '@printstack/print-studio'

import { useWorkspaceContext } from '../composables/workspace-context'

const {
  closePreview,
  closePrintDialog,
  previewContainer,
  previewVisible,
  previewWarnings,
  printDialogVisible,
  printLoading,
  printOrders,
  printSelected,
  renderPrintPreview,
  selectedTemplateId,
  templates,
} = useWorkspaceContext()
</script>

<template>
  <div
    v-if="printDialogVisible"
    role="dialog"
    aria-modal="true"
    :aria-label="trans('example.print.dialogTitle')"
    class="example-dialog fixed inset-0 flex flex-col"
  >
    <div class="example-dialog__header flex items-center">
      <div>
        <strong>{{ trans('example.print.dialogTitle') }}</strong>
        <span>
          {{ trans('example.print.count', { count: printOrders.length }) }}
        </span>
      </div>
      <button
        class="example-dialog__close"
        type="button"
        :aria-label="trans('example.common.close')"
        @click="closePrintDialog"
      >
        ×
      </button>
    </div>
    <div class="example-print flex flex-1 min-h-0">
      <div class="example-print__config overflow-auto">
        <h3>{{ trans('example.print.settings') }}</h3>
        <label>
          {{ trans('example.print.template') }}
          <select v-model="selectedTemplateId" @change="closePreview">
            <option
              v-for="template in templates"
              :key="template.id"
              :value="template.id"
            >
              {{ template.name }}
            </option>
          </select>
        </label>
        <div class="example-print__summary">
          <div>
            <span>{{ trans('example.print.recordCount') }}</span>
            <strong>
              {{
                trans('example.print.quantity', { count: printOrders.length })
              }}
            </strong>
          </div>
        </div>
        <div class="example-print__records">
          <h4>{{ trans('example.print.records') }}</h4>
          <div
            v-for="order in printOrders"
            :key="order.id"
            class="example-print__record"
          >
            <span>{{ order.orderNo }}</span>
            <small>{{ order.productName }} · {{ order.operator }}</small>
          </div>
        </div>
        <button
          class="example-button example-button--preview"
          :disabled="printLoading || !selectedTemplateId"
          @click="renderPrintPreview"
        >
          {{
            trans(
              printLoading ? 'example.print.loading' : 'example.print.generate',
            )
          }}
        </button>
        <button
          class="example-button example-button--primary example-button--full block w-full"
          :disabled="printLoading || !selectedTemplateId"
          @click="printSelected"
        >
          {{ trans('example.print.print') }}
        </button>
        <p class="example-print__hint">
          {{ trans('example.print.hint') }}
        </p>
        <div
          v-if="previewWarnings.length"
          class="example-print__warnings"
          role="alert"
        >
          <strong>{{ trans('example.print.warnings') }}</strong>
          <p v-for="warning in previewWarnings" :key="warning">
            {{ warning }}
          </p>
        </div>
      </div>
      <div class="example-preview flex-1 min-w-0 relative">
        <div
          v-if="!previewVisible"
          class="example-preview__placeholder absolute inset-0 flex flex-col items-center justify-center"
        >
          <div class="example-preview__icon">▤</div>
          <strong>{{ trans('example.print.preview') }}</strong>
          <span>{{ trans('example.print.previewPlaceholder') }}</span>
        </div>
        <div
          ref="previewContainer"
          :class="{ invisible: !previewVisible }"
          class="example-preview__host w-full h-full"
        ></div>
      </div>
    </div>
  </div>
</template>
