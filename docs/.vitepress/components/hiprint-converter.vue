<script setup lang="ts">
import type { PrintDocument } from '@printstack/print-studio'
import type { HiprintConversionWarning } from '@printstack/print-studio/hiprint'

import { trans } from '@printstack/print-studio'
import { convertHiprintTemplate } from '@printstack/print-studio/hiprint'
import { computed, nextTick, ref } from 'vue'

type ConverterStatus = 'converting' | 'error' | 'idle' | 'success'

const conversionErrorKeys: Record<string, string> = {
  'hiprint.invalid-json': 'app.templateConverter.invalidJson',
  'hiprint.invalid-panel': 'app.templateConverter.invalidPanel',
  'hiprint.invalid-template': 'app.templateConverter.invalidTemplate',
}

const inputJson = ref(JSON.stringify(createSampleTemplate(), null, 2))
const outputJson = ref('')
const conversionError = ref('')
const inputError = ref('')
const warnings = ref<HiprintConversionWarning[]>([])
const documentResult = ref<PrintDocument | undefined>()
const status = ref<ConverterStatus>('idle')
const feedback = ref('')
const fileInput = ref<HTMLInputElement>()
let inputRevision = 0

const elementCount = computed(() => {
  const result = documentResult.value
  if (!result) {
    return 0
  }
  return (
    result.pages.reduce((total, page) => total + page.elements.length, 0) +
    (result.templates?.reduce(
      (total, template) => total + template.page.elements.length,
      0,
    ) ?? 0)
  )
})

const pageCount = computed(() => documentResult.value?.pages.length ?? 0)

const canConvert = computed(() => inputJson.value.trim().length > 0)

const statusLabel = computed(() => {
  if (status.value === 'converting') {
    return trans('app.templateConverter.convertingStatus')
  }
  if (status.value === 'success') {
    return trans('app.templateConverter.successStatus')
  }
  if (status.value === 'error') {
    return trans('app.templateConverter.errorStatus')
  }
  return trans('app.templateConverter.idleStatus')
})

function createSampleTemplate() {
  return {
    panels: [
      {
        height: 148,
        name: trans('app.templateConverter.sampleName'),
        printElements: [
          {
            options: {
              field: 'product.name',
              fontSize: 14,
              height: 24,
              left: 18,
              title: trans('app.templateConverter.sampleFieldTitle'),
              top: 18,
              width: 250,
            },
            tid: 'defaultModule.text',
          },
          {
            options: {
              height: 34,
              left: 18,
              title: '1234567890',
              top: 52,
              width: 180,
            },
            printElementType: { type: 'barcode' },
            tid: 'custom.barcode',
          },
          {
            options: {
              height: 52,
              left: 18,
              top: 96,
              width: 260,
            },
            printElementType: { type: 'rect' },
            tid: 'custom.rect',
          },
        ],
        width: 240,
      },
    ],
  }
}

function clearResult(): void {
  outputJson.value = ''
  conversionError.value = ''
  warnings.value = []
  documentResult.value = undefined
}

function handleInputChange(): void {
  inputRevision += 1
  clearResult()
  feedback.value = ''
  inputError.value = ''
  status.value = 'idle'
}

function loadSample(): void {
  inputJson.value = JSON.stringify(createSampleTemplate(), null, 2)
  handleInputChange()
  feedback.value = trans('app.templateConverter.loadedSample')
}

function resetInput(): void {
  inputJson.value = ''
  handleInputChange()
  feedback.value = trans('app.templateConverter.clearedInput')
}

function formatInput(): void {
  try {
    const parsed: unknown = JSON.parse(inputJson.value)
    const formatted = JSON.stringify(parsed, null, 2)
    if (formatted !== inputJson.value) {
      inputJson.value = formatted
      handleInputChange()
    }
    inputError.value = ''
    feedback.value = trans('app.templateConverter.formattedJson')
  } catch {
    feedback.value = ''
    inputError.value = trans('app.templateConverter.cannotFormat')
  }
}

async function handleFilePicked(event: Event): Promise<void> {
  const target = event.target
  if (!(target instanceof HTMLInputElement) || !target.files?.length) {
    return
  }

  const file = target.files[0]
  const revision = ++inputRevision
  try {
    const content = await file.text()
    if (revision !== inputRevision) {
      return
    }
    inputJson.value = content
    handleInputChange()
    feedback.value = trans('app.templateConverter.importedFile', {
      name: file.name,
    })
  } catch {
    if (revision !== inputRevision) {
      return
    }
    clearResult()
    feedback.value = ''
    conversionError.value = trans('app.templateConverter.unreadableFile')
    status.value = 'error'
  } finally {
    target.value = ''
  }
}

function openFilePicker(): void {
  fileInput.value?.click()
}

async function convertTemplate(): Promise<void> {
  if (status.value === 'converting') {
    return
  }
  if (!canConvert.value) {
    conversionError.value = trans('app.templateConverter.missingInput')
    status.value = 'error'
    return
  }

  clearResult()
  feedback.value = ''
  status.value = 'converting'
  const revision = inputRevision
  const input = inputJson.value
  await nextTick()

  if (revision !== inputRevision) {
    return
  }

  try {
    const result = convertHiprintTemplate(input)
    outputJson.value = JSON.stringify(result.document, null, 2)
    documentResult.value = result.document
    warnings.value = result.warnings
    status.value = 'success'
    feedback.value = result.warnings.length
      ? trans('app.templateConverter.successWithWarnings', {
          count: result.warnings.length,
        })
      : trans('app.templateConverter.readyToSave')
  } catch (error) {
    status.value = 'error'
    if (
      error instanceof Error &&
      'code' in error &&
      typeof error.code === 'string' &&
      Object.hasOwn(conversionErrorKeys, error.code)
    ) {
      conversionError.value = trans(conversionErrorKeys[error.code])
    } else if (error instanceof Error) {
      conversionError.value = error.message
    } else {
      conversionError.value = trans('app.templateConverter.conversionFailed')
    }
  }
}

async function copyOutput(): Promise<void> {
  if (!outputJson.value) {
    return
  }

  const revision = inputRevision
  try {
    await navigator.clipboard.writeText(outputJson.value)
    if (revision === inputRevision) {
      feedback.value = trans('app.templateConverter.copied')
    }
  } catch {
    if (revision === inputRevision) {
      feedback.value = trans('app.templateConverter.copyFailed')
    }
  }
}

function saveOutput(): void {
  if (!outputJson.value) {
    return
  }

  const blob = new Blob([outputJson.value], {
    type: 'application/json;charset=utf-8',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'print-studio-template.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
  feedback.value = trans('app.templateConverter.saved')
}
</script>

<template>
  <section
    class="ps-hiprint-converter"
    aria-labelledby="hiprint-converter-title"
  >
    <header class="ps-hiprint-converter__intro">
      <h1 id="hiprint-converter-title">
        {{ trans('app.templateConverter.pageTitle') }}
      </h1>
      <p>{{ trans('app.templateConverter.inputDescription') }}</p>
      <p>
        {{ trans('app.templateConverter.localProcessing') }}
      </p>
    </header>

    <div class="ps-hiprint-converter__workspace">
      <section
        class="ps-hiprint-converter__card ps-hiprint-converter__card--input"
      >
        <div class="ps-hiprint-converter__card-header">
          <div>
            <h2>{{ trans('app.templateConverter.inputHeading') }}</h2>
          </div>
          <div class="ps-hiprint-converter__toolbar">
            <button
              type="button"
              class="ps-hiprint-converter__ghost-button"
              :disabled="!inputJson.trim()"
              @click="formatInput"
            >
              {{ trans('app.templateConverter.formatButton') }}
            </button>
            <button
              type="button"
              class="ps-hiprint-converter__ghost-button"
              @click="loadSample"
            >
              {{ trans('app.templateConverter.sampleButton') }}
            </button>
            <button
              type="button"
              class="ps-hiprint-converter__ghost-button"
              @click="openFilePicker"
            >
              {{ trans('app.templateConverter.importButton') }}
            </button>
            <button
              type="button"
              class="ps-hiprint-converter__ghost-button"
              @click="resetInput"
            >
              {{ trans('app.templateConverter.clearButton') }}
            </button>
            <input
              ref="fileInput"
              class="ps-hiprint-converter__file-input"
              type="file"
              accept="application/json,.json"
              @change="handleFilePicked"
            />
          </div>
        </div>
        <div class="ps-hiprint-converter__editor-wrap">
          <textarea
            v-model="inputJson"
            class="ps-hiprint-converter__editor"
            spellcheck="false"
            :aria-label="trans('app.templateConverter.inputLabel')"
            :placeholder="trans('app.templateConverter.inputPlaceholder')"
            @input="handleInputChange"
            @keydown.ctrl.enter.prevent="convertTemplate"
            @keydown.meta.enter.prevent="convertTemplate"
          ></textarea>
          <span class="ps-hiprint-converter__editor-hint">
            {{ trans('app.templateConverter.shortcutHint') }}
          </span>
        </div>
        <div
          v-if="inputError"
          class="ps-hiprint-converter__input-error"
          role="alert"
        >
          {{ inputError }}
        </div>
      </section>

      <section
        class="ps-hiprint-converter__card ps-hiprint-converter__card--output"
      >
        <div class="ps-hiprint-converter__card-header">
          <div>
            <h2>{{ trans('app.templateConverter.outputHeading') }}</h2>
          </div>
          <div class="ps-hiprint-converter__toolbar">
            <button
              type="button"
              class="ps-hiprint-converter__ghost-button"
              :disabled="!outputJson"
              @click="copyOutput"
            >
              {{ trans('app.templateConverter.copyButton') }}
            </button>
            <button
              type="button"
              class="ps-hiprint-converter__primary-button ps-hiprint-converter__primary-button--compact"
              :disabled="!outputJson"
              @click="saveOutput"
            >
              {{ trans('app.templateConverter.downloadButton') }}
            </button>
          </div>
        </div>
        <div v-if="outputJson" class="ps-hiprint-converter__output-wrap">
          <pre
            class="ps-hiprint-converter__output"
          ><code>{{ outputJson }}</code></pre>
        </div>
        <div v-else class="ps-hiprint-converter__empty-output">
          <div class="ps-hiprint-converter__empty-icon">↗</div>
          <strong>{{ trans('app.templateConverter.emptyOutput') }}</strong>
          <span>{{ trans('app.templateConverter.emptyOutputHint') }}</span>
        </div>
      </section>
    </div>

    <div class="ps-hiprint-converter__action-row">
      <div
        class="ps-hiprint-converter__status"
        :class="`ps-hiprint-converter__status--${status}`"
        aria-live="polite"
      >
        <span class="ps-hiprint-converter__status-dot"></span>
        <span>{{ statusLabel }}</span>
      </div>
      <button
        class="ps-hiprint-converter__primary-button"
        type="button"
        :disabled="status === 'converting' || !canConvert"
        @click="convertTemplate"
      >
        <span
          v-if="status === 'converting'"
          class="ps-hiprint-converter__spinner"
          aria-hidden="true"
        ></span>
        {{
          status === 'converting'
            ? trans('app.templateConverter.convertingButton')
            : trans('app.templateConverter.convertButton')
        }}
      </button>
    </div>

    <div
      v-if="status === 'success'"
      class="ps-hiprint-converter__result-bar"
      role="status"
    >
      <div class="ps-hiprint-converter__result-icon">✓</div>
      <div class="ps-hiprint-converter__result-copy">
        <strong>
          {{ feedback || trans('app.templateConverter.successStatus') }}
        </strong>
        <span>{{ trans('app.templateConverter.checkResult') }}</span>
      </div>
      <div class="ps-hiprint-converter__stats">
        <span>
          <b>{{ pageCount }}</b>
          {{ trans('app.templateConverter.pages') }}
        </span>
        <span>
          <b>{{ elementCount }}</b>
          {{ trans('app.templateConverter.elements') }}
        </span>
        <span>
          <b>{{ warnings.length }}</b>
          {{ trans('app.templateConverter.warnings') }}
        </span>
      </div>
    </div>

    <div
      v-if="status === 'error'"
      class="ps-hiprint-converter__error-bar"
      role="alert"
    >
      <div class="ps-hiprint-converter__error-icon">!</div>
      <div>
        <strong>{{ trans('app.templateConverter.errorHeading') }}</strong>
        <span>
          {{ conversionError || trans('app.templateConverter.checkInput') }}
        </span>
      </div>
    </div>

    <section v-if="warnings.length" class="ps-hiprint-converter__warnings">
      <div class="ps-hiprint-converter__warning-heading">
        <h2>{{ trans('app.templateConverter.warningsHeading') }}</h2>
        <span class="ps-hiprint-converter__source-caption">
          {{
            trans('app.templateConverter.warningCount', {
              count: warnings.length,
            })
          }}
        </span>
      </div>
      <div
        class="ps-hiprint-converter__warning-list"
        role="region"
        :aria-label="trans('app.templateConverter.warningsLabel')"
        tabindex="0"
      >
        <details
          v-for="(warning, index) in warnings"
          :key="index"
          class="ps-hiprint-converter__warning"
        >
          <summary>
            <span>{{ warning.message }}</span>
          </summary>
          <code>{{ warning.path }}</code>
        </details>
      </div>
    </section>

    <p
      v-if="feedback && status !== 'success'"
      class="ps-hiprint-converter__feedback"
      aria-live="polite"
    >
      {{ feedback }}
    </p>
  </section>
</template>

<style>
.ps-hiprint-converter {
  --converter-ink: #1f2a37;
  --converter-muted: #718096;
  --converter-line: #dce4ef;
  --converter-brand: #146cfa;
  --converter-brand-soft: #eef5ff;
  --converter-success: #159570;
  --converter-danger: #d94a4a;
  margin: 32px 0 48px;
  color: var(--converter-ink);
}

.ps-hiprint-converter__intro {
  margin-bottom: 24px;
}

.ps-hiprint-converter .ps-hiprint-converter__intro h1 {
  margin: 0 0 12px;
  font-size: 30px;
}

.ps-hiprint-converter .ps-hiprint-converter__intro p {
  margin: 6px 0;
  color: var(--converter-muted);
  font-size: 14px;
  line-height: 1.6;
}

.dark .ps-hiprint-converter {
  --converter-ink: #e3e9f2;
  --converter-muted: #a8b6c6;
  --converter-line: #344052;
  --converter-brand: #6faaff;
  --converter-brand-soft: #1b2a41;
  --converter-success: #62d7b1;
  --converter-danger: #ff9393;
}

.dark .ps-hiprint-converter__empty-output {
  background: #171e28;
}

.dark .ps-hiprint-converter__result-bar {
  border-color: #27644f;
  background: #18342c;
}

.dark .ps-hiprint-converter__error-bar {
  border-color: #7b454a;
  background: #3b2228;
}

.ps-hiprint-converter__warnings {
  padding: 24px;
  border: 1px solid var(--converter-line);
  border-radius: 14px;
  background: var(--vp-c-bg);
}

.ps-hiprint-converter__card-header,
.ps-hiprint-converter__action-row,
.ps-hiprint-converter__result-bar,
.ps-hiprint-converter__error-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.ps-hiprint-converter .ps-hiprint-converter__card-header h2,
.ps-hiprint-converter .ps-hiprint-converter__warning-heading h2 {
  margin: 0;
  padding-top: 0;
  border-top: 0;
  font-size: 16px;
  letter-spacing: -0.02em;
  line-height: 1.5;
}

.ps-hiprint-converter__source-caption {
  color: var(--converter-muted);
  font-size: 12px;
}

.ps-hiprint-converter button:focus-visible,
.ps-hiprint-converter__editor:focus-visible,
.ps-hiprint-converter__warning-list:focus-visible,
.ps-hiprint-converter__warning summary:focus-visible {
  outline: 2px solid var(--converter-brand);
  outline-offset: 2px;
}

.ps-hiprint-converter__workspace {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 16px;
  margin-top: 16px;
}

.ps-hiprint-converter__card {
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--converter-line);
  border-radius: 14px;
  background: var(--vp-c-bg);
}

.ps-hiprint-converter__card-header {
  padding: 18px 20px;
  border-bottom: 1px solid var(--converter-line);
  background: var(--vp-c-bg-soft);
}

.ps-hiprint-converter__toolbar {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 7px;
}

.ps-hiprint-converter button {
  font: inherit;
}

.ps-hiprint-converter__ghost-button,
.ps-hiprint-converter__primary-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 34px;
  padding: 0 13px;
  border-radius: 7px;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  transition: 0.18s ease;
}

.ps-hiprint-converter__ghost-button {
  border: 1px solid var(--converter-line);
  background: var(--vp-c-bg);
  color: var(--converter-muted);
}

.ps-hiprint-converter__ghost-button:hover:not(:disabled) {
  border-color: #9bbfff;
  color: var(--converter-brand);
}

.ps-hiprint-converter__primary-button {
  min-width: 126px;
  border: 1px solid var(--converter-brand);
  background: var(--converter-brand);
  color: #fff;
  box-shadow: 0 8px 18px rgba(20, 108, 250, 0.2);
}

.ps-hiprint-converter__primary-button:hover:not(:disabled) {
  background: #075bdd;
  transform: translateY(-1px);
}

.ps-hiprint-converter__primary-button--compact {
  min-width: auto;
}

.ps-hiprint-converter button:disabled {
  cursor: not-allowed;
  opacity: 0.45;
  box-shadow: none;
}

.ps-hiprint-converter__file-input {
  display: none;
}

.ps-hiprint-converter__editor-wrap,
.ps-hiprint-converter__output-wrap {
  position: relative;
  height: 395px;
}

.ps-hiprint-converter__editor,
.ps-hiprint-converter__output {
  display: block;
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 20px;
  border: 0;
  outline: 0;
  background: #0f1723;
  color: #d9e5f5;
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
  line-height: 1.7;
  resize: none;
  tab-size: 2;
}

.ps-hiprint-converter__output {
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-word;
}

.ps-hiprint-converter__editor::placeholder {
  color: #65758b;
}

.ps-hiprint-converter__editor-hint {
  position: absolute;
  right: 16px;
  bottom: 12px;
  color: #71839b;
  font-size: 10px;
  pointer-events: none;
}

.ps-hiprint-converter__input-error {
  padding: 10px 20px;
  background: var(--vp-c-bg-soft);
  color: var(--converter-danger);
  font-size: 12px;
}

.ps-hiprint-converter__empty-output {
  display: grid;
  place-items: center;
  align-content: center;
  gap: 8px;
  height: 395px;
  padding: 20px;
  background: #f8fafc;
  color: var(--converter-muted);
  text-align: center;
}

.ps-hiprint-converter__empty-output strong {
  color: var(--converter-ink);
  font-size: 13px;
}

.ps-hiprint-converter__empty-output span {
  font-size: 11px;
}

.ps-hiprint-converter__empty-icon {
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  margin-bottom: 4px;
  border-radius: 12px;
  background: var(--converter-brand-soft);
  color: var(--converter-brand);
  font-size: 22px;
}

.ps-hiprint-converter__action-row {
  margin-top: 16px;
  padding: 13px 16px 13px 18px;
  border: 1px solid var(--converter-line);
  border-radius: 10px;
  background: var(--vp-c-bg-soft);
}

.ps-hiprint-converter__status {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--converter-muted);
  font-size: 12px;
  font-weight: 700;
}

.ps-hiprint-converter__status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #a9b7c7;
}

.ps-hiprint-converter__status--converting .ps-hiprint-converter__status-dot {
  background: #e2a43b;
  box-shadow: 0 0 0 4px rgba(226, 164, 59, 0.14);
}

.ps-hiprint-converter__status--success {
  color: var(--converter-success);
}

.ps-hiprint-converter__status--success .ps-hiprint-converter__status-dot {
  background: var(--converter-success);
  box-shadow: 0 0 0 4px rgba(21, 149, 112, 0.13);
}

.ps-hiprint-converter__status--error {
  color: var(--converter-danger);
}

.ps-hiprint-converter__status--error .ps-hiprint-converter__status-dot {
  background: var(--converter-danger);
  box-shadow: 0 0 0 4px rgba(217, 74, 74, 0.13);
}

.ps-hiprint-converter__spinner {
  width: 13px;
  height: 13px;
  border: 2px solid rgba(255, 255, 255, 0.4);
  border-top-color: #fff;
  border-radius: 50%;
  animation: hiprint-converter-spin 0.7s linear infinite;
}

.ps-hiprint-converter__result-bar,
.ps-hiprint-converter__error-bar {
  justify-content: flex-start;
  margin-top: 12px;
  padding: 14px 16px;
  border-radius: 10px;
}

.ps-hiprint-converter__result-bar {
  border: 1px solid #b9eadb;
  background: #f0fcf8;
}

.ps-hiprint-converter__error-bar {
  border: 1px solid #f2c2c2;
  background: #fff6f6;
  color: var(--converter-danger);
}

.ps-hiprint-converter__result-icon,
.ps-hiprint-converter__error-icon {
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  font-weight: 800;
}

.ps-hiprint-converter__result-icon {
  background: #c9f3e7;
  color: var(--converter-success);
}

.ps-hiprint-converter__error-icon {
  background: #fbd6d6;
}

.ps-hiprint-converter__result-copy,
.ps-hiprint-converter__error-bar > div:last-child {
  display: grid;
  gap: 3px;
  min-width: 0;
}

.ps-hiprint-converter__result-copy strong,
.ps-hiprint-converter__error-bar strong {
  font-size: 12px;
}

.ps-hiprint-converter__result-copy span,
.ps-hiprint-converter__error-bar span {
  color: var(--converter-muted);
  font-size: 11px;
}

.ps-hiprint-converter__stats {
  display: flex;
  gap: 17px;
  margin-left: auto;
  color: var(--converter-muted);
  font-size: 11px;
}

.ps-hiprint-converter__stats b {
  color: var(--converter-ink);
  font-size: 15px;
}

.ps-hiprint-converter__warnings {
  margin-top: 14px;
  padding: 12px;
}

.ps-hiprint-converter__warning-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}

.ps-hiprint-converter .ps-hiprint-converter__warning-heading h2 {
  font-size: 14px;
}

.ps-hiprint-converter__warning-list {
  display: grid;
  gap: 6px;
  max-height: min(220px, 35vh);
  overflow-y: auto;
  overscroll-behavior-y: contain;
  scrollbar-gutter: stable;
}

.ps-hiprint-converter__warning {
  border: 1px solid var(--converter-line);
  border-radius: 8px;
  background: var(--vp-c-bg-soft);
}

.ps-hiprint-converter .ps-hiprint-converter__warning summary {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 0;
  padding: 6px 8px;
  color: var(--converter-muted);
  font-size: 11px;
  line-height: 1.45;
  cursor: pointer;
  list-style: none;
}

.ps-hiprint-converter__warning summary::-webkit-details-marker {
  display: none;
}

.ps-hiprint-converter .ps-hiprint-converter__warning code {
  display: block;
  margin: 0;
  padding: 0 8px 6px;
  background: transparent;
  overflow-wrap: anywhere;
  color: var(--converter-muted);
  font-family: var(--vp-font-family-mono);
  font-size: 10px;
  line-height: 1.45;
}

.ps-hiprint-converter__feedback {
  margin-top: 10px !important;
  color: var(--converter-muted);
  font-size: 11px;
  text-align: right;
}

@keyframes hiprint-converter-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 760px) {
  .ps-hiprint-converter__workspace {
    grid-template-columns: 1fr;
  }

  .ps-hiprint-converter__card-header,
  .ps-hiprint-converter__action-row,
  .ps-hiprint-converter__result-bar {
    align-items: flex-start;
    flex-direction: column;
  }

  .ps-hiprint-converter__toolbar {
    justify-content: flex-start;
  }

  .ps-hiprint-converter__stats {
    margin-left: 0;
  }

  .ps-hiprint-converter__primary-button {
    width: 100%;
  }
}
</style>
