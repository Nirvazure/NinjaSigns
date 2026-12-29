<script setup lang="ts">
import { computed } from 'vue'
import { Download, RotateCcw } from 'lucide-vue-next'
import { summarizeCalibration, type CalibrationReport } from '../domain/calibration'
import { useCatalog } from '../composables/useCatalog'
import { downloadCalibration } from '../utils/download-calibration'

const props = defineProps<{ report: CalibrationReport; names: Record<string, string> }>()
defineEmits<{ reset: [] }>()
const { getSeal } = useCatalog()
const summary = computed(() => summarizeCalibration(props.report))
const percent = (rate: number) => (rate * 100).toFixed(1) + '%'
function download() {
  downloadCalibration(props.report, 'calibration-' + props.report.runId + '.json')
}
</script>

<template>
  <section>
    <div class="section-topline">
      <div>
        <h2>本轮报告</h2>
        <p>
          玩家 {{ report.player }} · {{ report.device === 'phone' ? '手机' : '电脑' }} ·
          {{ report.lighting === 'bright' ? '明亮' : '偏暗' }}
        </p>
      </div>
      <div class="camera-controls">
        <button class="primary-button" @click="download">
          <Download :size="17" />导出统计 JSON
        </button>
        <button class="secondary-button" @click="$emit('reset')">
          <RotateCcw :size="17" />重新校准
        </button>
      </div>
    </div>
    <dl>
      <div>
        <dt>单印识别成功率</dt>
        <dd>{{ percent(summary.sealSuccessRate) }}</dd>
      </div>
      <div>
        <dt>平均确认耗时</dt>
        <dd>
          {{
            summary.meanConfirmationMs === null
              ? '—'
              : Math.round(summary.meanConfirmationMs) + ' 毫秒'
          }}
        </dd>
      </div>
      <div>
        <dt>手势混淆率</dt>
        <dd>{{ percent(summary.confusionRate) }}</dd>
      </div>
      <div>
        <dt>实际检测 FPS</dt>
        <dd>{{ summary.fps.toFixed(1) }}</dd>
      </div>
      <div>
        <dt>整套忍术完成率</dt>
        <dd>{{ percent(summary.completionRate) }}</dd>
      </div>
    </dl>
    <p>平均确认耗时只统计识别正确的单印。超时计入失败，不计入混淆。检测频率只统计计时阶段。</p>
    <table>
      <caption>
        十二基础印
      </caption>
      <thead>
        <tr>
          <th>目标</th>
          <th>首次确认</th>
          <th>用时</th>
          <th>帧数</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="item in report.seals" :key="item.id">
          <th scope="row">{{ getSeal(item.id).name }}印</th>
          <td :class="{ miss: item.detected !== item.id }">
            {{
              item.detected === null
                ? '超时'
                : item.detected === item.id
                  ? '正确'
                  : '误认成' + getSeal(item.detected).name + '印'
            }}
          </td>
          <td>{{ item.durationMs }} ms</td>
          <td>{{ item.frames }}</td>
        </tr>
      </tbody>
    </table>
    <table>
      <caption>
        整套忍术
      </caption>
      <thead>
        <tr>
          <th>招式</th>
          <th>结果</th>
          <th>用时</th>
          <th>帧数</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="item in report.jutsus" :key="item.id">
          <th scope="row">{{ names[item.id] }}</th>
          <td :class="{ miss: !item.completed }">{{ item.completed ? '完成' : '超时' }}</td>
          <td>{{ item.durationMs }} ms</td>
          <td>{{ item.frames }}</td>
        </tr>
      </tbody>
    </table>
  </section>
</template>

<style scoped>
h2,
caption {
  font: 28px var(--display);
  text-align: left;
  margin-bottom: 10px;
}
dl {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 12px;
}
dl div {
  padding: 14px;
  background: var(--paper-light);
  border-left: 4px solid var(--green);
}
p,
dt {
  font-size: 14px;
  color: var(--muted);
}
dd {
  margin: 6px 0 0;
  font-weight: 600;
  font-size: 22px;
}
table {
  margin-top: 26px;
  width: 100%;
  border-collapse: collapse;
  font-size: 15px;
  font-variant-numeric: tabular-nums;
  background: var(--paper-light);
}
th,
td {
  text-align: left;
  padding: 10px;
  border-bottom: 1px solid var(--line);
}
thead {
  background: var(--ink);
  color: var(--paper-light);
}
.miss {
  color: var(--red);
  font-weight: 600;
}
@media (max-width: 800px) {
  dl {
    grid-template-columns: 1fr 1fr;
  }
  dl div:last-child {
    grid-column: 1/-1;
  }
  th,
  td {
    padding: 8px 4px;
    font-size: 13px;
  }
  .section-topline {
    flex-wrap: wrap;
  }
}
</style>
