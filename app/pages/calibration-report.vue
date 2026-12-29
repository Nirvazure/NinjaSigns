<script setup lang="ts">
import { computed, ref, shallowRef, useTemplateRef } from 'vue'
import { ArrowLeft, FolderOpen, Download } from 'lucide-vue-next'
import { useSeoMeta } from '#imports'
import { downloadCalibration } from '../utils/download-calibration'
import { useCatalog } from '../composables/useCatalog'
import type { CalibrationReport } from '../domain/calibration'
import { isCalibrationReport, reviewCalibration } from '../domain/calibration-review'
import type { SealId } from '../domain/types'

useSeoMeta({ title: '校准汇总 · 结印修炼场' })
const { getSeal, getJutsu } = useCatalog()
const runs = shallowRef<CalibrationReport[]>([])
const review = computed(() => reviewCalibration(runs.value))
const picker = useTemplateRef('picker')
const busy = ref(false)
const notice = ref('')
const percent = (rate: number) => Number((100 * rate).toFixed(1)) + '%'
const latency = (ms: number | null) => (ms === null ? '—' : Math.round(ms) + ' ms')
const sealName = (id: SealId) => getSeal(id)?.name ?? id

async function importReports() {
  const input = picker.value
  if (!input) return
  const files = Array.from(input.files ?? [])
  input.value = ''
  if (!files.length) return
  busy.value = true
  const batch = new Map(runs.value.map((run) => [run.runId, run]))
  let invalid = 0,
    duplicate = 0
  try {
    for (const file of files) {
      try {
        if (file.size > 65536) throw Error()
        const data: unknown = JSON.parse(await file.text())
        if (!isCalibrationReport(data)) throw Error()
        if (batch.has(data.runId)) duplicate++
        else batch.set(data.runId, data)
      } catch {
        invalid++
      }
    }
    notice.value = [
      '新增 ' + (batch.size - runs.value.length) + ' 轮',
      duplicate ? '跳过 ' + duplicate + ' 份重复报告' : '',
      invalid ? '忽略 ' + invalid + ' 份无效或不完整的报告' : '',
    ]
      .filter(Boolean)
      .join('，')
    runs.value = [...batch.values()]
  } finally {
    busy.value = false
  }
}

function clearReports() {
  runs.value = []
  notice.value = '已清空本页数据，原文件仍保留。'
}

function downloadReview() {
  if (!review.value) return
  downloadCalibration(review.value, 'calibration-summary.json')
}
</script>

<template>
  <div class="page-heading">
    <div>
      <p class="eyebrow">识别校准 · 多轮统计</p>
      <h1>校准汇总</h1>
    </div>
    <NuxtLink to="/calibration" class="text-button"><ArrowLeft :size="16" />返回校准</NuxtLink>
  </div>
  <section class="paper" aria-label="导入校准报告">
    <p>选择手机和电脑导出的单轮 JSON 文件。同一位玩家请沿用同一个编号。</p>
    <div class="actions">
      <input
        ref="picker"
        type="file"
        accept=".json,application/json"
        multiple
        hidden
        aria-label="选择单轮报告"
        @change="importReports"
      />
      <button class="primary-button" :disabled="busy" @click="picker?.click()">
        <FolderOpen :size="17" />{{ busy ? '正在读取…' : '选择报告' }}
      </button>
      <button v-if="review" class="secondary-button" :disabled="busy" @click="downloadReview">
        <Download :size="17" />导出汇总
      </button>
      <button v-if="review" class="text-button" :disabled="busy" @click="clearReports">
        清空本页
      </button>
    </div>
    <p class="note" role="status">
      {{ notice || '仅在本页统计，不上传文件。离开页面前请导出汇总。' }}
    </p>
  </section>

  <template v-if="review">
    <div class="summary">
      <h2>{{ review.players }} 位玩家 · {{ review.runs }} 轮</h2>
      <p>
        {{
          review.missing.length
            ? '待补测 · ' + review.missing.join('、')
            : '已覆盖至少 3 位玩家、两类设备和两种光照'
        }}
      </p>
    </div>
    <dl class="metrics">
      <div>
        <dt>单印成功率</dt>
        <dd>{{ percent(review.metrics.sealSuccessRate) }}</dd>
      </div>
      <div>
        <dt>平均确认耗时</dt>
        <dd>{{ latency(review.metrics.meanConfirmationMs) }}</dd>
      </div>
      <div>
        <dt>单印混淆率</dt>
        <dd>{{ percent(review.metrics.confusionRate) }}</dd>
      </div>
      <div>
        <dt>检测 FPS</dt>
        <dd>{{ review.metrics.fps.toFixed(1) }}</dd>
      </div>
      <div>
        <dt>整招完成率</dt>
        <dd>{{ percent(review.metrics.completionRate) }}</dd>
      </div>
    </dl>

    <div class="results">
      <section class="paper">
        <h2>十二印表现</h2>
        <p class="note">按成功率从低到高排列。耗时只统计正确识别，超时单列。</p>
        <table aria-label="单印识别结果">
          <thead>
            <tr>
              <th>目标</th>
              <th>成功率</th>
              <th>耗时</th>
              <th>超时</th>
              <th>误认为</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in review.seals" :key="row.id">
              <th scope="row">{{ sealName(row.id) }}</th>
              <td>{{ percent(row.correct / review.runs) }}</td>
              <td>{{ latency(row.meanConfirmationMs) }}</td>
              <td>{{ row.timeout }}</td>
              <td class="misses">
                {{
                  row.confusions
                    .map((pair) => sealName(pair.detected) + ' × ' + pair.count)
                    .join('、') || '—'
                }}
              </td>
            </tr>
          </tbody>
        </table>
      </section>
      <div class="side">
        <section class="paper">
          <h2>设备与光照</h2>
          <table aria-label="设备与光照">
            <thead>
              <tr>
                <th>条件</th>
                <th>轮数</th>
                <th>单印成功</th>
                <th>检测 FPS</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in review.conditions" :key="row.device + row.lighting">
                <th scope="row">
                  {{ row.device === 'phone' ? '手机' : '电脑' }} ·
                  {{ row.lighting === 'bright' ? '明亮' : '偏暗' }}
                </th>
                <td>{{ row.runs }}</td>
                <td>{{ row.metrics ? percent(row.metrics.sealSuccessRate) : '—' }}</td>
                <td>{{ row.metrics?.fps.toFixed(1) ?? '—' }}</td>
              </tr>
            </tbody>
          </table>
        </section>
        <section class="paper">
          <h2>完整忍术</h2>
          <table aria-label="忍术完成率">
            <thead>
              <tr>
                <th>忍术</th>
                <th>完成轮数</th>
                <th>完成率</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in review.jutsus" :key="row.id">
                <th scope="row">{{ getJutsu(row.id)?.shortName ?? row.id }}</th>
                <td>{{ row.completed }} / {{ review.runs }}</td>
                <td>{{ percent(row.completed / review.runs) }}</td>
              </tr>
            </tbody>
          </table>
        </section>
      </div>
    </div>
  </template>
  <p v-else class="empty">
    采集目标 · 至少 3 位玩家，覆盖手机和电脑、明亮和偏暗环境。每轮完成十二印与三套忍术的测试。
  </p>
</template>

<style scoped>
.paper {
  padding: clamp(14px, 2vw, 24px);
  border: 2px solid var(--ink);
  background: var(--paper-light);
  box-shadow: var(--surface-shadow);
}
.actions,
.summary {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}
.actions {
  margin: 16px 0;
}
.summary {
  margin: 32px 0 16px;
  justify-content: space-between;
}
.summary p {
  font-size: 14px;
  color: var(--green);
  font-weight: 600;
}
h2 {
  font: 26px var(--display);
}
.empty,
.note {
  font-size: 14px;
  color: var(--muted);
  line-height: 1.7;
}
h2 + .note {
  margin-top: 8px;
}
.empty {
  margin-top: 24px;
}
.metrics {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  margin: 0 0 24px;
  padding: 12px;
  background: var(--ink);
  color: var(--paper-light);
}
.metrics div {
  padding: 10px 14px;
}
dt {
  font-size: 13px;
}
dd {
  font-size: 24px;
  margin: 4px 0 0;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.results {
  display: grid;
  grid-template-columns: 1.2fr 1fr;
  gap: 20px;
  align-items: start;
}
.side {
  display: grid;
  gap: 20px;
}
table {
  width: 100%;
  margin-top: 14px;
  border-collapse: collapse;
  text-align: left;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
th,
td {
  padding: 10px 3px;
  border-bottom: 1px solid var(--line);
}
thead th {
  color: var(--muted);
  font-weight: 500;
}
.misses {
  color: var(--red);
  max-width: 9em;
  overflow-wrap: anywhere;
}
@media (max-width: 920px) {
  .results {
    grid-template-columns: 1fr;
  }
  .metrics {
    grid-template-columns: repeat(auto-fit, minmax(132px, 1fr));
  }
}
@media (max-width: 520px) {
  .metrics div {
    padding: 8px 4px;
  }
  table {
    font-size: 12px;
  }
  th,
  td {
    padding: 10px 2px;
  }
  .misses {
    max-width: 5em;
  }
  .actions {
    gap: 8px;
  }
}
</style>
