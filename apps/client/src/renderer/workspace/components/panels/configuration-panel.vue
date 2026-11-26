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
  isAllowedOrigin,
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
  originInput,
  resetConnectionDraft,
  savedConfig,
  selectTlsFile,
  serviceStatus,
} = props.workspace
const form = ref<{ $el: HTMLFormElement }>()
const touched = ref<Partial<Record<keyof ConnectionDraft, boolean>>>({})
const submitted = ref(false)
const picking = ref<keyof ConnectionDraft>()
const pickerFailed = ref(false)
const saveFailed = ref(false)
const originField = ref<InstanceType<typeof ConnectionField>>()
const originList = ref<{ $el: HTMLElement }>()
const originTouched = ref(false)
const origins = computed(() => draft.value?.allowedOrigins ?? [])
const pendingOrigin = computed(() => originInput.value.trim())
const validation = computed(
  () => draft.value && validateConnectionDraft(draft.value),
)
const dirty = computed(() => {
  const saved = savedConfig.value
  const current = draft.value
  if (!saved || !current) {
    return false
  }
  const baseline = createConnectionDraft(saved)
  return (
    current.host !== baseline.host ||
    current.port !== baseline.port ||
    current.certificatePath !== baseline.certificatePath ||
    current.keyPath !== baseline.keyPath ||
    current.allowedOrigins.length !== baseline.allowedOrigins.length ||
    current.allowedOrigins.some(
      (origin, index) => origin !== baseline.allowedOrigins[index],
    )
  )
})
const originError = computed(() => {
  const origin = pendingOrigin.value
  if (!origin || (!originTouched.value && !submitted.value)) {
    return fieldError('allowedOrigins')
  }
  if (!isAllowedOrigin(origin)) {
    return trans('client.configuration.invalidOrigin')
  }
  if (origins.value.includes(origin)) {
    return trans('client.configuration.duplicateOrigin')
  }
  if (submitted.value) {
    return trans('client.configuration.pendingOrigin')
  }
  return undefined
})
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

/** 将通过校验且未重复的来源加入草稿。 */
async function addOrigin(event?: KeyboardEvent): Promise<void> {
  event?.preventDefault()
  const origin = pendingOrigin.value
  if (busy.value || !draft.value || !origin) {
    return
  }
  originTouched.value = true
  const added = isAllowedOrigin(origin) && !origins.value.includes(origin)
  if (added) {
    draft.value.allowedOrigins.push(origin)
    originInput.value = ''
    originTouched.value = false
  }
  await nextTick()
  originField.value?.focus()
  const list = originList.value?.$el
  if (added && list) {
    list.scrollTop = list.scrollHeight
  }
}

/** 删除后优先聚焦相邻记录，空列表则返回输入框。 */
async function removeOrigin(origin: string): Promise<void> {
  if (busy.value || !draft.value) {
    return
  }
  const index = origins.value.indexOf(origin)
  if (index < 0) {
    return
  }
  draft.value.allowedOrigins.splice(index, 1)
  await nextTick()
  const buttons =
    originList.value?.$el.querySelectorAll<HTMLButtonElement>('button')
  const neighbor = buttons?.[index] ?? buttons?.[index - 1]
  if (neighbor) {
    neighbor.focus()
  } else {
    originField.value?.focus()
  }
}

/** 恢复已保存配置并清除表单反馈。 */
function reset(): void {
  resetConnectionDraft()
  originInput.value = ''
  originTouched.value = false
  touched.value = {}
  submitted.value = false
  pickerFailed.value = false
  saveFailed.value = false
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
  if (busy.value || (!dirty.value && !pendingOrigin.value)) {
    return
  }
  pickerFailed.value = false
  saveFailed.value = false
  submitted.value = true
  const config = validation.value?.config
  if (!config || pendingOrigin.value) {
    await nextTick()
    form.value?.$el.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
    return
  }
  if (await configure(config)) {
    touched.value = {}
    submitted.value = false
  } else {
    saveFailed.value = true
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
  <div v-else class="@container min-w-0">
    <div
      class="grid min-w-0 items-start gap-5 @min-[760px]:grid-cols-[minmax(0,1fr)_minmax(220px,0.45fr)]"
    >
      <t-form
        ref="form"
        class="@container grid min-w-0 gap-3"
        :data="draft"
        :disabled="busy"
        :aria-busy="busy"
        label-align="top"
        novalidate
        @submit="save"
      >
        <client-card class="rounded-desktop border border-edge">
          <div class="grid min-w-0 gap-5">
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
                class="grid min-w-0 items-start gap-4 @min-[400px]:grid-cols-[minmax(0,1fr)_minmax(110px,0.45fr)]"
              >
                <connection-field
                  v-model="draft.host"
                  :error="fieldError('host')"
                  :label="trans('client.configuration.listenAddress')"
                  input-kind="address"
                  placeholder="127.0.0.1 / ::1"
                  @blur="touched.host = true"
                />
                <connection-field
                  v-model="draft.port"
                  :error="fieldError('port')"
                  :label="trans('client.configuration.port')"
                  input-kind="port"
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
            <section class="grid min-w-0 gap-3 border-t border-edge p-5">
              <connection-field
                ref="originField"
                v-model="originInput"
                :error="originError"
                :hint="trans('client.configuration.originsHint')"
                :label="trans('client.configuration.allowedOrigins')"
                placeholder="https://print.example.com"
                @blur="originTouched = true"
                @enter="addOrigin"
              >
                <t-button
                  variant="outline"
                  :disabled="busy || !pendingOrigin"
                  @mousedown.prevent
                  @click="addOrigin()"
                >
                  {{ trans('client.configuration.addOrigin') }}
                </t-button>
              </connection-field>
              <t-list
                v-if="origins.length"
                ref="originList"
                class="max-h-[min(16rem,40dvh)] min-w-0 rounded-desktop border border-edge focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus-border"
                :aria-label="trans('client.configuration.allowedOrigins')"
                role="region"
                tabindex="0"
                split
              >
                <t-list-item v-for="origin in origins" :key="origin">
                  <div
                    class="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-1"
                  >
                    <span class="min-w-0 [overflow-wrap:anywhere]">
                      {{ origin }}
                    </span>
                    <t-button
                      variant="text"
                      :disabled="busy"
                      :aria-label="
                        trans('client.configuration.removeOriginLabel', {
                          origin,
                        })
                      "
                      @click="removeOrigin(origin)"
                    >
                      {{ trans('client.configuration.removeOrigin') }}
                    </t-button>
                  </div>
                </t-list-item>
              </t-list>
            </section>
          </div>
        </client-card>
        <t-alert
          v-if="dirty"
          :title="trans('client.configuration.unsaved')"
          role="status"
          theme="warning"
        >
          {{ trans('client.configuration.restartNotice') }}
        </t-alert>
        <t-alert v-if="saveFailed" role="alert" theme="error">
          {{ trans('client.configuration.saveFailed') }}
        </t-alert>
        <footer
          class="flex flex-wrap justify-end gap-2 rounded-desktop border border-edge bg-panel-2 px-5 py-3"
        >
          <client-button
            :disabled="busy || (!dirty && !originInput)"
            :label="trans('client.configuration.reset')"
            @click="reset"
          />
          <t-button
            theme="primary"
            :loading="configuring"
            :disabled="busy || (!dirty && !pendingOrigin)"
            type="submit"
            @mousedown.prevent
          >
            {{
              trans(
                configuring
                  ? 'client.configuration.saving'
                  : 'client.configuration.save',
              )
            }}
          </t-button>
        </footer>
      </t-form>
      <client-card
        as="aside"
        class="grid min-w-0 gap-4 rounded-desktop border border-edge bg-panel-2 p-5"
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
              {{ serviceStatus === 'running' ? (info?.url ?? '—') : '—' }}
            </dd>
          </div>
          <div class="flex items-center justify-between gap-2">
            <dt class="text-xs text-ink-muted">
              {{ trans('client.connection.count') }}
            </dt>
            <dd class="m-0 font-medium tabular-nums">
              {{
                serviceStatus === 'running' ? (info?.connections ?? '—') : '—'
              }}
            </dd>
          </div>
        </dl>
      </client-card>
    </div>
  </div>
</template>
