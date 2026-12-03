---
layout: home
---

<div class="ps-hero">
<div class="ps-hero__glow" aria-hidden="true"></div>
<div class="ps-hero__inner">
<div class="ps-hero__copy">
<h1 class="ps-hero__name">Print Studio</h1>
<p class="ps-hero__text">Web 打印，从此简单</p>
<p class="ps-hero__tagline">轻量级 Web 打印解决方案：可视化设计模板、绑定业务数据，即可预览、打印并导出 HTML / PDF。</p>
<div class="ps-hero__actions"><a class="ps-hero__action ps-hero__action--brand" href="./getting-started/quick-start">快速开始</a><a class="ps-hero__action ps-hero__action--alt" href="./playground/index.html" rel="noopener" target="_blank">在线 Playground ↗</a></div>
</div>
<div class="ps-hero__visual">
<div class="ps-hero__window">
<div class="ps-hero__bar"><span class="ps-hero__dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="ps-hero__title">Print Studio 可视化设计器</span></div>
<img alt="Print Studio 可视化设计器：海报模板、mm 标尺画布、图层面板与属性检查器" class="ps-hero__shot" height="1000" src="/images/designer-hero.png" width="1440" />
</div>
<span class="ps-hero__chip ps-hero__chip--top">所见即所得 · mm 精确排版</span>
<span class="ps-hero__chip ps-hero__chip--left" v-pre>数据绑定 {{ order.customer }}</span>
<span class="ps-hero__chip ps-hero__chip--right">HTML / PDF · 自动分页</span>
</div>
</div>
</div>

<div class="ps-home">

<div class="ps-home__grid">

<div class="ps-home-card">

### 可视化设计器

零样式接入宿主页面的所见即所得编辑器：多页管理、标尺参考线、对齐吸附、撤销重做开箱即用，任何前端框架均可集成。

![可视化设计器](/images/designer-first-example.png)

[快速开始](./getting-started/quick-start)

</div>

<div class="ps-home-card">

### 数据绑定与循环

字符串表达式与结构化绑定把元素内容连到业务数据；循环区块按条目克隆整组成员元素，改数据即时生效。

![数据绑定与循环](/images/feature-data-binding.png)

[数据源与动态绑定](./studio/data-binding)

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

[表格元素 API](./api/elements/table)

</div>

</div>

<div class="ps-home__grid ps-home__grid--compact">

<div class="ps-home-card ps-home-card--compact">

### 完整输出链路

预览、浏览器打印、独立 HTML 与 PDF Blob 走同一条渲染管线，全程在浏览器内完成。

[浏览器预览与打印](./output/preview-and-print)

</div>

<div class="ps-home-card ps-home-card--compact">

### 纯输出运行时

模板定稿后使用无编辑界面的纯输出运行时直接打印与导出，适合运行态业务系统集成。

[纯输出运行时](./output/headless-printer)

</div>

<div class="ps-home-card ps-home-card--compact">

### 桌面静默打印

配合桌面打印桥接 SDK 连接本机打印机，实现来源配对、静默直打与系统队列任务追踪。

[桌面打印桥接](./output/desktop-bridge)

</div>

<div class="ps-home-card ps-home-card--compact">

### 九种内置打印元素

文本、矩形、圆形与椭圆、线条、钢笔路径、图片、条形码、二维码和表格开箱即用，均由注册表驱动。

[内置打印元素](./studio/elements)

</div>

<div class="ps-home-card ps-home-card--compact">

### 注册表与插件扩展

无需改动内核即可注册自定义元素、输出解析器、命令、面板、国际化与远程模板库。

[插件与自定义扩展](./studio/plugins-and-extensions)

</div>

<div class="ps-home-card ps-home-card--compact">

### 业务案例

商品标签、快递面单、销售订单、多页报表与批量导出等 8 个可交互场景案例，附完整源码与要点。

[查看案例](./examples/)

</div>

</div>

</div>

<div class="ps-home-cta-wrap"><a class="ps-home-cta" href="./getting-started/quick-start"><span class="ps-home-cta__eyebrow">GET STARTED</span><h3>使用 Print Studio 开始构建</h3><p>准备好迎接一个所见即所得的打印模板开发体验</p><span class="ps-home-cta__action">进入快速开始 <span aria-hidden="true">→</span></span></a></div>
