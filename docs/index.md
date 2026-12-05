---
layout: home
---

<script setup>
import { ref, onMounted, onUnmounted } from 'vue'

const showDemo = ref(false)
function activateDemo() {
  if (window.location.hash === '#online-demo') showDemo.value = true
}
onMounted(() => {
  activateDemo()
  window.addEventListener('hashchange', activateDemo)
})
onUnmounted(() => window.removeEventListener('hashchange', activateDemo))
</script>

<div class="ps-hero">
<div class="ps-hero__glow" aria-hidden="true"></div>
<div class="ps-hero__inner">
<div class="ps-hero__copy">
<h1 class="ps-hero__name">Print Studio</h1>
<p class="ps-hero__text">可视化设计模板，直接连接业务数据</p>
<p class="ps-hero__tagline">在浏览器中设计模板，绑定订单和明细数据，预览、打印或导出 HTML / PDF。</p>
<div class="ps-hero__actions"><a class="ps-hero__action ps-hero__action--brand" href="./getting-started/quick-start">打开文档 · 快速开始</a><a class="ps-hero__action ps-hero__action--alt" href="#online-demo" @click="showDemo = true">在线体验设计器</a></div>
</div>
<div class="ps-hero__visual">
<div class="ps-hero__window">
<div class="ps-hero__bar"><span class="ps-hero__dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="ps-hero__title">Print Studio 可视化设计器</span></div>
<img alt="Print Studio 可视化设计器：画布、页面、图层面板与属性检查器" class="ps-hero__shot" height="1000" src="/images/designer-hero.png" width="1440" />
</div>
<span class="ps-hero__chip ps-hero__chip--top">所见即所得 · mm 精确排版</span>
<span class="ps-hero__chip ps-hero__chip--left" v-pre>数据绑定 {{ order.customer }}</span>
<span class="ps-hero__chip ps-hero__chip--right">HTML / PDF · 自动分页</span>
</div>
</div>
</div>

<div class="ps-home">

## 在线体验 {#online-demo}

无需安装。打开示例后，勾选设计器顶部的「数据预览」，查看运单号 `SF102600118`，再选择「文件 → 打印预览…」核对纸张。不需要真的打印。此演示的「保存模板」只写入当前浏览器；「重置预览」重新加载上次保存的模板。

<button v-show="!showDemo" class="ps-demo-launch" type="button" @click="showDemo = true">加载示例设计器</button> <CodeDemo v-if="showDemo" id="workspace" title="在线体验：快递面单" :height="680" :initially-expanded="false" />

## 最小接入 {#minimal-integration}

<!--@include: ./getting-started/minimal-include.md-->

[继续接入业务系统](./getting-started/quick-start)

<div class="ps-home__grid">

<div class="ps-home-card">

### 数据源与动态绑定

先声明对象和数组数据源，再把文本、图片、条码、二维码和表格连接到业务字段。

![数据绑定与循环](/images/feature-data-binding.png)

[学习数据源](/features/data-source)

</div>

<div class="ps-home-card">

### 循环区块

按数组生成标签或卡片：一条数据一张独立版式，自动网格排布、自动跨页。

![批量打印](/images/feature-loop-batch.png)

[学习循环区块](/features/repeat-groups)

</div>

<div class="ps-home-card">

### 跟随块

让合计、签字栏紧跟跨页明细的末尾，页数变化也不散位。

![销售订单末页的合计与签字栏](/images/designer-guide/follow-block-preview.png)

[学习跟随块](/features/follow-blocks)

</div>

<div class="ps-home-card">

### 套打与表格附页

预印底单上 mm 级对位输出动态内容；明细表跨页重复表头、补空行、超限另出销货清单。

![表格与单据](/images/feature-table-fill.png)

[学习套打](/features/overlay-printing)

</div>

<div class="ps-home-card">

### 在线一键体验

不用安装依赖，直接编辑一份示例模板，打开数据预览和打印预览。

![可视化设计器](/images/designer-first-example.png)

[立即开始](#online-demo)

</div>

</div>

<div class="ps-home__grid ps-home__grid--compact">

<div class="ps-home-card ps-home-card--compact">

### 指南

从产品介绍、快速开始到嵌入设计器、连接 Bridge 和 Desktop，按业务接入目标选择方案。

[阅读指南](./getting-started/)

</div>

<div class="ps-home-card ps-home-card--compact">

### 在线设计器

按真实操作路径学习界面、模板制作、页面与元素编辑。

[阅读使用手册](./designer-guide/)

</div>

<div class="ps-home-card ps-home-card--compact">

### 示例

从快递面单、商品价签到销售订单和批量 PDF，直接研究完整场景。

[查看示例](./examples/)

</div>

<div class="ps-home-card ps-home-card--compact">

### API 参考

查询实例、文档模型、元素属性、输出、Bridge 和插件扩展的公共契约。

[查看 API](./api/)

</div>

</div>

</div>

<div class="ps-home-cta-wrap"><a class="ps-home-cta" href="./getting-started/quick-start"><span class="ps-home-cta__eyebrow">GET STARTED</span><h3>从在线体验到业务接入</h3><p>先在浏览器里验证效果，再复制最小代码接入你的项目</p><span class="ps-home-cta__action">打开快速开始 <span aria-hidden="true">→</span></span></a></div>
