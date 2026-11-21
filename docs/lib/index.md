---
layout: home

hero:
  name: Print Studio
  text: Web 打印，从此简单
  tagline: 轻量级 Web 打印解决方案：可视化设计模板、绑定业务数据，即可预览、打印并导出 HTML / PDF。
  actions:
    - theme: brand
      text: 快速开始
      link: ./guide/getting-started
    - theme: alt
      text: 在线 Playground
      link: ./playground/index.html
      target: _blank
      rel: 'noopener'
---

<div class="ps-home">

<div class="ps-home__grid">

<div class="ps-home-card">

### 可视化设计器

零样式接入宿主页面的所见即所得编辑器：多页管理、标尺参考线、对齐吸附、撤销重做开箱即用，任何前端框架均可集成。

![可视化设计器](/images/designer-first-example.png)

[接入指南](./guide/getting-started)

</div>

<div class="ps-home-card">

### 数据绑定与循环

字符串表达式与结构化绑定把元素内容连到业务数据；循环区块按条目克隆整组成员元素，改数据即时生效。

![数据绑定与循环](/images/feature-data-binding.png)

[数据绑定参考](./reference/data-binding)

</div>

<div class="ps-home-card">

### 批量打印

一份模板承载批量数据：循环组按网格平铺价签、条码逐条生成，超出页面自动分页，无需计算每页容量。

![批量打印](/images/feature-loop-batch.png)

[批量业务案例](./examples/product-label)

</div>

<div class="ps-home-card">

### 表格与单据

表格元素支持跨页续排、补空行与每页合计；出入库单、销售订单等单据场景开箱即用。

![表格与单据](/images/feature-table-fill.png)

[表格元素 API](./reference/element-table)

</div>

</div>

<div class="ps-home__grid ps-home__grid--compact">

<div class="ps-home-card ps-home-card--compact">

### 完整输出链路

预览、浏览器打印、独立 HTML 与 PDF Blob 走同一条渲染管线，全程在浏览器内完成。

[输出 API](./reference/output)

</div>

<div class="ps-home-card ps-home-card--compact">

### 纯输出运行时

模板定稿后用 createPrinter() 直接输出，不加载任何编辑 UI，适合业务系统集成。

[createPrinter()](./reference/renderer)

</div>

<div class="ps-home-card ps-home-card--compact">

### 注册表式扩展

defineElement()、definePlugin() 注册自定义元素、解析器、命令与面板，不改内核代码。

[插件与扩展](./reference/plugins)

</div>

<div class="ps-home-card ps-home-card--compact">

### 九种内置打印元素

文本、矩形、圆形、线条、图片、条形码、二维码、表格和钢笔路径开箱即用，均经注册表驱动。

[元素 API](./reference/element)

</div>

<div class="ps-home-card ps-home-card--compact">

### 在线 Playground

浏览器里直接运行全部预制案例：改数据、改模板、看分页，无需本地安装。

[立即体验](./playground/index.html)

</div>

<div class="ps-home-card ps-home-card--compact">

### 业务案例

商品标签、快递面单、销售订单、批量导出等 8 个场景案例，附完整代码与要点讲解。

[查看案例](./examples/product-label)

</div>

</div>

</div>

<div class="ps-home-cta">

### 使用 Print Studio 开始构建

准备好迎接一个所见即所得的打印模板开发体验

[开始](./guide/getting-started)

</div>
