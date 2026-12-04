<script setup lang="ts">
import type { PrintDocument } from '@printstack/print-studio/core'

import { createSeedDocument } from '@printstack/print-studio/core'
import dayjs from 'dayjs'
import { MessagePlugin } from 'tdesign-vue-next'
import { onMounted, ref } from 'vue'

import type { TemplateRecord } from '@/api'

import { printingApi } from '@/api'
import { extractErrorMessage } from '@/core/errors'

import { useTemplateDesigner } from './composables/use-template-designer'

const templates = ref<TemplateRecord[]>([])
const name = ref('')
const description = ref('')
const editMetadata = ref(false)
const editing = ref<TemplateRecord>()
const busy = ref(false)
const {
  activeTemplate,
  closeDesigner,
  designer,
  designerContainer,
  mountDesigner,
} = useTemplateDesigner(saveDesign)

function formatTime(value: string): string {
  return dayjs(value).format('YYYY-MM-DD HH:mm')
}

async function run(action: () => Promise<void>) {
  if (busy.value) {
    return
  }
  busy.value = true
  try {
    await action()
  } catch (error) {
    void MessagePlugin.error(extractErrorMessage(error))
  } finally {
    busy.value = false
  }
}

async function refresh() {
  templates.value = await printingApi.templates().result
}

function showMetadata(template?: TemplateRecord) {
  if (busy.value) {
    return
  }
  editing.value = template
  name.value = template?.name ?? ''
  description.value = template?.description ?? ''
  editMetadata.value = true
}

async function saveMetadata() {
  if (!name.value.trim()) {
    void MessagePlugin.warning('请输入模板名称')
    return
  }
  await run(async () => {
    const data = {
      description: description.value,
      document: editing.value?.document ?? createSeedDocument(),
      name: name.value,
    }
    if (editing.value) {
      await printingApi.update({ id: editing.value.id, template: data }).result
    } else {
      await printingApi.create(data).result
    }
    editMetadata.value = false
    await refresh()
    void MessagePlugin.success('模板已保存')
  })
}

function removeTemplate(template: TemplateRecord) {
  void run(async () => {
    await printingApi.remove(template.id).result
    await refresh()
    void MessagePlugin.success('模板已删除')
  })
}

async function saveDesign(template: TemplateRecord, document: PrintDocument) {
  const saved = await printingApi.update({
    id: template.id,
    template: {
      description: template.description,
      document,
      name: template.name,
    },
  }).result
  await refresh()
  if (activeTemplate.value === template) {
    void MessagePlugin.success('设计已保存')
  }
  return saved
}

async function openDesigner(template: TemplateRecord) {
  await run(() => mountDesigner(template))
}
onMounted(() => void run(refresh))
</script>

<template>
  <div class="page-view">
    <header class="page-heading">
      <div>
        <h1>打印模板</h1>
        <p>维护业务单据与标签模板</p>
      </div>
      <t-button @click="showMetadata()">新建模板</t-button>
    </header>
    <t-card class="page-card">
      <template #title>模板列表</template>
      <template #description>共 {{ templates.length }} 个模板</template>
      <template #actions>
        <t-button
          variant="outline"
          theme="default"
          :disabled="busy"
          @click="run(refresh)"
        >
          刷新
        </t-button>
      </template>
      <t-table
        row-key="id"
        :data="templates"
        :columns="[
          { colKey: 'name', title: '模板名称', width: 220 },
          { colKey: 'description', title: '说明', ellipsis: true },
          {
            cell: 'updated-at',
            colKey: 'updatedAt',
            title: '更新时间',
            width: 170,
          },
          { colKey: 'actions', title: '操作', width: 190, fixed: 'right' },
        ]"
        size="small"
        bordered
        hover
        :loading="busy"
      >
        <template #updated-at="{ row }">
          {{ formatTime(row.updatedAt) }}
        </template>
        <template #actions="{ row }">
          <t-space :size="12">
            <t-link theme="primary" @click="openDesigner(row)">设计</t-link>
            <t-link theme="primary" @click="showMetadata(row)">编辑</t-link>
            <t-popconfirm
              theme="danger"
              :content="`确定删除模板「${row.name}」？`"
              @confirm="removeTemplate(row)"
            >
              <t-link theme="danger">删除</t-link>
            </t-popconfirm>
          </t-space>
        </template>
        <template #empty><t-empty description="暂无打印模板" /></template>
      </t-table>
    </t-card>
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
        <strong>{{ activeTemplate?.name }}</strong>
        <span>在设计器中保存后，模板将写入业务系统</span>
        <t-button variant="outline" @click="closeDesigner">关闭设计器</t-button>
      </div>
      <div ref="designerContainer" class="designer-container"></div>
    </div>
  </div>
</template>
