# image 图片元素

类型标识 `image`，快捷键 `i`，默认尺寸 50×50 mm。用于 Logo、商品图与印章。

## 基本用法

```ts
// 静态 dataURL 图片
page.elements.add({
  type: 'image',
  x: 10,
  y: 10,
  width: 30,
  height: 30,
  props: { src: 'data:image/png;base64,iVBORw0K...', fit: 'contain' },
})

// 按数据切换图片（如商品图）
page.elements.add({
  type: 'image',
  x: 10,
  y: 96,
  width: 40,
  height: 30,
  props: { src: '{{ product.image }}', fit: 'cover' },
})
```

## 属性

<ApiTable
  label="属性"
  :defaults="true"
  :rows="[
    { name: 'src', type: 'string', summary: '图片地址', default: &quot;''&quot;, description: '推荐 dataURL（跨域安全）；也支持同源 URL 与数据绑定' },
    { name: 'fit', type: 'string', summary: '缩放模式', default: &quot;'contain'&quot;, description: &quot;'contain' 完整包含 / 'cover' 裁切填满 / 'fill' 拉伸填满&quot; },
  ]"
/>

## 文件读取辅助

从用户文件创建 dataURL：

```ts
function readImageAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error ?? new Error('图片读取失败'))
    reader.readAsDataURL(file)
  })
}
```

## 注意事项

- PDF 输出会先把 URL 图片转成 dataURL，受 CORS 限制；拉取失败时绘制浅灰占位块，不中断输出。
- 画布支持拖拽图片文件到页面直接创建图片元素。
