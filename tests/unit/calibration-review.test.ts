import { describe, expect, it } from 'vitest'
import { SEAL_IDS } from '../../app/domain/types'
import { CALIBRATION_JUTSUS, type CalibrationReport } from '../../app/domain/calibration'
import { isCalibrationReport, reviewCalibration } from '../../app/domain/calibration-review'

function report(player = '01'): CalibrationReport {
  return {
    version: 1,
    runId: crypto.randomUUID(),
    player,
    device: 'desktop',
    lighting: 'bright',
    seals: SEAL_IDS.map((id) => ({ id, detected: id, durationMs: 1000, frames: 10 })),
    jutsus: CALIBRATION_JUTSUS.map((id) => ({ id, completed: true, durationMs: 1000, frames: 10 })),
  }
}

describe('multi-device calibration', () => {
  it('counts a run once, independent of file name, without counting a retest as a new player', () => {
    const first = report(),
      second = report()
    expect(reviewCalibration([])).toBeNull()
    expect(reviewCalibration([first, { ...first }, second])).toMatchObject({
      runs: 2,
      players: 1,
      missing: ['再测 2 位玩家', '手机', '偏暗环境'],
    })
    const review = reviewCalibration([
      first,
      { ...report('02'), device: 'phone' },
      { ...report('03'), lighting: 'dim' },
    ])!
    expect(review.missing).toEqual([])
    expect(
      review.conditions.find((row) => row.device === 'phone' && row.lighting === 'dim'),
    ).toMatchObject({ runs: 0, metrics: null })
    expect(JSON.stringify(review)).not.toContain(first.runId)
  })

  it('distinguishes timeout from confusion and pools successful times and frames before division', () => {
    const first = report(),
      second = report('02')
    for (const seal of second.seals) {
      seal.detected = null
      seal.durationMs = 10000
    }
    second.seals[0]!.detected = 'ox'
    second.seals[1]!.detected = 'ox'
    second.seals[1]!.durationMs = 2000
    second.jutsus[0]!.completed = false
    const review = reviewCalibration([first, second])!
    expect(review.metrics).toMatchObject({
      sealSuccessRate: 13 / 24,
      confusionRate: 1 / 24,
      completionRate: 5 / 6,
    })
    expect(review.metrics.meanConfirmationMs).toBeCloseTo(14000 / 13)
    expect(review.metrics.fps).toBeCloseTo(300 / 130)
    expect(review.seals.find((row) => row.id === 'rat')).toMatchObject({
      timeout: 0,
      correct: 1,
      confusions: [{ detected: 'ox', count: 1 }],
    })
    expect(review.seals.find((row) => row.id === 'tiger')).toMatchObject({
      timeout: 1,
      correct: 1,
      confusions: [],
    })
    expect(review.jutsus[0]?.completed).toBe(1)
    second.seals[1]!.detected = null
    expect(reviewCalibration([second])?.metrics.meanConfirmationMs).toBeNull()
  })

  it('rejects incomplete or malformed samples rather than filling in missing measurements', () => {
    const run = report()
    expect(isCalibrationReport(JSON.parse(JSON.stringify(run)))).toBe(true)
    for (const invalid of [
      null,
      {},
      { ...run, player: '00' },
      { ...run, runId: '' },
      { ...run, device: 'unknown' },
      { ...run, version: 2 },
      { ...run, seals: run.seals.slice(1) },
      { ...run, jutsus: run.jutsus.slice(1) },
      { ...run, seals: run.seals.map(() => run.seals[1]) },
      { ...run, jutsus: run.jutsus.map((row) => ({ ...row, completed: 1 })) },
      ...[
        { frames: -1 },
        { frames: 0 },
        { durationMs: Infinity },
        { durationMs: 0 },
        { detected: 'fox' },
      ].map((bad) => ({ ...run, seals: run.seals.map((row) => ({ ...row, ...bad })) })),
    ]) {
      expect(isCalibrationReport(invalid)).toBe(false)
    }
  })
})
