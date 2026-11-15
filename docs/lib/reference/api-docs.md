# API 文档组件系统

文档站的 API 参考页统一使用 `ApiDoc` 组件族书写：容器、签名、参数、返回值、类型与示例各司其职，样式基于 TDesign 色系并自动适配亮暗主题。组件均为全局注册，Markdown 页可直接使用，无需 import。

<!-- prettier-ignore-start -->
## 组件总览

<ApiTable
  label="组件"
  :rows="[
    { name: 'ApiDoc', type: '容器', summary: 'API 名称、简介与版本标记', description: '作为单个 API 的顶层容器，内部组合其余组件' },
    { name: 'ApiSignature', type: '签名', summary: '独立展示函数签名', description: 'TS 语法高亮，支持横向滚动' },
    { name: 'ApiParams', type: '表格', summary: '参数表格', description: '名称 / 类型 / 必填 / 默认值 / 说明' },
    { name: 'ApiReturn', type: '返回值', summary: '返回值类型及说明', description: '类型代码 + 说明文字' },
    { name: 'ApiType', type: '类型', summary: '类型定义展示', description: '成员表格或原始类型代码两种形态' },
    { name: 'ApiExample', type: '示例', summary: '代码示例区域', description: '带标题的 TS 示例代码块' },
  ]"
/>

## 组件 Props

### ApiDoc

<ApiTable
  label="Prop"
  :rows="[
    { name: 'name', type: 'string', required: true, summary: 'API 名称', description: '以等宽字体展示在容器头部' },
    { name: 'kind', type: 'string', summary: 'API 分类', description: '如 function / property，以类型标签展示' },
    { name: 'since', type: 'string', summary: '引入版本', description: '如 0.2.0，展示为 since vX.Y.Z 标签；不传不显示' },
  ]"
/>

默认插槽为 API 简介；`#body` 插槽组合其余组件。

### ApiSignature

<ApiTable
  label="Prop"
  :rows="[
    { name: 'signature', type: 'string', required: true, summary: '函数签名', description: 'TS 语法，含返回类型；内部做轻量高亮' },
  ]"
/>

### ApiParams

行类型 `ApiParamRow`：`{ name, type?, required?, default?, description? }`。

<ApiTable
  label="Prop"
  :rows="[
    { name: 'rows', type: 'ApiParamRow[]', required: true, summary: '参数行数据', description: '由 markdown 页以 props 传入' },
    { name: 'label', type: 'string', summary: '首列表头', default: '\'参数\'', description: '嵌套属性展示时可传「属性」' },
  ]"
/>

### ApiReturn

<ApiTable
  label="Prop"
  :rows="[
    { name: 'type', type: 'string', required: true, summary: '返回值类型', description: 'TS 语法，轻量高亮' },
  ]"
/>

默认插槽为返回值说明。

### ApiType

成员类型 `ApiTypeMember`：`{ name, type?, required?, description? }`。传 `members` 渲染成员表格，传 `code` 渲染原始类型代码，二者均不传则只显示标题。

<ApiTable
  label="Prop"
  :rows="[
    { name: 'name', type: 'string', required: true, summary: '类型名称', description: '展示在「类型」标题行内' },
    { name: 'members', type: 'ApiTypeMember[]', summary: '类型成员', description: '属性 / 类型 / 必填 / 说明表格' },
    { name: 'code', type: 'string', summary: '原始类型定义', description: 'TS 语法代码块，与 members 二选一' },
    { name: 'from', type: 'string', summary: '类型来源', description: '如「打印文档」，标题行右侧灰字' },
  ]"
/>

### ApiExample

<ApiTable
  label="Prop"
  :rows="[
    { name: 'code', type: 'string', required: true, summary: '示例源码', description: 'TS 语法，轻量高亮' },
    { name: 'title', type: 'string', summary: '示例标题', description: '如「基础用法」' },
  ]"
/>

## 使用示例

```md
<ApiDoc name="studio.page.create" kind="function" >
  在当前文档末尾追加一页；调用 `studio.page.setActive(page)` 可设为活动页。

  <template #body>
    <ApiSignature signature="page.create(options?: PageOptions): PageHandle" />
    <ApiParams :rows="[{ name: 'options', type: 'PageOptions', default: '{ width: 210, height: 297 }', description: '新页尺寸' }]" />
    <ApiReturn type="PageHandle">
      新页句柄，可用于 update / remove。
    </ApiReturn>
    <ApiType
      name="PageOptions"
      :members="[
        { name: 'width', type: 'number', description: '页宽（mm），默认 210' },
        { name: 'height', type: 'number', description: '页高（mm），默认 297' },
      ]"
    />
    <ApiExample title="基础用法" :code="'const page = studio.page.create({ width: 80, height: 60 })'" />
  </template>
</ApiDoc>
```

## 实际渲染效果

<ApiDoc name="studio.page.create" kind="function">
  在当前文档末尾追加一页；调用 `studio.page.setActive(page)` 可设为活动页。

  <template #body>
    <ApiSignature signature="page.create(options?: PageOptions): PageHandle" />

    <ApiParams
      :rows="[
        { name: 'options', type: 'PageOptions', default: '{ width: 210, height: 297 }', description: '新页尺寸，单位 mm；不传时使用 A4 尺寸' },
      ]"
    />

    <ApiReturn type="PageHandle">
      新页句柄。`handle.update(patch)` 更新页面属性，`handle.remove()` 删除该页；删除活动页时自动切换到相邻页。
    </ApiReturn>

    <ApiType
      name="PageOptions"
      from="打印文档"
      :members="[
        { name: 'width', type: 'number', description: '页宽（mm），默认 210' },
        { name: 'height', type: 'number', description: '页高（mm），默认 297' },
      ]"
    />

    <ApiExample
      title="基础用法"
      :code="'import type { PageHandle } from \'@printstack/print-studio\'

// 追加一张 80 × 60 的标签页并获取句柄
const page: PageHandle = studio.page.create({ width: 80, height: 60 })

// 后续调整尺寸
page.update({ width: 100, height: 80 })'"
    />
  </template>
</ApiDoc>
<!-- prettier-ignore-end -->

## 样式约定

- 全部颜色经由 `components/display/api-doc.css` 中的 `--api-*` 变量驱动，亮 / 暗色分别定义，不污染 VitePress 全局样式。
- 类型统一使用低饱和底色标签；必填以红字「必填」区分；缺省值显示「—」。
- 签名、类型代码与表格在窄屏下横向滚动，表格设最小宽度保证可读性。
