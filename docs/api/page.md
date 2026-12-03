# 页面管理

<ApiDoc name="studio.page" kind="object">
  管理打印文档的页面集合：创建、配置尺寸与页边距、复制、删除与切换活动页。所有坐标与物理尺寸单位均为 <strong>mm</strong>。
</ApiDoc>

## 成员列表

<ApiParams
  label="成员"
  :rows="[
    { name: 'page.active', type: 'PageHandle', description: '当前活动页句柄，始终存在（读取不会自动创建页面）' },
    { name: 'page.list', type: 'PageHandle[]', description: '文档全部页面句柄数组（只读属性，非函数）' },
    { name: 'page.create(options?)', type: '(options?: PageOptions) => PageHandle', description: '新增页面并返回页面句柄' },
    { name: 'page.get(ref)', type: '(ref: EntityReference) => PageHandle | undefined', description: '按页面 ID 或句柄对象查询页面句柄' },
    { name: 'page.setActive(ref)', type: '(ref: EntityReference) => void', description: '切换当前活动页' },
    { name: 'page.update(ref, patch)', type: '(ref: EntityReference, patch: PagePatch) => void', description: '更新页面名称、尺寸、背景、页边距或关联模板' },
    { name: 'page.duplicate(ref)', type: '(ref: EntityReference) => PageHandle | undefined', description: '复制指定页面及其元素，返回新页面句柄' },
    { name: 'page.remove(ref)', type: '(ref: EntityReference) => void', description: '删除页面并清理其元素与关联区块；文档最后一页不可删除' },
  ]"
/>

## PageOptions 与 PagePatch

```ts
interface PageOptions {
  id?: string
  name?: string
  width?: number // mm，默认 210
  height?: number // mm，默认 297
  background?: string // 默认 '#ffffff'
  margins?: PageMargins // { top, right, bottom, left }，单位 mm，默认 0
  templateId?: string // 关联的页面模板 ID
}

type PagePatch = Partial<Omit<PageOptions, 'id'>>
```

- **模板控制优先级**：当页面关联了页面模板（含默认空白模板）时，尺寸、背景色与页边距由生效的页面模板决定，`page.update()` 不会覆盖模板布局；如需独立页面尺寸或背景，请先调用 `studio.template.detach(page)`。
- **横竖版规则**：无独立方向属性，`width > height` 自动按横版渲染与打印。
- **PageHandle 成员**：除通用 `{ id, data, update, remove }` 外，还暴露 `elements` 元素集合（见 [元素通用操作](./element)）。页面被删除后句柄 `data` 为 `undefined`。

## 纸张预设 PAGE_PRESETS

从 `@printstack/print-studio/core` 导入 `PAGE_PRESETS`，包含 A4 纵横、A5、Letter 与 80mm / 58mm 热敏小票预设。条目形状为 `{ width, height, label }`（`label` 为随语言变化的 getter），应按尺寸匹配读取：

```ts
import { createDesigner } from '@printstack/print-studio'
import { PAGE_PRESETS } from '@printstack/print-studio/core'

const studio = createDesigner({ storage: false })

try {
  const receipt80 = PAGE_PRESETS.find(
    (preset) => preset.width === 80 && preset.height === 200,
  )

  const page = studio.page.create({
    name: '门店小票',
    width: receipt80?.width ?? 80,
    height: receipt80?.height ?? 200,
    margins: { top: 4, right: 4, bottom: 4, left: 4 },
  })
  studio.page.setActive(page)

  const copy = studio.page.duplicate(page)
  if (copy) {
    studio.page.remove(copy)
  }
} finally {
  studio.dispose()
}
```
