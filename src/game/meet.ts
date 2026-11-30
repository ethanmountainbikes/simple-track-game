import type { Sfx } from './audio.ts'
import { getEvent, type EventId, type EventInfo } from './events.ts'
import { EMPTY, type Intent, type Side } from './input.ts'
import { resolveLook, type Hair } from './looks.ts'
import { clamp, m, pxToM } from './math.ts'
import { Runner, type AiProfile, type Phase, type StepSignal } from './runner.ts'
import { tune } from './tune.ts'

export type { Phase } from './runner.ts'
export type { Rating } from './runner.ts'

export type BannerKind = '' | 'marks' | 'set' | 'go' | 'false' | 'finish' | 'foul' | 'nomark' | 'mark'

export type MeetResult = {
  eventId: EventId
  kind: 'time' | 'distance'
  time: number | null
  distance: number | null
  reaction: number | null
  foul: boolean
  noMark: boolean
  knocked: number
  cleared: number
  place: number | null
}

const FIELD: Array<{
  name: string
  look: number
  strength: number
  push: number
  style: AiProfile['style']
  mistakeEvery: number
}> = [
  { name: 'Nia Cole', look: 2, strength: 0.98, push: 4.55, style: 'clean', mistakeEvery: 40 },
  { name: 'Omar Lind', look: 4, strength: 0.9, push: 3.5, style: 'wild', mistakeEvery: 8 },
  { name: 'Priya Sen', look: 6, strength: 0.92, push: 4.05, style: 'clean', mistakeEvery: 40 },
]

/**
 * One athletics race. The player is a ragdoll on the near lane. Running
 * events add rival ragdolls on the lanes behind them. Only the player's
 * strides come from the keyboard or the foot buttons.
 */
export class Meet {
  phase: Phase = 'menu'
  event: EventInfo = getEvent('sprint100')
  raceTime = 0
  message = ''
  bannerKind: BannerKind = ''
  flash = 0
  progressLabel = ''
  formLabel = ''
  placeLabel = ''
  originX = m(6)
  groundY = m(8)
  finishX = m(106)
  boardX = 0
  pitEndX = 0
  camX = 0
  camY = 0
  zoom = 1
  viewW = 1280
  viewH = 720
  result: MeetResult | null = null
  readonly player: Runner
  rivals: Runner[] = []
  lookIndex = 0
  hair: Hair | null = null

  private clock = 0
  private marksUntil = 0
  private setUntil = 0
  private falseUntil = 0
  private finishHold = 0
  private finishTime = 0
  private goLeft = 0
  private sounds: Sfx[] = []
  private camReady = false
  private cssW = 1280
  private cssH = 720
  private nextRank = 1

  constructor() {
    this.player = new Runner({
      name: 'You',
      lane: 0,
      scale: 1,
      strength: 1,
      look: resolveLook(0),
      ai: null,
    })
    this.start('sprint100', { attract: true })
  }

  get ragdoll() {
    return this.player.ragdoll
  }

  get balance() {
    return this.player.balance
  }

  get groove() {
    return this.player.groove
  }

  get sinceStep() {
    return this.player.sinceStep
  }

  get speed() {
    return this.player.speed
  }

  get down() {
    return this.player.down
  }

  get footDown() {
    return this.player.footDown
  }

  get canJump() {
    return this.player.canJump
  }

  get rating() {
    return this.player.rating
  }

  get knocked() {
    return this.player.knocked
  }

  get cleared() {
    return this.player.cleared
  }

  get fouled() {
    return this.player.fouled
  }

  get noMark() {
    return this.player.noMark
  }

  get jumpDistance() {
    return this.player.jumpDistance
  }

  get zoneHalf() {
    return this.player.zoneHalf
  }

  get energy() {
    return this.player.energy
  }

  get cadence() {
    return this.player.cadence
  }

  get traveled() {
    return pxToM(this.player.x - this.originX)
  }

  get hurdles() {
    return this.player.hurdles
  }

  get puffs() {
    return this.player.puffs
  }

  /** Far lanes first, so the near runner paints on top. */
  get painters(): Runner[] {
    return [...this.rivals].sort((a, b) => b.lane - a.lane).concat(this.player)
  }

  setLook(index: number, hair?: Hair | null) {
    this.lookIndex = index
    this.hair = hair ?? null
    this.player.look = resolveLook(index, this.hair)
  }

  start(id: EventId, opts?: { setDelay?: number; attract?: boolean }) {
    this.event = getEvent(id)
    this.originX = m(6)
    this.groundY = m(8)
    this.player.look = resolveLook(this.lookIndex, this.hair)
    this.player.reset(this.event, this.originX, this.groundY)

    this.rivals = []
    if (this.event.rivals) {
      const gap = m(0.86)
      this.rivals = FIELD.map((profile, index) => {
        const ai: AiProfile = {
          style: profile.style,
          push: profile.push,
          mistakeEvery: profile.mistakeEvery,
          nextAt: 0.2,
          attempts: 0,
        }
        const runner = new Runner({
          name: profile.name,
          lane: index + 1,
          scale: 1 - (index + 1) * 0.08,
          strength: profile.strength,
          look: resolveLook(profile.look),
          ai,
        })
        runner.reset(this.event, this.originX, this.groundY - gap * (index + 1))
        return runner
      })
    }

    this.finishX = this.originX + m(this.event.distance)
    this.boardX = this.originX + m(tune.runway)
    this.pitEndX = this.boardX + m(tune.pitLength)
    this.raceTime = 0
    this.flash = 0
    this.result = null
    this.clock = 0
    this.finishTime = 0
    this.goLeft = 0
    this.sounds = []
    this.camReady = false
    this.nextRank = 1
    this.placeLabel = ''
    this.marksUntil = this.event.falseStart ? 0.72 : 0.45
    const setDelay = opts?.setDelay ?? 0.85 + Math.random() * 0.9
    this.setUntil = this.marksUntil + setDelay

    if (opts?.attract) {
      this.phase = 'menu'
      this.message = ''
      this.bannerKind = ''
      this.progressLabel = ''
      this.formLabel = ''
      this.poseField('menu')
      return
    }

    this.phase = 'marks'
    this.message = 'On your marks'
    this.bannerKind = 'marks'
    this.progressLabel = this.describeProgress()
    this.poseField('marks')
  }

  cameraScale = 1

  setCameraScale(scale: number) {
    this.cameraScale = clamp(scale, 0.62, 1.85)
    this.layout(this.cssW, this.cssH)
  }

  layout(cssW: number, cssH: number) {
    this.cssW = cssW
    this.cssH = cssH
    const widthM = (cssW < 720 ? 10.4 : Math.max(12.2, Math.min(14.2, cssW / 96))) * this.cameraScale
    this.zoom = cssW / (widthM * 90)
    this.viewW = cssW / this.zoom
    this.viewH = cssH / this.zoom
  }

  update(dt: number, intent: Intent) {
    this.clock += dt
    if (this.phase === 'marks' && this.clock >= this.marksUntil) {
      if (this.event.falseStart) {
        this.phase = 'set'
        this.message = 'Set'
        this.bannerKind = 'set'
      } else {
        this.go()
      }
    } else if (this.phase === 'set' && this.clock >= this.setUntil) {
      this.go()
    } else if (this.phase === 'falseStart' && this.clock >= this.falseUntil) {
      this.start(this.event.id)
      return
    }

    const live = this.phase === 'race' || this.phase === 'flight'
    if (live) this.raceTime += dt
    this.flash = Math.max(0, this.flash - dt * 2.6)

    let playerIntent = EMPTY
    if (this.phase === 'set' && (intent.stride || intent.jump || intent.lean)) {
      this.declareFalseStart()
    } else if (live) {
      playerIntent = intent
    }

    const signal = this.player.step(dt, playerIntent, this.phase, this.raceTime)
    this.sounds.push(...this.player.takeSounds())
    this.applySignal(signal)

    for (const rival of this.rivals) {
      const phase = this.rivalPhase(rival)
      const rivalIntent = phase === 'race' ? this.intentFor(rival) : EMPTY
      rival.step(dt, rivalIntent, phase, this.raceTime)
      rival.takeSounds()
    }
    this.assignRanks()

    if (this.bannerKind === 'go') {
      this.goLeft -= dt
      if (this.goLeft <= 0) {
        this.bannerKind = ''
        this.message = ''
      }
    }

    if (this.phase === 'finishing') {
      this.finishHold -= dt
      if (this.finishHold <= 0) this.complete()
    }

    this.updateCamera()
    this.progressLabel = this.describeProgress()
    this.formLabel = this.paceNote()
    this.placeLabel =
      this.event.kind === 'time' && this.rivals.length > 0 && this.phase !== 'menu' ? ordinal(this.placeOf(this.player)) : ''
  }

  consumeSounds(): Sfx[] {
    const sounds = this.sounds
    this.sounds = []
    return sounds
  }

  boardDistance() {
    return this.player.boardDistance()
  }

  nextHurdleDistance() {
    return this.player.nextHurdleDistance()
  }

  private poseField(phase: Phase) {
    this.player.step(0, EMPTY, phase, 0)
    for (const rival of this.rivals) rival.step(0, EMPTY, phase, 0)
  }

  private go() {
    this.phase = 'race'
    this.raceTime = 0
    this.player.beginRace()
    for (const rival of this.rivals) rival.beginRace()
    this.message = 'Go'
    this.bannerKind = 'go'
    this.goLeft = 0.48
    this.flash = 1
    this.sounds.push('gun')
    this.nextRank = 1
  }

  private declareFalseStart() {
    this.phase = 'falseStart'
    this.message = 'False start'
    this.bannerKind = 'false'
    this.falseUntil = this.clock + 1.15
    this.flash = 0.35
    this.sounds.push('false')
    this.player.jolt()
  }

  private applySignal(signal: StepSignal) {
    if (signal.kind === 'takeoff') {
      this.phase = 'flight'
      return
    }
    if (signal.kind === 'finish') {
      this.finishTime = this.player.finishTime ?? this.raceTime
      this.phase = 'finishing'
      this.finishHold = 0.95
      this.message = 'Finish'
      this.bannerKind = 'finish'
      return
    }
    if (signal.kind === 'runthrough') {
      this.phase = 'finishing'
      this.finishHold = 0.9
      this.message = 'No jump'
      this.bannerKind = 'nomark'
      return
    }
    if (signal.kind === 'landing') {
      this.phase = 'finishing'
      this.finishHold = 1.2
      if (signal.result === 'foul') {
        this.message = 'Foul'
        this.bannerKind = 'foul'
      } else if (signal.result === 'nomark') {
        this.message = 'No jump'
        this.bannerKind = 'nomark'
      } else {
        this.message = `${this.player.jumpDistance.toFixed(2)} m`
        this.bannerKind = 'mark'
      }
    }
  }

  private rivalPhase(rival: Runner): Phase {
    if (rival.finished) return 'done'
    if (this.phase === 'menu' || this.phase === 'marks' || this.phase === 'set' || this.phase === 'falseStart') {
      return this.phase
    }
    return 'race'
  }

  private intentFor(runner: Runner): Intent {
    const ai = runner.ai
    if (!ai || runner.finished) return EMPTY
    let stride: Side | null = null
    let jump = false
    if (runner.footDown && this.raceTime >= ai.nextAt) {
      ai.attempts += 1
      const burst =
        ai.style === 'wild' && ai.attempts > 4 && (ai.attempts % ai.mistakeEvery === 0 || ai.attempts % ai.mistakeEvery === 1)
      stride = burst ? (runner.expectedSide === 'left' ? 'right' : 'left') : runner.expectedSide
      ai.nextAt = this.raceTime + 1 / Math.max(2.2, ai.push)
    }
    if (this.event.hurdles && runner.canJump) {
      const next = runner.nextHurdleDistance()
      if (next !== null && runner.speed > 2.5) {
        const eta = next / Math.max(0.3, runner.speed)
        const slop = ai.style === 'wild' ? 0.07 : 0
        if (eta < 0.5 && eta > 0.26 + slop) jump = true
      }
    }
    return { stride, jump, lean: false, holdLeft: 0, holdRight: 0 }
  }

  private assignRanks() {
    if (this.event.kind !== 'time') return
    if (this.phase === 'menu' || this.phase === 'marks' || this.phase === 'set') return
    const field = [this.player, ...this.rivals]
    const pending = field
      .filter((runner) => runner.finished && runner.rank == null)
      .sort((a, b) => b.x - a.x || a.lane - b.lane)
    for (const runner of pending) runner.rank = this.nextRank++
  }

  private placeOf(runner: Runner) {
    const field = [this.player, ...this.rivals]
    let place = 1
    for (const other of field) {
      if (other === runner) continue
      if (this.ahead(other, runner)) place += 1
    }
    return place
  }

  private ahead(a: Runner, b: Runner) {
    if (a.rank != null && b.rank != null) return a.rank < b.rank
    if (a.rank != null) return true
    if (b.rank != null) return false
    const dx = a.x - b.x
    if (Math.abs(dx) < m(0.2)) return a.lane < b.lane
    return a.x > b.x
  }

  private complete() {
    if (this.phase === 'done') return
    this.phase = 'done'
    const place = this.event.kind === 'time' && this.rivals.length > 0 ? this.placeOf(this.player) : null
    this.result = {
      eventId: this.event.id,
      kind: this.event.kind,
      time: this.event.kind === 'time' ? this.finishTime : this.raceTime,
      distance: this.event.kind === 'distance' ? this.player.jumpDistance : null,
      reaction: this.player.reaction,
      foul: this.player.fouled,
      noMark: this.player.noMark,
      knocked: this.player.knocked,
      cleared: this.player.cleared,
      place,
    }
    if (place) this.placeLabel = ordinal(place)
  }

  private updateCamera() {
    if (this.viewW <= 0) return
    const aspect = this.cssH / Math.max(1, this.cssW)
    const crowded = this.rivals.length > 0
    const stack = crowded ? this.rivals.length * 0.86 + 1.6 : 1.3
    const needed = (stack * 90) / Math.max(1, this.viewH)
    const base = crowded ? (aspect > 1.15 ? 0.68 : 0.72) : 0.66
    const groundFrac = clamp(Math.max(base, needed), 0.62, 0.78)
    const lift = Math.max(0, this.groundY - m(1.75) - this.player.ragdoll.torso.position.y)
    const targetX = this.player.ragdoll.torso.position.x - this.viewW * (crowded ? 0.55 : 0.4)
    const targetY = this.groundY - lift * 0.5 - this.viewH * groundFrac
    if (!this.camReady) {
      this.camX = targetX
      this.camY = targetY
      this.camReady = true
      return
    }
    this.camX += (targetX - this.camX) * 0.14
    this.camY += (targetY - this.camY) * 0.1
  }

  private paceNote() {
    if (this.player.rating === 'clip' && this.raceTime <= this.player.ratingUntil) return 'Clip'
    if (this.phase !== 'race' && this.phase !== 'flight') return ''
    if (this.player.cadence > tune.paceHigh) return 'Off balance'
    if (this.player.cadence < tune.paceLow && this.player.cadence > 0.3) return 'Too slow'
    if (this.player.cadence >= tune.paceLow) return 'In the zone'
    return ''
  }

  private describeProgress() {
    if (this.event.kind === 'distance') {
      if (this.phase === 'flight') return 'In the air'
      if ((this.phase === 'finishing' || this.phase === 'done') && this.message) return this.message
      const gap = this.boardDistance()
      if (gap > 0.05) return `Board in ${gap.toFixed(1)} m`
      return 'Takeoff'
    }
    if (this.event.hurdles) {
      const next = this.nextHurdleDistance()
      if (next === null) {
        const left = pxToM(this.finishX - this.player.x)
        return left > 0 ? `${left.toFixed(0)} m to go` : 'Finish'
      }
      if (next > 0) return `Hurdle in ${next.toFixed(1)} m`
    }
    const run = pxToM(this.player.x - this.originX)
    return `${Math.max(0, Math.min(this.event.distance, run)).toFixed(0)} m`
  }
}

export function ordinal(place: number) {
  const v = place % 100
  if (v >= 11 && v <= 13) return `${place}th`
  const tail = place % 10
  if (tail === 1) return `${place}st`
  if (tail === 2) return `${place}nd`
  if (tail === 3) return `${place}rd`
  return `${place}th`
}
