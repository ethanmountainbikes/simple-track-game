import Matter from 'matter-js'
import { getEvent, type EventId, type EventInfo } from './events.ts'
import {
  clamp,
  clamp01,
  frameToMps,
  GRAVITY_Y,
  lerp,
  localPoint,
  m,
  mpsToFrame,
  normAngle,
  PPM,
  pxToM,
} from './math.ts'
import { createRagdoll, footPoint, standRagdoll, toePoint, type Ragdoll } from './ragdoll.ts'
import type { Sfx } from './audio.ts'
import type { Intent, Side } from './input.ts'
import { limb, tune } from './tune.ts'

export type Phase =
  | 'menu'
  | 'marks'
  | 'set'
  | 'race'
  | 'flight'
  | 'finishing'
  | 'done'
  | 'falseStart'

export type Rating = 'smooth' | 'good' | 'quick' | 'rushed' | 'late' | 'stumble' | 'clip'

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
}

export type Hurdle = {
  x: number
  fallen: boolean
  cleared: boolean
  angle: number
  spin: number
}

export type Puff = {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  max: number
  r: number
}

type Pose = {
  lHip: number
  rHip: number
  lKnee: number
  rKnee: number
  lArm: number
  rArm: number
}

const NEUTRAL: Pose = {
  lHip: 0.04,
  rHip: -0.04,
  lKnee: 0.12,
  rKnee: 0.12,
  lArm: 0.08,
  rArm: -0.08,
}

const FORM: Record<Rating, string> = {
  smooth: 'Smooth',
  good: 'Good',
  quick: 'Quick',
  rushed: 'Rushed',
  late: 'Late',
  stumble: 'Stumble',
  clip: 'Clip',
}

/**
 * One athletics event.
 *
 * The ragdoll is a real Matter.js body. Steps add the same forward kick to
 * every part, and joint servos play a stride. `balance` (0 to 1) is form:
 * high form keeps the torso stacked, low form lets a stumble or a clipped
 * hurdle turn into a faceplant. Get-up steps put form back.
 */
export class Meet {
  phase: Phase = 'menu'
  event: EventInfo = getEvent('sprint100')
  raceTime = 0
  reaction: number | null = null
  balance = 1
  groove = tune.cadenceSlow
  sinceStep = 0
  speed = 0
  down = false
  footDown = false
  canJump = false
  rating: Rating | null = null
  ratingUntil = 0
  knocked = 0
  cleared = 0
  fouled = false
  noMark = false
  jumpDistance = 0
  message = ''
  bannerKind: BannerKind = ''
  flash = 0
  progressLabel = ''
  formLabel = ''
  zoneHalf = 0.16
  ragdoll: Ragdoll
  hurdles: Hurdle[] = []
  puffs: Puff[] = []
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

  private engine: Matter.Engine
  private clock = 0
  private marksUntil = 0
  private setUntil = 0
  private falseUntil = 0
  private finishHold = 0
  private finishTime = 0
  private goLeft = 0
  private useSet = true
  private expected: Side = 'left'
  private stance: Side = 'right'
  private steps = 0
  private lastStepAt = 0
  private poseT = 0
  private airPose: 'hurdle' | 'long' | null = null
  private airTime = 0
  private leftGround = false
  private wasOffGround = false
  private landingGrace = false
  private jumpLock = 0
  private buckleSide: Side | null = null
  private buckleUntil = 0
  private stun = 0
  private sounds: Sfx[] = []
  private prevSamples: Array<{ x: number; y: number }> = []
  private camReady = false
  private cssW = 1280
  private cssH = 720

  constructor() {
    this.engine = Matter.Engine.create()
    this.ragdoll = createRagdoll(this.originX, this.groundY)
    this.start('sprint100', { attract: true })
  }

  start(id: EventId, opts?: { setDelay?: number; attract?: boolean }) {
    this.event = getEvent(id)
    this.engine = Matter.Engine.create({
      gravity: { x: 0, y: GRAVITY_Y, scale: 0.001 },
      enableSleeping: false,
    })
    this.engine.positionIterations = 12
    this.engine.velocityIterations = 8

    this.originX = m(6)
    this.groundY = m(8)
    this.ragdoll = createRagdoll(this.originX, this.groundY)
    const ground = Matter.Bodies.rectangle(m(80), this.groundY + m(2), m(500), m(4), {
      isStatic: true,
      friction: 0.06,
      restitution: 0,
      label: 'ground',
    })
    Matter.Composite.add(this.engine.world, [
      ground,
      ...this.ragdoll.bodies,
      ...this.ragdoll.anchors.map((anchor) => anchor.constraint),
    ])

    this.finishX = this.originX + m(this.event.distance)
    this.boardX = this.originX + m(tune.runway)
    this.pitEndX = this.boardX + m(tune.pitLength)
    this.hurdles = []
    if (id === 'hurdles110') {
      for (let i = 0; i < tune.hurdleCount; i++) {
        this.hurdles.push({
          x: this.originX + m(tune.hurdleFirst + tune.hurdleGap * i),
          fallen: false,
          cleared: false,
          angle: 0,
          spin: 0,
        })
      }
    }

    this.phase = 'marks'
    this.raceTime = 0
    this.reaction = null
    this.balance = 1
    this.groove = tune.cadenceSlow
    this.sinceStep = 0
    this.speed = 0
    this.down = false
    this.footDown = true
    this.canJump = false
    this.rating = null
    this.ratingUntil = 0
    this.knocked = 0
    this.cleared = 0
    this.fouled = false
    this.noMark = false
    this.jumpDistance = 0
    this.flash = 0
    this.result = null
    this.clock = 0
    this.finishTime = 0
    this.goLeft = 0
    this.expected = 'left'
    this.stance = 'right'
    this.steps = 0
    this.lastStepAt = 0
    this.poseT = 0
    this.airPose = null
    this.airTime = 0
    this.leftGround = false
    this.wasOffGround = false
    this.landingGrace = false
    this.jumpLock = 0
    this.buckleSide = null
    this.buckleUntil = 0
    this.stun = 0
    this.sounds = []
    this.prevSamples = []
    this.camReady = false
    this.puffs = []
    this.useSet = this.event.falseStart
    this.marksUntil = this.event.falseStart ? 0.72 : 0.45
    const setDelay = opts?.setDelay ?? 0.85 + Math.random() * 0.9
    this.setUntil = this.marksUntil + setDelay

    if (opts?.attract) {
      this.phase = 'menu'
      this.message = ''
      this.bannerKind = ''
      this.progressLabel = ''
      this.formLabel = ''
      return
    }

    this.phase = 'marks'
    this.message = 'On your marks'
    this.bannerKind = 'marks'
    this.progressLabel = this.describeProgress()
  }

  layout(cssW: number, cssH: number) {
    this.cssW = cssW
    this.cssH = cssH
    const widthM = cssW < 720 ? 9.4 : Math.max(12.5, Math.min(16, cssW / 92))
    this.zoom = cssW / (widthM * PPM)
    this.viewW = cssW / this.zoom
    this.viewH = cssH / this.zoom
  }

  update(dt: number, intent: Intent) {
    this.clock += dt
    if (this.phase === 'marks' && this.clock >= this.marksUntil) {
      if (this.useSet) {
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
    this.sinceStep = this.steps === 0 ? this.raceTime : this.raceTime - this.lastStepAt
    this.jumpLock = Math.max(0, this.jumpLock - dt)
    this.stun = Math.max(0, this.stun - dt)
    this.flash = Math.max(0, this.flash - dt * 2.6)
    if (this.airPose) this.airTime += dt

    if (this.phase === 'set' && (intent.stride || intent.jump)) {
      this.declareFalseStart()
    } else if (live) {
      if (intent.jump) this.tryJump()
      if (intent.stride) this.onStride(intent.stride)
    }

    this.poseT = Math.min(1, this.poseT + dt / Math.max(0.1, this.groove * 0.8))
    this.applyMuscles()
    Matter.Engine.update(this.engine, dt * 1000)
    this.afterPhysics(dt)
    this.updatePuffs(dt)
    this.updateHurdleMotion(dt)
    this.updateCamera()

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

    this.progressLabel = this.describeProgress()
    this.formLabel = this.rating && this.raceTime <= this.ratingUntil ? FORM[this.rating] : ''
    const tight = this.tightness()
    this.zoneHalf = 0.16 - tight * 0.06
  }

  consumeSounds(): Sfx[] {
    const sounds = this.sounds
    this.sounds = []
    return sounds
  }

  /** Meters from the toe to the foul line. Positive means the toe is still behind it. */
  boardDistance() {
    return pxToM(this.boardX - this.frontToe())
  }

  /** Meters from the torso to the next standing hurdle. */
  nextHurdleDistance() {
    const next = this.hurdles.find((hurdle) => !hurdle.cleared && !hurdle.fallen)
    if (!next) return null
    return pxToM(next.x - this.ragdoll.torso.position.x)
  }

  private go() {
    this.phase = 'race'
    this.raceTime = 0
    this.lastStepAt = 0
    this.sinceStep = 0
    this.message = 'Go'
    this.bannerKind = 'go'
    this.goLeft = 0.48
    this.flash = 1
    this.sounds.push('gun')
  }

  private declareFalseStart() {
    this.phase = 'falseStart'
    this.message = 'False start'
    this.bannerKind = 'false'
    this.falseUntil = this.clock + 1.15
    this.flash = 0.35
    this.sounds.push('false')
    Matter.Body.setAngularVelocity(this.ragdoll.torso, tune.stumbleSpin)
    this.balance = 0.72
  }

  private onStride(side: Side) {
    if (this.steps > 0 && side !== this.expected) {
      this.stumble(side)
      return
    }

    const dt = this.steps === 0 ? this.groove : this.raceTime - this.lastStepAt
    const ratio = this.steps === 0 ? 1 : dt / Math.max(0.05, this.groove)
    const tight = this.tightness()
    const perfect = 0.16 - tight * 0.06
    const rushedCut = 0.46 + tight * 0.22
    let rating: Rating
    let quality: number

    if (this.landingGrace) {
      this.landingGrace = false
      rating = ratio < 1.45 ? 'good' : 'late'
      quality = rating === 'good' ? 0.64 : 0.28
      if (rating === 'late') this.balance -= tune.balance.late * 0.5
    } else if (this.steps < 2 && ratio > 0.35 && ratio < 1.5) {
      rating = ratio > 0.82 && ratio < 1.18 ? 'smooth' : 'good'
      quality = rating === 'smooth' ? 0.95 : 0.72
      this.balance += 0.02
    } else if (ratio < rushedCut) {
      rating = 'rushed'
      quality = 0.08
      this.balance -= tune.balance.rushed
      this.buckle(side, 0.18)
      this.addSpin(tune.stumbleSpin * 0.6)
    } else if (ratio < 1 - perfect) {
      rating = 'quick'
      quality = 0.76
      this.balance += tune.balance.quick
    } else if (ratio <= 1 + perfect) {
      rating = 'smooth'
      quality = 1
      this.balance += tune.balance.smooth
    } else if (ratio <= 1 + perfect + 0.24) {
      rating = 'good'
      quality = 0.5
    } else {
      rating = 'late'
      quality = ratio > 1.9 ? 0.1 : 0.26
      this.balance -= tune.balance.late * (ratio > 1.9 ? 1.6 : 1)
    }

    if (this.steps > 0 && (rating === 'quick' || rating === 'smooth' || rating === 'good')) {
      const target = clamp(dt, tune.cadenceFast, tune.cadenceSlow)
      if (target < this.groove) {
        const follow = rating === 'quick' ? 0.55 : 0.32
        this.groove += (target - this.groove) * follow
      }
    } else if (rating === 'late' || rating === 'rushed') {
      this.groove = Math.min(tune.cadenceSlow, this.groove + 0.02)
    }

    if (this.down && (rating === 'smooth' || rating === 'good' || rating === 'quick')) {
      this.balance += tune.balance.recover
      const torso = this.ragdoll.torso
      Matter.Body.setAngularVelocity(torso, torso.angularVelocity - normAngle(torso.angle) * 0.14)
    }

    this.balance = clamp01(this.balance)
    this.expected = side === 'left' ? 'right' : 'left'
    this.stance = side
    this.steps += 1
    this.lastStepAt = this.raceTime
    this.poseT = 0
    this.rating = rating
    this.ratingUntil = this.raceTime + 0.45
    if (this.reaction === null) this.reaction = this.raceTime

    let gain =
      quality *
      tune.stepGain *
      (0.45 + 0.7 * Math.max(0, 1 - this.speed / (tune.maxSpeed * 1.06))) *
      (0.75 + 0.4 * this.tightness())
    if (!this.footDown) gain *= 0.2
    if (this.down) gain *= 0.16
    this.boost(gain, this.footDown ? tune.stepHop * quality : 0)

    if (rating === 'smooth') this.sounds.push('smooth')
    else if (rating === 'rushed') this.sounds.push('stumble')
    else this.sounds.push('step')

    if (this.footDown && quality > 0.4) {
      const foot = footPoint(side === 'left' ? this.ragdoll.shinL : this.ragdoll.shinR)
      this.spawnDust(foot.x, this.groundY)
    }
  }

  private stumble(side: Side) {
    this.balance = clamp01(this.balance - tune.balance.sameSide)
    this.rating = 'stumble'
    this.ratingUntil = this.raceTime + 0.55
    this.buckle(side, 0.34)
    this.addSpin(tune.stumbleSpin)
    this.groove = Math.min(tune.cadenceSlow, this.groove + 0.03)
    this.sounds.push('stumble')
  }

  private buckle(side: Side, duration: number) {
    this.buckleSide = side
    this.buckleUntil = this.raceTime + duration
  }

  private addSpin(amount: number) {
    const torso = this.ragdoll.torso
    Matter.Body.setAngularVelocity(torso, torso.angularVelocity + amount)
  }

  private tryJump() {
    if (!this.footDown || this.jumpLock > 0 || this.down || this.phase !== 'race') return
    this.jumpLock = 0.24
    this.airTime = 0
    this.leftGround = false
    if (this.event.kind === 'distance') {
      this.fouled = this.frontToe() > this.boardX + m(0.04)
      this.phase = 'flight'
      this.airPose = 'long'
    } else {
      this.airPose = 'hurdle'
    }
    const hop = mpsToFrame(-(this.event.kind === 'distance' ? tune.longJump : tune.hurdleJump))
    const kick = mpsToFrame(0.28)
    for (const body of this.ragdoll.bodies) {
      const velocity = Matter.Body.getVelocity(body)
      Matter.Body.setVelocity(body, { x: velocity.x + kick, y: hop })
    }
    this.sounds.push('jump')
  }

  private boost(gainMps: number, hopMps: number) {
    if (gainMps <= 0 && hopMps <= 0) return
    const dvx = mpsToFrame(gainMps)
    const dvy = mpsToFrame(-hopMps)
    for (const body of this.ragdoll.bodies) {
      const velocity = Matter.Body.getVelocity(body)
      Matter.Body.setVelocity(body, { x: velocity.x + dvx, y: velocity.y + dvy })
    }
  }

  private applyMuscles() {
    const drive = this.airPose ? 1.45 : this.frozen() ? 1.2 : this.down ? 0.3 : 0.38 + 0.62 * this.balance
    let pose = this.steps === 0 && !this.airPose ? { ...NEUTRAL } : this.gaitPose(this.stance, this.poseT)
    if (this.airPose === 'long') {
      pose = this.airTime < 0.26 ? this.tuckPose() : this.longPose()
    } else if (this.airPose === 'hurdle') {
      const next = this.nextHurdleDistance()
      const clearing = next !== null && next < 1.15 && next > -0.75
      const rising = frameToMps(Matter.Body.getVelocity(this.ragdoll.torso).y) < 1
      pose = clearing || rising ? this.tuckPose() : this.landPose()
    }
    if (this.buckleSide && this.raceTime < this.buckleUntil) {
      if (this.buckleSide === 'left') {
        pose.lKnee = 1.45
        pose.lHip = 0.2
      } else {
        pose.rKnee = 1.45
        pose.rHip = 0.2
      }
    }

    const torso = this.ragdoll.torso
    const reaction = this.airPose ? 0 : tune.reaction
    this.servo(this.ragdoll.thighL, torso, pose.lHip, -1.2, 0.7, tune.hipKp * drive, tune.hipKd, reaction)
    this.servo(this.ragdoll.thighR, torso, pose.rHip, -1.2, 0.7, tune.hipKp * drive, tune.hipKd, reaction)
    this.servo(this.ragdoll.shinL, this.ragdoll.thighL, pose.lKnee, -0.18, 1.62, tune.kneeKp * drive, tune.kneeKd, reaction)
    this.servo(this.ragdoll.shinR, this.ragdoll.thighR, pose.rKnee, -0.18, 1.62, tune.kneeKp * drive, tune.kneeKd, reaction)
    this.servo(this.ragdoll.armL, torso, pose.lArm, -1.35, 0.95, tune.armKp * drive, tune.armKd, reaction)
    this.servo(this.ragdoll.armR, torso, pose.rArm, -1.35, 0.95, tune.armKp * drive, tune.armKd, reaction)
    this.servo(this.ragdoll.head, torso, 0, -0.6, 0.6, tune.neckKp * drive, tune.neckKd, 0)

    const assist =
      (this.frozen() ? 1.35 : this.down ? 0.1 : 0.32 + 0.68 * this.balance) * (this.stun > 0 ? 0.28 : 1)
    const lean = this.down ? 0.2 : 0.06 + clamp(this.speed / 10, 0, 1) * 0.16
    const err = normAngle(lean - torso.angle)
    torso.torque += err * tune.uprightKp * assist - torso.angularVelocity * tune.uprightKd * assist
  }

  private servo(
    body: Matter.Body,
    parent: Matter.Body,
    target: number,
    min: number,
    max: number,
    kp: number,
    kd: number,
    reaction: number,
  ) {
    const rel = normAngle(body.angle - parent.angle)
    const goal = clamp(target, min, max)
    const err = normAngle(goal - rel)
    const rate = body.angularVelocity - parent.angularVelocity
    let torque = err * kp - rate * kd
    if (rel < min) torque += (min - rel) * kp * 5
    if (rel > max) torque += (max - rel) * kp * 5
    body.torque += torque
    parent.torque -= torque * reaction
  }

  private afterPhysics(dt: number) {
    const torso = this.ragdoll.torso
    if (!Number.isFinite(torso.position.x) || !Number.isFinite(torso.position.y)) {
      standRagdoll(this.ragdoll, this.originX, this.groundY)
      return
    }

    this.speed = Math.max(0, frameToMps(Matter.Body.getVelocity(torso).x))
    const feet = [footPoint(this.ragdoll.shinL), footPoint(this.ragdoll.shinR)]
    this.footDown = feet.some((foot) => foot.y >= this.groundY - m(0.16))
    this.canJump = this.footDown && this.jumpLock <= 0 && !this.down && this.phase === 'race'

    if (this.wasOffGround && this.footDown && (this.phase === 'race' || this.phase === 'flight')) {
      this.landingGrace = true
      this.lastStepAt = this.raceTime
    }
    this.wasOffGround = !this.footDown

    if (this.airPose === 'hurdle' && this.footDown && this.airTime > 0.18 && this.phase !== 'flight') {
      this.airPose = null
      if (!this.down) this.boost(0.45, 0)
    }

    this.capMotion()

    if (this.frozen()) {
      this.holdStartLine()
    } else {
      this.updateBalance(dt)
      this.checkHurdles()
      this.checkFinish()
      this.checkJumpLanding()
      this.checkRunThrough()
    }

    if (!this.down && this.phase === 'race' && this.sinceStep > this.groove * 1.4) {
      this.balance += (0.82 - this.balance) * dt * 0.3
      this.balance = clamp01(this.balance)
    }
  }

  private holdStartLine() {
    const dx = this.originX - this.ragdoll.torso.position.x
    for (const body of this.ragdoll.bodies) {
      Matter.Body.setPosition(body, { x: body.position.x + dx, y: body.position.y })
      const velocity = Matter.Body.getVelocity(body)
      Matter.Body.setVelocity(body, { x: 0, y: velocity.y })
    }
    const collapsed =
      Math.abs(this.ragdoll.torso.angle) > 0.5 ||
      this.ragdoll.head.position.y > this.groundY - m(0.55)
    if (collapsed) standRagdoll(this.ragdoll, this.originX, this.groundY)
    this.down = false
    this.balance = 1
    this.speed = 0
  }

  private updateBalance(dt: number) {
    const lean = Math.abs(normAngle(this.ragdoll.torso.angle))
    const headDown = this.ragdoll.head.bounds.max.y >= this.groundY - m(0.04)
    if (this.balance <= 0.04 || lean > 1.08 || (headDown && lean > 0.5)) this.down = true
    if (this.down && lean < 0.4 && this.balance > 0.68 && this.footDown && !headDown) this.down = false
    if (this.down) this.balance = Math.max(0, this.balance - dt * 0.02)
  }

  private checkHurdles() {
    if (this.event.id !== 'hurdles110') return
    if (this.phase !== 'race' && this.phase !== 'flight' && this.phase !== 'finishing') return
    const samples = this.samplePoints()
    const barTop = this.groundY - m(tune.hurdleHeight)
    const half = m(0.2)
    for (const hurdle of this.hurdles) {
      if (hurdle.fallen || hurdle.cleared) continue
      let hit = false
      for (let i = 0; i < samples.length; i++) {
        const now = samples[i]
        if (!now) continue
        if (this.hitsBar(this.prevSamples[i], now, hurdle.x, barTop, half)) {
          hit = true
          break
        }
      }
      if (hit) this.knock(hurdle)
      else if (this.ragdoll.torso.position.x > hurdle.x + m(0.55)) {
        hurdle.cleared = true
        this.cleared += 1
      }
    }
    this.prevSamples = samples
  }

  private knock(hurdle: Hurdle) {
    hurdle.fallen = true
    hurdle.spin = 1.6
    this.knocked += 1
    this.balance = clamp01(Math.min(this.balance, 0.72) - tune.balance.clip)
    this.stun = 0.38
    this.addSpin(tune.clipSpin)
    for (const body of this.ragdoll.bodies) {
      const velocity = Matter.Body.getVelocity(body)
      Matter.Body.setVelocity(body, { x: velocity.x * 0.6, y: velocity.y })
    }
    this.rating = 'clip'
    this.ratingUntil = this.raceTime + 0.7
    this.sounds.push('clip')
  }

  private checkFinish() {
    if (this.event.kind !== 'time') return
    if (this.phase !== 'race' && this.phase !== 'flight') return
    if (this.ragdoll.torso.position.x < this.finishX) return
    this.finishTime = this.raceTime
    this.phase = 'finishing'
    this.finishHold = 0.95
    this.message = 'Finish'
    this.bannerKind = 'finish'
    this.sounds.push('finish')
  }

  private checkJumpLanding() {
    if (this.phase !== 'flight') return
    if (!this.footDown) this.leftGround = true
    if (this.leftGround && this.footDown && this.airTime > 0.16) this.landJump()
  }

  private landJump() {
    const feet = [footPoint(this.ragdoll.shinL), footPoint(this.ragdoll.shinR)]
    let rear = Math.min(feet[0].x, feet[1].x)
    if (this.ragdoll.head.bounds.max.y > this.groundY - m(0.08)) {
      rear = Math.min(rear, this.ragdoll.head.bounds.min.x)
    }
    const distance = pxToM(rear - this.boardX)
    if (distance < 0) {
      this.noMark = true
      this.jumpDistance = 0
    } else {
      this.jumpDistance = distance
    }
    this.phase = 'finishing'
    this.finishHold = 1.2
    this.airPose = null
    if (this.fouled) {
      this.message = 'Foul'
      this.bannerKind = 'foul'
    } else if (this.noMark) {
      this.message = 'No jump'
      this.bannerKind = 'nomark'
    } else {
      this.message = `${this.jumpDistance.toFixed(2)} m`
      this.bannerKind = 'mark'
    }
    this.sounds.push('land')
    this.balance = Math.min(this.balance, 0.4)
    for (const body of this.ragdoll.bodies) {
      const velocity = Matter.Body.getVelocity(body)
      Matter.Body.setVelocity(body, { x: velocity.x * 0.7, y: velocity.y * 0.18 })
    }
    this.addSpin(0.04)
  }

  private checkRunThrough() {
    if (this.event.kind !== 'distance' || this.phase !== 'race') return
    if (this.ragdoll.torso.position.x <= this.boardX + m(1.15)) return
    this.noMark = true
    this.phase = 'finishing'
    this.finishHold = 0.9
    this.message = 'No jump'
    this.bannerKind = 'nomark'
    this.sounds.push('false')
  }

  private complete() {
    if (this.phase === 'done') return
    this.phase = 'done'
    this.result = {
      eventId: this.event.id,
      kind: this.event.kind,
      time: this.event.kind === 'time' ? this.finishTime : this.raceTime,
      distance: this.event.kind === 'distance' ? this.jumpDistance : null,
      reaction: this.reaction,
      foul: this.fouled,
      noMark: this.noMark,
      knocked: this.knocked,
      cleared: this.cleared,
    }
  }

  private capMotion() {
    const limit = mpsToFrame(14)
    for (const body of this.ragdoll.bodies) {
      if (Math.abs(body.angularVelocity) > 0.42) {
        Matter.Body.setAngularVelocity(body, Math.sign(body.angularVelocity) * 0.42)
      }
      const velocity = Matter.Body.getVelocity(body)
      const speed = Math.hypot(velocity.x, velocity.y)
      if (speed > limit) {
        const scale = limit / speed
        Matter.Body.setVelocity(body, { x: velocity.x * scale, y: velocity.y * scale })
      }
    }
  }

  private samplePoints() {
    const ragdoll = this.ragdoll
    const shinH = m(limb.shinH) / 2
    const thighH = m(limb.thighH) / 2
    return [
      localPoint(ragdoll.shinL.position, ragdoll.shinL.angle, 0, shinH),
      localPoint(ragdoll.shinR.position, ragdoll.shinR.angle, 0, shinH),
      localPoint(ragdoll.shinL.position, ragdoll.shinL.angle, 0, 0),
      localPoint(ragdoll.shinR.position, ragdoll.shinR.angle, 0, 0),
      localPoint(ragdoll.thighL.position, ragdoll.thighL.angle, 0, thighH),
      localPoint(ragdoll.thighR.position, ragdoll.thighR.angle, 0, thighH),
      { x: ragdoll.head.position.x, y: ragdoll.head.position.y },
    ]
  }

  private hitsBar(
    prev: { x: number; y: number } | undefined,
    now: { x: number; y: number },
    barX: number,
    barTop: number,
    half: number,
  ) {
    const low = (point: { x: number; y: number }) =>
      Math.abs(point.x - barX) <= half && point.y > barTop + m(0.02)
    if (low(now) || (prev && low(prev))) return true
    if (!prev) return false
    if ((prev.x - barX) * (now.x - barX) > 0) return false
    const t = (barX - prev.x) / (now.x - prev.x || 1)
    const y = prev.y + (now.y - prev.y) * t
    return y > barTop + m(0.02)
  }

  private updateHurdleMotion(dt: number) {
    for (const hurdle of this.hurdles) {
      if (!hurdle.fallen) continue
      hurdle.spin += dt * 2.2
      hurdle.angle = Math.min(1.35, hurdle.angle + hurdle.spin * dt)
    }
  }

  private updatePuffs(dt: number) {
    for (const puff of this.puffs) {
      puff.life -= dt
      puff.x += puff.vx * dt
      puff.y += puff.vy * dt
      puff.vy += 90 * dt
    }
    this.puffs = this.puffs.filter((puff) => puff.life > 0)
  }

  private spawnDust(x: number, y: number) {
    for (let i = 0; i < 3; i++) {
      this.puffs.push({
        x,
        y: y - 2,
        vx: -30 - Math.random() * 90,
        vy: -10 - Math.random() * 50,
        life: 0.32,
        max: 0.32,
        r: 3 + Math.random() * 3.5,
      })
    }
    if (this.puffs.length > 36) this.puffs.splice(0, this.puffs.length - 36)
  }

  private updateCamera() {
    if (this.viewW <= 0) return
    const aspect = this.cssH / Math.max(1, this.cssW)
    const groundFrac = aspect > 1.15 ? 0.46 : 0.62
    const lift = Math.max(0, this.groundY - m(1.75) - this.ragdoll.torso.position.y)
    const targetX = this.ragdoll.torso.position.x - this.viewW * 0.34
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

  private describeProgress() {
    if (this.event.kind === 'distance') {
      if (this.phase === 'flight') return 'In the air'
      if ((this.phase === 'finishing' || this.phase === 'done') && this.message) return this.message
      const gap = this.boardDistance()
      if (gap > 0.05) return `Board in ${gap.toFixed(1)} m`
      return 'Takeoff'
    }
    if (this.event.id === 'hurdles110') {
      const next = this.nextHurdleDistance()
      if (next === null) {
        const left = pxToM(this.finishX - this.ragdoll.torso.position.x)
        return left > 0 ? `${left.toFixed(0)} m to go` : 'Finish'
      }
      if (next > 0) return `Hurdle in ${next.toFixed(1)} m`
    }
    const run = pxToM(this.ragdoll.torso.position.x - this.originX)
    return `${Math.max(0, Math.min(this.event.distance, run)).toFixed(0)} m`
  }

  private frontToe() {
    return Math.max(toePoint(this.ragdoll.shinL).x, toePoint(this.ragdoll.shinR).x)
  }

  private tightness() {
    return clamp01((tune.cadenceSlow - this.groove) / (tune.cadenceSlow - tune.cadenceFast))
  }

  private frozen() {
    return this.phase === 'menu' || this.phase === 'marks' || this.phase === 'set'
  }

  private gaitPose(stance: Side, t: number): Pose {
    const k = t * t * (3 - 2 * t)
    const stanceHip = lerp(0.05, 0.42, k)
    const stanceKnee = lerp(0.26, 0.05, k)
    const swingHip = lerp(-0.08, -0.82, k)
    const swingKnee = lerp(0.18, 0.9, k)
    const armForward = lerp(-0.12, -1.05, k)
    const armBack = lerp(0.08, 0.68, k)
    if (stance === 'left') {
      return {
        lHip: stanceHip,
        lKnee: stanceKnee,
        lArm: armForward,
        rHip: swingHip,
        rKnee: swingKnee,
        rArm: armBack,
      }
    }
    return {
      rHip: stanceHip,
      rKnee: stanceKnee,
      rArm: armForward,
      lHip: swingHip,
      lKnee: swingKnee,
      lArm: armBack,
    }
  }

  private tuckPose(): Pose {
    return { lHip: -0.95, rHip: -0.9, lKnee: 1.5, rKnee: 1.46, lArm: -0.25, rArm: 0.2 }
  }

  private landPose(): Pose {
    return { lHip: 0.12, rHip: 0.18, lKnee: 0.22, rKnee: 0.28, lArm: -0.35, rArm: -0.1 }
  }

  private longPose(): Pose {
    return { lHip: -0.72, rHip: -0.66, lKnee: 0.42, rKnee: 0.48, lArm: -0.55, rArm: -0.35 }
  }
}
