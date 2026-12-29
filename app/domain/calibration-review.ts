import { CALIBRATION_JUTSUS, summarizeCalibration, type CalibrationReport } from './calibration'
import { SEAL_IDS, type SealId } from './types'

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function completeTrials(
  rows: unknown,
  ids: readonly string[],
  valid: (row: Record<string, unknown>) => boolean,
) {
  return (
    Array.isArray(rows) &&
    rows.length === ids.length &&
    rows.every(
      (row: unknown) =>
        record(row) &&
        typeof row.id === 'string' &&
        ids.includes(row.id) &&
        typeof row.durationMs === 'number' &&
        Number.isSafeInteger(row.durationMs) &&
        row.durationMs > 0 &&
        typeof row.frames === 'number' &&
        Number.isSafeInteger(row.frames) &&
        row.frames >= 0 &&
        valid(row),
    ) &&
    new Set(rows.map((row) => row.id)).size === ids.length
  )
}

// Check IDs and counters before accepting reports from another browser.
export function isCalibrationReport(value: unknown): value is CalibrationReport {
  return (
    record(value) &&
    value.version === 1 &&
    typeof value.runId === 'string' &&
    /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(value.runId) &&
    typeof value.player === 'string' &&
    /^(0[1-9]|[1-9]\d)$/.test(value.player) &&
    (value.device === 'phone' || value.device === 'desktop') &&
    (value.lighting === 'bright' || value.lighting === 'dim') &&
    completeTrials(
      value.seals,
      SEAL_IDS,
      (row) =>
        row.detected === null ||
        (SEAL_IDS.includes(row.detected as SealId) && Number(row.frames) > 0),
    ) &&
    completeTrials(
      value.jutsus,
      CALIBRATION_JUTSUS,
      (row) => typeof row.completed === 'boolean' && (!row.completed || Number(row.frames) > 0),
    )
  )
}

function metrics(reports: CalibrationReport[]) {
  return summarizeCalibration({
    seals: reports.flatMap((r) => r.seals),
    jutsus: reports.flatMap((r) => r.jutsus),
  })
}

// Pool observations before averaging: a run with one success must not
// contribute as much to confirmation time as a run with twelve.
export function reviewCalibration(input: CalibrationReport[]) {
  const reports = [...new Map(input.map((r) => [r.runId, r])).values()]
  if (!reports.length) return null
  const players = new Set(reports.map((r) => r.player)).size
  const missing: string[] = []
  if (players < 3) missing.push('再测 ' + (3 - players) + ' 位玩家')
  if (!reports.some((r) => r.device === 'phone')) missing.push('手机')
  if (!reports.some((r) => r.device === 'desktop')) missing.push('电脑')
  if (!reports.some((r) => r.lighting === 'bright')) missing.push('明亮环境')
  if (!reports.some((r) => r.lighting === 'dim')) missing.push('偏暗环境')

  const trials = reports.flatMap((r) => r.seals)
  const seals = SEAL_IDS.map((id) => {
    const attempts = trials.filter((t) => t.id === id)
    const correct = attempts.filter((t) => t.detected === id)
    const confusions = SEAL_IDS.filter((other) => other !== id)
      .map((other) => ({
        detected: other,
        count: attempts.filter((t) => t.detected === other).length,
      }))
      .filter((pair) => pair.count)
      .sort((a, b) => b.count - a.count)
    return {
      id,
      correct: correct.length,
      timeout: attempts.filter((t) => t.detected === null).length,
      meanConfirmationMs: correct.length
        ? correct.reduce((sum, t) => sum + t.durationMs, 0) / correct.length
        : null,
      confusions,
    }
  }).sort((a, b) => a.correct - b.correct)
  const jutsus = CALIBRATION_JUTSUS.map((id) => ({
    id,
    completed: reports.filter((r) => r.jutsus.some((j) => j.id === id && j.completed)).length,
  }))
  const conditions = (['phone', 'desktop'] as const).flatMap((device) =>
    (['bright', 'dim'] as const).map((lighting) => {
      const group = reports.filter((r) => r.device === device && r.lighting === lighting)
      return { device, lighting, runs: group.length, metrics: group.length ? metrics(group) : null }
    }),
  )
  return {
    players,
    runs: reports.length,
    missing,
    metrics: metrics(reports),
    conditions,
    seals,
    jutsus,
  }
}
