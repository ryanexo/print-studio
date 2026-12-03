# 图片元素

<ApiDoc name="image" kind="element">
  类型标识 <code>image</code>，快捷键 <code>I</code>，默认尺寸 50 × 50 mm。用于企业 Logo、商品图与电子印章，支持静态图片与数据绑定动态图片地址。
</ApiDoc>

## 基本用法

```ts
import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({ storage: false })

try {
  studio.document.create()
  const page = studio.page.active

  // 静态 dataURL Logo
  page.elements.add({
    type: 'image',
    x: 10,
    y: 10,
    width: 30,
    height: 30,
    props: {
      src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      fit: 'contain',
    },
  })

  // 绑定业务数据中的商品图片地址
  page.elements.add({
    type: 'image',
    x: 10,
    y: 50,
    width: 40,
    height: 30,
    props: {
      src: '{{ product.imageUrl }}',
      fit: 'cover',
    },
  })
} finally {
  studio.dispose()
}
```

## 属性参考

<ApiParams
  label="属性"
  :rows="[
    { name: 'src', type: 'string', default: &quot;''&quot;, description: '图片地址；推荐 dataURL（无跨域风险），也支持同源/CORS URL 与绑定表达式' },
    { name: 'fit', type: 'string', default: &quot;'contain'&quot;, description: &quot;缩放裁剪方式；'contain' 完整包含 | 'cover' 等比裁切填满 | 'fill' 拉伸填满&quot; },
  ]"
/>

## 文件转 dataURL 辅助函数

```ts
export function readImageAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(reader.error ?? new Error('图片文件读取失败'))
    reader.readAsDataURL(file)
  })
}
```

## 注意事项

- PDF 输出会将 URL 图片加载并转为 dataURL，受浏览器 CORS / CSP 限制；加载失败或超出 `rendering.imageLoadTimeoutMs`（默认 `15000ms`）时保留图片框并绘制浅灰占位，不中断整份输出。
- 在可视化设计器画布中支持直接拖拽本地图片文件到页面自动创建图片元素。
