<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useSeoMeta } from '#imports'
import { ArrowLeft, Camera, ChartColumn, Pause, Play } from 'lucide-vue-next'
import { useCatalog } from '../composables/useCatalog'
import { useCameraRecognition } from '../composables/useCameraRecognition'
import { CalibrationTrial, calibrationTasks, type TrialResult } from '../domain/calibration-trial'
import type { CalibrationReport } from '../domain/calibration'
import { SEAL_IDS } from '../domain/types'
import CalibrationSummary from '../components/CalibrationSummary.vue'

useSeoMeta({ title: '识别校准 · 结印修炼场' })
const { JUTSUS, getSeal, catalogError, loadCatalog } = useCatalog()
const available = computed(() => calibrationTasks(JUTSUS.value))
const player = ref('01')
const device = ref<CalibrationReport['device']>()
const lighting = ref<CalibrationReport['lighting']>()
const report = ref<CalibrationReport | null>(null)
const plan = shallowRef<ReturnType<typeof calibrationTasks>>([])
const names = shallowRef<Record<string, string>>({})
const count = computed(() =>
  report.value ? report.value.seals.length + report.value.jutsus.length : 0,
)
const task = computed(() => plan.value[count.value])
const trial = ref<CalibrationTrial | null>(null)
const step = computed(() => trial.value?.matcher.step ?? 0)
const guide = computed(() => {
  const id = task.value?.sequence[step.value]
  return id ? getSeal(id) : null
})
const video = ref<HTMLVideoElement | null>(null)
const camera = useCameraRecognition(video, (result) => commit(trial.value?.push(result)))
const { status, error, fps } = camera
const feedback = ref('')
const now = ref(0)
const preparing = computed(() => !!trial.value && now.value < trial.value.start)
const remaining = computed(() => {
  if (!trial.value) return 0
  return Math.ceil(
    ((preparing.value ? trial.value.start : trial.value.deadline) - now.value) / 1000,
  )
})
let timer: ReturnType<typeof setInterval> | undefined

function begin() {
  if (!device.value || !lighting.value || !available.value.length) return
  if (!window.isSecureContext || !window.crypto.randomUUID) {
    feedback.value = '请通过 HTTPS 或 localhost 开启校准。'
    return
  }
  // Keep the same sequences throughout a round, even if the catalog refreshes.
  plan.value = available.value
  names.value = Object.fromEntries(JUTSUS.value.map((item) => [item.id, item.shortName]))
  report.value = {
    version: 1,
    runId: window.crypto.randomUUID(),
    player: player.value,
    device: device.value,
    lighting: lighting.value,
    seals: [],
    jutsus: [],
  }
  feedback.value = ''
  void camera.start()
}

function startItem() {
  if (status.value !== 'live' || !task.value || trial.value) return
  feedback.value = ''
  now.value = performance.now()
  trial.value = new CalibrationTrial(task.value, now.value)
  timer = setInterval(() => {
    now.value = performance.now()
    commit(trial.value?.tick(now.value))
  }, 100)
}
function clearItem() {
  clearInterval(timer)
  trial.value = null
}
function commit(result?: TrialResult) {
  if (!result || !report.value) return
  clearItem()
  if (result.kind === 'seal') {
    const { id, detected, durationMs } = result.sample
    const outcome = !detected
      ? '超时未识别'
      : detected === id
        ? `确认用时 ${durationMs} 毫秒`
        : `被识别为${getSeal(detected).name}印`
    feedback.value = `${getSeal(id).name}印 · ${outcome}`
    report.value.seals.push(result.sample)
  } else {
    feedback.value = `${names.value[result.sample.id]} · ${result.sample.completed ? '整招完成' : '超时未完成'}`
    report.value.jutsus.push(result.sample)
  }
  if (!task.value) camera.stop()
}
function reset() {
  if (count.value && !window.confirm('重新校准将清空本轮结果。确认重新开始？')) return
  clearItem()
  camera.stop()
  report.value = null
  feedback.value = ''
}
watch(
  status,
  (value) => {
    if (trial.value && value !== 'live') {
      clearItem()
      feedback.value = '本项已中断，恢复摄像头后请重新开始本项。'
    }
  },
  { flush: 'sync' },
)
onBeforeUnmount(clearItem)
</script>

<template>
  <div class="calibration">
    <div class="page-heading">
      <div>
        <NuxtLink class="quiet-link" to="/"><ArrowLeft :size="16" />返回修炼场</NuxtLink>
        <h1>识别校准</h1>
      </div>
      <NuxtLink class="secondary-button" to="/calibration-report">
        <ChartColumn :size="17" />汇总多份报告
      </NuxtLink>
    </div>
    <div v-if="!report" class="setup">
      <section class="scroll">
        <p class="eyebrow">第一卷 · 十二基础印</p>
        <div class="glyphs" aria-label="十二基础印">
          <span v-for="id in SEAL_IDS" :key="id">{{ getSeal(id).name }}</span>
        </div>
        <p>
          跟随示范摆好手势。每项倒数 2 秒后计时，保持手势至少 300 毫秒。记录首次稳定识别的结果，10
          秒未确认记为超时。
        </p>
        <h2>第二卷 · 三套忍术</h2>
        <p>按顺序完成通灵之术、豪火球之术与千鸟。每一步有 10 秒，认错后可在时限内纠正。</p>
      </section>
      <form class="scroll" @submit.prevent="begin">
        <h2>本轮环境</h2>
        <label
          >匿名玩家编号
          <select v-model="player">
            <option v-for="n in 99" :key="n">{{ String(n).padStart(2, '0') }}</option>
          </select>
        </label>
        <small>换设备或光照时，同一位玩家请沿用原编号。</small>
        <fieldset>
          <legend>设备</legend>
          <label><input v-model="device" type="radio" value="phone" />手机</label>
          <label><input v-model="device" type="radio" value="desktop" />电脑</label>
        </fieldset>
        <fieldset>
          <legend>光照</legend>
          <label><input v-model="lighting" type="radio" value="bright" />明亮</label>
          <label><input v-model="lighting" type="radio" value="dim" />偏暗</label>
        </fieldset>
        <p v-if="!available.length || catalogError" role="status">
          {{ available.length ? '正在使用上次保存的目录。' : '校准所需的忍术目录不完整。' }}
          <button class="text-button" type="button" @click="loadCatalog">重新读取目录</button>
        </p>
        <p v-if="feedback" class="error-message" role="alert">{{ feedback }}</p>
        <button class="primary-button" :disabled="!device || !lighting || !available.length">
          <Camera :size="18" />开启摄像头
        </button>
      </form>
    </div>
    <div v-else-if="task && guide" class="workbench">
      <div>
        <div class="section-topline">
          <h2 class="practice-heading">
            {{ task.kind === 'seal' ? guide.name + '印 · ' + guide.animal : names[task.id] }}
          </h2>
          <span class="session-label">第 {{ count + 1 }} / {{ plan.length }} 项</span>
        </div>
        <div class="camera-stage">
          <video
            ref="video"
            muted
            playsinline
            :class="{ visible: status === 'live' }"
            aria-label="校准画面"
          />
          <div class="stage-top">
            <span class="stage-status" :class="{ on: status === 'live' }"
              ><i />{{
                status === 'loading'
                  ? '正在准备识别'
                  : status === 'live'
                    ? fps + ' FPS'
                    : '识别已停止'
              }}</span
            >
            <span v-if="trial" class="stage-status"
              >{{ preparing ? '准备' : '本步剩余' }} {{ remaining }} 秒</span
            >
          </div>
          <div v-if="preparing" class="countdown">{{ remaining }}</div>
          <div v-if="trial" class="stage-bottom">
            <span
              >{{
                trial.wrong ? '识别为' + getSeal(trial.wrong).name + '印，请重试' : '当前手势'
              }}
              · {{ guide.name }}印</span
            >
          </div>
        </div>
        <div class="camera-toolbar">
          <button v-if="status === 'live' && !trial" class="primary-button" @click="startItem">
            <Play :size="17" />开始本项
          </button>
          <button v-if="status === 'live'" class="secondary-button" @click="camera.pause">
            <Pause :size="16" />暂停
          </button>
          <button v-else-if="status !== 'loading'" class="primary-button" @click="camera.start">
            <Camera :size="17" />{{ status === 'paused' ? '继续校准' : '重试摄像头' }}
          </button>
          <button type="button" class="text-button" @click="reset">结束本轮</button>
        </div>
        <p v-if="error" class="error-message" role="alert">{{ error }}</p>
        <p role="status">{{ feedback }}</p>
      </div>
      <section class="scroll guide">
        <p class="eyebrow">本项手势 · {{ step + 1 }} / {{ task.sequence.length }}</p>
        <h2 aria-live="polite">{{ guide.name }}印 · {{ guide.animal }}</h2>
        <img :src="guide.image" :alt="guide.name + '印手势示范'" />
        <div v-if="task.kind === 'jutsu'" class="glyphs">
          <span
            v-for="(seal, index) in task.sequence"
            :key="index"
            :class="{ current: step === index }"
            >{{ getSeal(seal).name }}</span
          >
        </div>
        <p>{{ guide.hint }}</p>
      </section>
    </div>
    <CalibrationSummary v-else :report="report" :names="names" @reset="reset" />
    <p class="note">
      画面只在本机识别，不录制、不上传。校准不计入修炼进度，也不会自动修改识别阈值。离开此页将清空结果，请先导出完整报告。
    </p>
  </div>
</template>

<style scoped>
.calibration {
  max-width: 1120px;
  margin: auto;
}
.page-heading h1 {
  margin-top: 8px;
}
.setup {
  display: grid;
  grid-template-columns: 1.2fr 1fr;
  gap: 24px;
}
.scroll {
  padding: clamp(16px, 3vw, 32px);
  background: var(--paper-light);
  border: 2px solid var(--ink);
  box-shadow: var(--surface-shadow);
}
.scroll h2 {
  font: 28px var(--display);
}
.scroll p {
  font-size: 15px;
  line-height: 1.9;
}
.scroll p + h2 {
  margin: 24px 0 12px;
}
.glyphs {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 8px;
  margin: 16px 0;
}
.glyphs span {
  display: grid;
  place-items: center;
  aspect-ratio: 1;
  border: 1px solid var(--line);
  font: clamp(22px, 3vw, 34px) var(--display);
  color: var(--red);
}
.glyphs .current {
  background: var(--red);
  color: var(--paper-light);
}
form > label,
fieldset {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0;
  margin: 16px 0 6px;
  border: 0;
}
legend {
  float: left;
  margin-right: 12px;
}
label {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  gap: 6px;
}
select {
  min-height: 44px;
  padding: 6px 14px;
  color: var(--ink);
  border: 1px solid var(--line);
  background: var(--paper);
}
input {
  accent-color: var(--red);
  width: 18px;
  height: 18px;
}
small,
.note {
  color: var(--muted);
  font-size: 14px;
  line-height: 1.8;
}
.note {
  margin-top: 24px;
}
form .primary-button {
  margin-top: 16px;
  width: 100%;
}
.countdown {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background: #1e271f66;
  color: white;
  font: 64px var(--pixel);
}
.guide img {
  width: 100%;
  max-height: 230px;
  object-fit: contain;
  margin: 14px 0;
}
.guide .glyphs {
  gap: 4px;
}
.guide .glyphs span {
  font-size: 22px;
}
.stage-bottom span {
  padding: 6px 8px;
  background: #1e271fe6;
}
@media (max-width: 900px) {
  .setup {
    grid-template-columns: 1fr;
  }
  .guide {
    display: grid;
    grid-template-columns: minmax(100px, 30%) 1fr;
    gap: 6px 12px;
    align-items: center;
  }
  .guide img {
    grid-column: 1;
    grid-row: 1/5;
    margin: 0;
  }
  .guide p,
  .guide .glyphs {
    font-size: 14px;
    margin: 0;
  }
  .guide .glyphs span {
    font-size: 17px;
  }
  .camera-toolbar {
    padding: 12px 0;
    gap: 4px;
  }
  .camera-toolbar button {
    padding: 8px 10px;
  }
  .workbench {
    gap: 12px;
  }
}
@media (max-width: 480px) {
  .page-heading .secondary-button {
    padding: 8px;
  }
  .guide {
    padding: 10px;
    grid-template-columns: 95px 1fr;
  }
  .guide h2 {
    font-size: 22px;
  }
}
</style>
