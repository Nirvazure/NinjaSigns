import type { SealId } from './types'

const HOLD_MS = 300
const RELEASE_MS = 200
// Sampled at most every 80 ms. A whole hold window without evidence breaks continuity.
const MAX_FRAME_GAP_MS = 300

export class SealStabilizer {
  private candidate: SealId | null = null
  private candidateSince = 0
  private committed: SealId | null = null
  private releaseSince: number | null = null
  private lastFrame: number | null = null

  get hold() {
    return this.candidate && this.lastFrame !== null
      ? Math.min(1, (this.lastFrame - this.candidateSince) / HOLD_MS)
      : 0
  }
  get released() {
    return (
      this.releaseSince !== null &&
      this.lastFrame !== null &&
      this.lastFrame - this.releaseSince >= RELEASE_MS
    )
  }

  reset() {
    this.lastFrame = null
    this.candidate = null
    this.committed = null
    this.releaseSince = null
  }

  push(seal: SealId | null, confidence: number, now: number): SealId | null {
    if (!Number.isFinite(now) || (this.lastFrame !== null && now <= this.lastFrame)) return null
    if (this.lastFrame !== null && now - this.lastFrame > MAX_FRAME_GAP_MS) {
      // Missing frames are neither a hold nor a release of a committed seal.
      this.candidate = null
      this.releaseSince = null
    }
    this.lastFrame = now
    if (!seal || !Number.isFinite(confidence) || confidence < 0.7) {
      this.candidate = null
      this.releaseSince ??= now
      if (this.released) this.committed = null
      return null
    }
    this.releaseSince = null
    if (seal !== this.candidate) {
      this.candidate = seal
      this.candidateSince = now
      return null
    }
    if (seal === this.committed || now - this.candidateSince < HOLD_MS) return null
    this.committed = seal
    return seal
  }
}

export class SequenceMatcher {
  step = 0
  phase: 'ready' | 'casting' | 'release' = 'ready'
  private lastProgress = 0

  constructor(readonly sequence: readonly SealId[]) {}

  reset() {
    this.step = 0
    this.phase = 'ready'
    this.lastProgress = 0
  }
  tick(now: number): boolean {
    if (this.phase === 'ready' && this.step > 0 && now - this.lastProgress >= 10000) {
      this.step = 0
      return true
    }
    return false
  }
  push(seal: SealId, now: number): 'progress' | 'wrong' | 'complete' | 'blocked' {
    if (this.phase !== 'ready') return 'blocked'
    this.tick(now)
    if (seal !== this.sequence[this.step]) return 'wrong'
    this.step++
    this.lastProgress = now
    if (this.step === this.sequence.length) {
      this.phase = 'casting'
      return 'complete'
    }
    return 'progress'
  }
  finishCast() {
    if (this.phase === 'casting') {
      this.phase = 'release'
      this.step = 0
    }
  }
  release() {
    if (this.phase === 'release') this.phase = 'ready'
  }
}
