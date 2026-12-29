import { SealStabilizer, SequenceMatcher } from './practice'
import { CALIBRATION_JUTSUS, type CalibrationReport } from './calibration'
import { SEAL_IDS, type JutsuDefinition, type RecognitionResult, type SealId } from './types'

type Task =
  | { kind: 'seal'; id: SealId; sequence: readonly SealId[] }
  | { kind: 'jutsu'; id: (typeof CALIBRATION_JUTSUS)[number]; sequence: readonly SealId[] }

export function calibrationTasks(jutsus: readonly JutsuDefinition[]) {
  const tasks: Task[] = SEAL_IDS.map((id) => ({ kind: 'seal', id, sequence: [id] }))
  for (const id of CALIBRATION_JUTSUS) {
    const item = jutsus.find((jutsu) => jutsu.id === id)
    if (!item?.sequence.length) return []
    tasks.push({ kind: 'jutsu', id, sequence: [...item.sequence] })
  }
  return tasks
}

export type TrialResult =
  | { kind: 'seal'; sample: CalibrationReport['seals'][number] }
  | { kind: 'jutsu'; sample: CalibrationReport['jutsus'][number] }

const STEP_MS = 10_000

/** Use the practice recognizer and capture clock. Never grant mastery or retain camera frames. */
export class CalibrationTrial {
  readonly task: Task
  readonly start: number
  deadline: number
  matcher: SequenceMatcher
  gate = new SealStabilizer()
  wrong: SealId | null = null
  private last = -Infinity
  private frames = 0
  private finished = false

  constructor(task: Task, now: number) {
    this.task = task
    this.matcher = new SequenceMatcher(task.sequence)
    this.start = now + 2000
    this.deadline = this.start + STEP_MS
  }

  tick(now: number) {
    if (!this.finished && now >= this.deadline) return this.finish(this.deadline, null)
  }

  push({ timestamp, seal, confidence }: RecognitionResult) {
    if (
      this.finished ||
      !Number.isFinite(timestamp) ||
      timestamp < this.start ||
      timestamp <= this.last
    )
      return
    if (timestamp >= this.deadline) return this.tick(timestamp)
    this.last = timestamp
    this.frames++
    const detected = this.gate.push(seal, confidence, timestamp)
    if (!detected) return
    if (this.task.kind === 'seal') return this.finish(timestamp, detected)
    const action = this.matcher.push(detected, timestamp)
    if (action === 'complete') return this.finish(timestamp, detected)
    this.wrong = action === 'wrong' ? detected : null
    if (action === 'progress') this.deadline = timestamp + STEP_MS
  }

  private finish(now: number, detected: SealId | null): TrialResult {
    this.finished = true
    const stats = { durationMs: Math.round(now - this.start), frames: this.frames }
    if (this.task.kind === 'seal')
      return { kind: 'seal', sample: { id: this.task.id, detected, ...stats } }
    return { kind: 'jutsu', sample: { id: this.task.id, completed: detected !== null, ...stats } }
  }
}
