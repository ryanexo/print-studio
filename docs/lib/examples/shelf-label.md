# 仓库货架标签

库位管理场景：100×150mm 标签纸，区位标题 + 库位明细列表（品名、库位号、条形码），`vertical` 循环逐条排布。

<PlaygroundEmbed example="shelf-label" title="仓库货架标签设计器" description="打开「文件 → 打印预览」，查看 3 条库位标签的纵向排布。" :height="760" />

## 完整代码

<<< ./snippets/shelf-label.ts

## 示例数据

```ts
{
  zone: 'A',
  shelf: '03-2',
  items: [
    { name: '热敏纸 80mm', location: 'A-03-2-01', code: 'A03202600118' },
    { name: '碳带', location: 'A-03-2-02', code: 'A03202600119' },
    // …
  ],
}
```

## 关键 API 讲解

| API | 用途 |
| --- | --- |
| `page.update({ width: 100, height: 150 })` | 自定义毫米尺寸，适配标签打印机 |
| `repeatGroup.create({ direction: 'vertical' })` | 逐条纵向排布（无网格） |
| `line` 元素 + `points` | 点驱动分隔线，两端点即几何 |
| 顶层 <span v-pre>`{{ zone }}` / `{{ shelf }}`</span> | 非循环区域绑定 input 顶层字段 |

## 要点

- 标题区在循环区块之外，只渲染一次；`items` 内为循环成员。
- 库位码用 CODE128；扫码枪远距离识读时，加大条形码元素的高度与 `margin`（静区）。
