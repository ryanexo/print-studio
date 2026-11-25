<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'

import { trans } from '@/renderer/locales/runtime'
import {
  ClientBadge,
  ClientButton,
  ClientCard,
  ClientHint,
} from '@/renderer/ui'
import { requiresTls } from '@/shared/connection-validation'

import type { useDesktopWorkspace } from '../../composables/use-desktop-workspace'
import type { ConnectionDraft } from '../../connection-draft'

import {
  createConnectionDraft,
  validateConnectionDraft,
} from '../../connection-draft'
import ConnectionField from './connection-field.vue'

/** 编辑连接配置并对照当前生效的监听状态。 */
const props = defineProps<{
  workspace: ReturnType<typeof useDesktopWorkspace>
}>()
const {
  configure,
  configuring,
  connectionDraft: draft,
  info,
  resetConnectionDraft,
  savedConfig,
  selectTlsFile,
  serviceStatus,
} = props.workspace
const form = ref<HTMLFormElement>()
const touched = ref<Partial<Record<keyof ConnectionDraft, boolean>>>({})
const submitted = ref(false)
const picking = ref<keyof ConnectionDraft>()
const pickerFailed = ref(false)
const validation = computed(
  () => draft.value && validateConnectionDraft(draft.value),
)
const dirty = computed(
  () =>
    savedConfig.value &&
    draft.value &&
    Object.entries(createConnectionDraft(savedConfig.value)).some(
      ([field, value]) =>
        draft.value?.[field as keyof ConnectionDraft] !== value,
    ),
)
const busy = computed(() => configuring.value || !!picking.value)
const localOnly = computed(
  () => draft.value && !requiresTls(draft.value.host.trim()),
)
const statusLabel = computed(
  () =>
    ({
      loading: 'client.workspace.statusLoading',
      running: 'client.configuration.running',
      unavailable: 'client.overview.unavailable',
    })[serviceStatus.value],
)

/** 仅在字段失焦或尝试提交后展示其当前错误。 */
function fieldError(field: keyof ConnectionDraft): string | undefined {
  const error = validation.value?.errors?.[field]
  if (error && (submitted.value || touched.value[field])) {
    return trans(`client.configuration.${error}`)
  }
}

/** 更新草稿中的网页来源原文。 */
function updateOrigins(value: string): void {
  if (draft.value) {
    draft.value.allowedOrigins = value
  }
}

/** 恢复已保存配置并清除表单反馈。 */
function reset(): void {
  resetConnectionDraft()
  touched.value = {}
  submitted.value = false
  pickerFailed.value = false
}

/** 选择 TLS 文件；取消不会覆盖当前路径。 */
async function browse(field: 'certificatePath' | 'keyPath'): Promise<void> {
  if (busy.value) {
    return
  }
  picking.value = field
  pickerFailed.value = false
  try {
    await selectTlsFile(field)
  } catch {
    pickerFailed.value = true
  } finally {
    picking.value = undefined
  }
}

/** 校验后才请求保存，并在提交失败时保留原始输入。 */
async function save(): Promise<void> {
  if (busy.value || !dirty.value) {
    return
  }
  pickerFailed.value = false
  submitted.value = true
  const config = validation.value?.config
  if (!config) {
    await nextTick()
    form.value?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
    return
  }
  if (await configure(config)) {
    touched.value = {}
    submitted.value = false
  }
}
</script>

<template>
  <client-hint v-if="!draft" empty>
    {{
      trans(
        serviceStatus === 'unavailable'
          ? 'client.overview.checkService'
          : 'client.configuration.loading',
      )
    }}
  </client-hint>
  <div
    v-else
    class="grid min-w-0 items-start gap-5 [@media(min-width:1060px)]:grid-cols-[minmax(0,1fr)_260px]"
  >
    <form
      ref="form"
      class="order-2 grid min-w-0 gap-3 [@media(min-width:1060px)]:order-1"
      novalidate
      @input="pickerFailed = false"
      @submit.prevent="save"
    >
      <client-card class="rounded-desktop border border-edge">
        <fieldset
          :disabled="busy"
          class="m-0 grid min-w-0 gap-5 border-0 p-0"
          :aria-busy="busy"
        >
          <section class="grid gap-4 px-5 pt-5">
            <div class="grid gap-1">
              <h2 class="m-0 text-sm font-semibold">
                {{ trans('client.configuration.listener') }}
              </h2>
              <p class="m-0 text-xs text-ink-muted">
                {{ trans('client.configuration.listenerHint') }}
              </p>
            </div>
            <div
              class="grid items-start gap-4 [@media(min-width:760px)]:grid-cols-[minmax(0,1fr)_160px]"
            >
              <connection-field
                v-model="draft.host"
                :error="fieldError('host')"
                :label="trans('client.configuration.listenAddress')"
                placeholder="127.0.0.1 / ::1"
                @blur="touched.host = true"
              />
              <connection-field
                v-model="draft.port"
                :error="fieldError('port')"
                :label="trans('client.configuration.port')"
                inputmode="numeric"
                placeholder="1–65535"
                @blur="touched.port = true"
              />
            </div>
          </section>
          <section class="grid gap-4 border-t border-edge px-5 pt-5">
            <div class="grid gap-1">
              <h2 class="m-0 text-sm font-semibold">
                {{ trans('client.configuration.tls') }}
              </h2>
              <p class="m-0 text-xs text-ink-muted">
                {{
                  trans(
                    localOnly
                      ? 'client.configuration.localTlsHint'
                      : 'client.configuration.remoteTlsHint',
                  )
                }}
              </p>
            </div>
            <t-alert v-if="pickerFailed" role="alert" theme="error">
              {{ trans('client.configuration.pickerFailed') }}
            </t-alert>
            <connection-field
              v-model="draft.certificatePath"
              :error="fieldError('certificatePath')"
              :label="trans('client.configuration.certificate')"
              @blur="touched.certificatePath = true"
            >
              <client-button
                :disabled="busy"
                :label="
                  trans(
                    picking === 'certificatePath'
                      ? 'client.configuration.picking'
                      : 'client.configuration.browseCertificate',
                  )
                "
                @click="browse('certificatePath')"
              />
            </connection-field>
            <connection-field
              v-model="draft.keyPath"
              :error="fieldError('keyPath')"
              :label="trans('client.configuration.key')"
              @blur="touched.keyPath = true"
            >
              <client-button
                :disabled="busy"
                :label="
                  trans(
                    picking === 'keyPath'
                      ? 'client.configuration.picking'
                      : 'client.configuration.browseKey',
                  )
                "
                @click="browse('keyPath')"
              />
            </connection-field>
          </section>
          <section class="border-t border-edge p-5">
            <connection-field
              :model-value="draft?.allowedOrigins ?? ''"
              :error="fieldError('allowedOrigins')"
              :hint="trans('client.configuration.originsHint')"
              :label="trans('client.configuration.allowedOrigins')"
              multiline
              placeholder="https://print.example.com"
              @blur="touched.allowedOrigins = true"
              @update:model-value="updateOrigins"
            />
          </section>
        </fieldset>
      </client-card>
      <t-alert
        v-if="dirty"
        :title="trans('client.configuration.unsaved')"
        role="status"
        theme="warning"
      >
        {{ trans('client.configuration.restartNotice') }}
      </t-alert>
      <footer
        class="flex flex-wrap justify-end gap-2 rounded-desktop border border-edge bg-panel-2 px-5 py-3"
      >
        <client-button
          :disabled="busy || !dirty"
          :label="trans('client.configuration.reset')"
          @click="reset"
        />
        <button
          class="min-h-8 rounded-desktop border-0 bg-accent px-3 font-medium text-white hover:opacity-90 disabled:cursor-default disabled:opacity-50"
          :disabled="busy || !dirty"
          type="submit"
        >
          {{
            trans(
              configuring
                ? 'client.configuration.saving'
                : 'client.configuration.save',
            )
          }}
        </button>
      </footer>
    </form>
    <client-card
      as="aside"
      class="order-1 grid min-w-0 gap-4 rounded-desktop border border-edge bg-panel-2 p-5 [@media(min-width:1060px)]:order-2"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="m-0 text-sm font-semibold">
          {{ trans('client.configuration.activeConnection') }}
        </h2>
        <client-badge :tone="serviceStatus === 'running' ? 'success' : ''">
          {{ trans(statusLabel) }}
        </client-badge>
      </div>
      <dl class="m-0 grid gap-3">
        <div class="grid gap-1 border-t border-edge pt-3">
          <dt class="text-xs text-ink-muted">
            {{ trans('client.connection.address') }}
          </dt>
          <dd class="m-0 font-mono text-xs [overflow-wrap:anywhere]">
            {{ info?.url ?? '—' }}
          </dd>
        </div>
        <div class="flex items-center justify-between gap-2">
          <dt class="text-xs text-ink-muted">
            {{ trans('client.connection.count') }}
          </dt>
          <dd class="m-0 font-medium tabular-nums">
            {{ info?.connections ?? '—' }}
          </dd>
        </div>
      </dl>
    </client-card>
  </div>
</template>
