<script setup lang="ts">
import { createDesigner } from '@printstack/print-studio'
import { MessagePlugin } from 'tdesign-vue-next'
import { nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'

import type { TemplateRecord } from './api'

import { errorMessage } from '../../platform/http'
import { printingApi } from './api'
import { createBlankTemplate } from './order-template'

const templates = ref<TemplateRecord[]>([])
const name = ref('')
const description = ref('')
const editMetadata = ref(false)
const editing = ref<TemplateRecord>()
const designerContainer = ref<HTMLElement>()
const busy = ref(false)
const designer = shallowRef<ReturnType<typeof createDesigner>>()
async function run(action: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  try {
    await action()
  } catch (error) {
    MessagePlugin.error(errorMessage(error))
  } finally {
    busy.value = false
  }
}
async function refresh() {
  templates.value = await printingApi.templates()
}
function showMetadata(template?: TemplateRecord) {
  if (busy.value) return
  editing.value = template
  name.value = template?.name ?? ''
  description.value = template?.description ?? ''
  editMetadata.value = true
}
async function saveMetadata() {
  if (!name.value.trim()) {
    MessagePlugin.warning('请输入模板名称')
    return
  }
  await run(async () => {
    const data = {
      description: description.value,
      document: editing.value?.document ?? createBlankTemplate(),
      name: name.value,
    }
    if (editing.value) await printingApi.update(editing.value.id, data)
    else await printingApi.create(data)
    editMetadata.value = false
    await refresh()
    MessagePlugin.success('模板已保存')
  })
}
async function removeTemplate(template: TemplateRecord) {
  if (busy.value) return
  if (!window.confirm(`确定删除模板「${template.name}」？`)) return
  await run(async () => {
    await printingApi.remove(template.id)
    await refresh()
    MessagePlugin.success('模板已删除')
  })
}
async function openDesigner(template: TemplateRecord) {
  await run(async () => {
    editing.value = template
    const instance = createDesigner({
      initialDocument: template.document,
      onSave: async (document) => {
        const current = editing.value
        if (!current || designer.value !== instance)
          throw new Error('模板不存在')
        const saved = await printingApi.update(template.id, {
          description: current.description,
          document,
          name: current.name,
        })
        if (designer.value === instance) editing.value = saved
        await refresh()
        if (designer.value === instance) MessagePlugin.success('设计已保存')
      },
      storage: false,
    })
    designer.value = instance
    await nextTick()
    try {
      if (designer.value !== instance) return
      if (!designerContainer.value) throw new Error('无法打开设计器')
      await instance.mount({ el: designerContainer.value })
    } catch (error) {
      if (designer.value !== instance) return
      closeDesigner()
      throw error
    }
  })
}
function closeDesigner() {
  designer.value?.dispose()
  designer.value = undefined
  editing.value = undefined
}
onMounted(() => run(refresh))
onBeforeUnmount(closeDesigner)
</script>
<template>
  <div>
    <header class="page-heading">
      <div>
        <h1>打印模板</h1>
        <p>维护业务单据与标签模板</p>
      </div>
      <t-button @click="showMetadata()">新建模板</t-button>
    </header>
    <section class="surface table-panel">
      <div class="table-title">
        <div>
          <h2>模板列表</h2>
          <span class="muted">共 {{ templates.length }} 个模板</span>
        </div>
        <t-button
          variant="outline"
          theme="default"
          :disabled="busy"
          @click="run(refresh)"
        >
          刷新
        </t-button>
      </div>
      <t-table
        row-key="id"
        :data="templates"
        :columns="[
          { colKey: 'name', title: '模板名称' },
          { colKey: 'description', title: '说明' },
          { colKey: 'updatedAt', title: '更新时间' },
          { colKey: 'actions', title: '操作', width: 210 },
        ]"
        size="small"
        :loading="busy"
      >
        <template #updatedAt="{ row }">
          {{ new Date(row.updatedAt).toLocaleString() }}
        </template>
        <template #actions="{ row }">
          <t-space>
            <t-link theme="primary" @click="openDesigner(row)">设计</t-link>
            <t-link theme="primary" @click="showMetadata(row)">编辑</t-link>
            <t-link theme="danger" @click="removeTemplate(row)">删除</t-link>
          </t-space>
        </template>
      </t-table>
    </section>
    <t-dialog
      v-model:visible="editMetadata"
      :header="editing ? '编辑模板' : '新建模板'"
      :confirm-btn="{ loading: busy }"
      @confirm="saveMetadata"
    >
      <t-form label-align="top">
        <t-form-item label="模板名称" required>
          <t-input v-model="name" maxlength="100" />
        </t-form-item>
        <t-form-item label="说明">
          <t-textarea v-model="description" maxlength="500" />
        </t-form-item>
      </t-form>
    </t-dialog>
    <div v-if="designer" class="designer-overlay">
      <div class="designer-bar">
        <strong>{{ editing?.name }}</strong>
        <span>在设计器中保存后，模板将写入业务系统</span>
        <t-button variant="outline" @click="closeDesigner">关闭设计器</t-button>
      </div>
      <div ref="designerContainer" class="designer-container"></div>
    </div>
  </div>
</template>
<style scoped>
.designer-overlay {
  position: fixed;
  inset: 0;
  z-index: 3000;
  background: white;
  display: flex;
  flex-direction: column;
}
.designer-bar {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 10px 18px;
  border-bottom: 1px solid #ddd;
}
.designer-bar span {
  flex: 1;
  font-size: 13px;
  color: #697586;
}
.designer-container {
  min-height: 0;
  flex: 1;
}
</style>
