import { describe, expect, it } from 'vitest'
import { CALIBRATION_JUTSUS, summarizeCalibration } from '../../app/domain/calibration'
import { CalibrationTrial, calibrationTasks } from '../../app/domain/calibration-trial'
import { SEAL_IDS, type SealId } from '../../app/domain/types'
import { JUTSUS } from '../../supabase/seed/catalog'

const plan = calibrationTasks(JUTSUS)
const frame = (timestamp: number, seal: SealId | null, confidence = 0.98) => ({
  timestamp,
  seal,
  confidence,
  box: null,
  inferenceMs: 20,
})

describe('local camera calibration', () => {
  it('uses the twelve model IDs and three full sequences, or blocks an incomplete catalog', () => {
    expect(plan.map((task) => task.id)).toEqual([...SEAL_IDS, ...CALIBRATION_JUTSUS])
    expect(calibrationTasks(JUTSUS.filter((item) => item.id !== 'chidori'))).toEqual([])
    for (const task of plan) {
      const trial = new CalibrationTrial(task, 0)
      let outcome
      for (const [index, seal] of task.sequence.entries()) {
        const time = trial.start + index * 500
        expect(trial.push(frame(time, seal))).toBeUndefined()
        outcome = trial.push(frame(time + 300, seal))
      }
      expect(outcome?.sample).toMatchObject(
        task.kind === 'seal' ? { detected: task.id } : { completed: true },
      )
      expect(trial.tick(99_000)).toBeUndefined()
    }
  })
  it('counts only fresh frames after preparation and retains the first stable confusion', () => {
    const trial = new CalibrationTrial(plan[0]!, 0)
    for (const t of [1000, 1300, 2000, 2000, 1900, 2100, 2200]) {
      expect(trial.push(frame(t, 'ox'))).toBeUndefined()
    }
    expect(trial.push(frame(2300, 'ox'))).toEqual({
      kind: 'seal',
      sample: { id: 'rat', detected: 'ox', frames: 4, durationMs: 300 },
    })
    expect(trial.push(frame(2400, 'rat'))).toBeUndefined()
  })
  it('handles frame gaps, low confidence and a stalled feed without false success', () => {
    const trial = new CalibrationTrial(plan[0]!, 0)
    for (const sample of [
      frame(2000, 'rat'),
      frame(7000, 'rat'),
      frame(7300, 'rat', 0.4),
      frame(7500, null),
    ]) {
      expect(trial.push(sample)).toBeUndefined()
    }
    expect(trial.tick(12005)?.sample).toEqual({
      id: 'rat',
      detected: null,
      durationMs: 10000,
      frames: 4,
    })
    expect(trial.push(frame(12500, 'rat'))).toBeUndefined()
  })
  it('grants a new ten-second window only after a correct step', () => {
    const trial = new CalibrationTrial(plan.at(-1)!, 0)
    trial.push(frame(11600, 'ox'))
    trial.push(frame(11900, 'ox'))
    expect(trial.matcher.step).toBe(1)
    expect(trial.deadline).toBe(21900)
    trial.push(frame(12000, 'rat'))
    trial.push(frame(12300, 'rat'))
    expect(trial.wrong).toBe('rat')
    expect(trial.push(frame(21900, 'hare'))?.sample).toEqual({
      id: 'chidori',
      completed: false,
      durationMs: 19900,
      frames: 4,
    })
  })
  it('separates timeout from confusion and weights FPS by active duration', () => {
    expect(
      summarizeCalibration({
        seals: [
          { id: 'rat', detected: 'rat', frames: 6, durationMs: 500 },
          { id: 'ox', detected: 'rat', frames: 4, durationMs: 500 },
          { id: 'hare', detected: null, frames: 50, durationMs: 10000 },
        ],
        jutsus: [
          { id: 'chidori', completed: true, frames: 30, durationMs: 2000 },
          { id: 'fireball', completed: false, frames: 25, durationMs: 10000 },
        ],
      }),
    ).toEqual({
      sealSuccessRate: 1 / 3,
      meanConfirmationMs: 500,
      confusionRate: 1 / 3,
      fps: 5,
      completionRate: 0.5,
    })
    expect(summarizeCalibration({ seals: [], jutsus: [] }).meanConfirmationMs).toBeNull()
  })
})
