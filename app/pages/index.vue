<script setup lang="ts">
import { ScanLine } from 'lucide-vue-next'
import BrandIcon from '../components/BrandIcon.vue'
</script>
<template>
  <div class="page-heading">
    <div>
      <p class="eyebrow">忍道，从一枚结印开始</p>
      <h1>火影 · 结印修炼</h1>
    </div>
    <NuxtLink class="heading-tag" to="/calibration"><ScanLine :size="15" />识别校准</NuxtLink>
  </div>
  <ClientOnly
    ><PracticeRoom /><template #fallback
      ><div class="loading-room"><BrandIcon alt="结印修炼场" /></div></template
  ></ClientOnly>
</template>

<style scoped>
.heading-tag {
  white-space: nowrap;
}
.heading-tag:hover {
  color: var(--paper-light);
  background: var(--red);
}
@media (max-width: 440px) {
  .page-heading h1 {
    font-size: 7.6vw;
  }
}
</style>
