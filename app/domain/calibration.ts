import type { SealId } from './types'

export const CALIBRATION_JUTSUS = ['summoning', 'fireball', 'chidori'] as const

export interface CalibrationReport {
  version: 1
  runId: string
  player: string
  device: 'phone' | 'desktop'
  lighting: 'bright' | 'dim'
  seals: { id: SealId; detected: SealId | null; durationMs: number; frames: number }[]
  jutsus: {
    id: (typeof CALIBRATION_JUTSUS)[number]
    completed: boolean
    durationMs: number
    frames: number
  }[]
}

export function summarizeCalibration({
  seals,
  jutsus,
}: Pick<CalibrationReport, 'seals' | 'jutsus'>) {
  const correct = seals.filter((item) => item.id === item.detected)
  const confused = seals.filter((item) => item.detected !== null && item.id !== item.detected)
  const samples = [...seals, ...jutsus]
  const duration = samples.reduce((sum, item) => sum + item.durationMs, 0)
  return {
    sealSuccessRate: seals.length ? correct.length / seals.length : 0,
    meanConfirmationMs: correct.length
      ? correct.reduce((sum, item) => sum + item.durationMs, 0) / correct.length
      : null,
    confusionRate: seals.length ? confused.length / seals.length : 0,
    fps: duration ? (samples.reduce((sum, item) => sum + item.frames, 0) * 1000) / duration : 0,
    completionRate: jutsus.length
      ? jutsus.filter((item) => item.completed).length / jutsus.length
      : 0,
  }
}
