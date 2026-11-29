import Matter from 'matter-js'
import type { Sfx } from './audio.ts'
import type { EventInfo } from './events.ts'
import type { Intent, Side } from './input.ts'
import type { Look } from './looks.ts'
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
  pxToM,
} from './math.ts'
import { createRagdoll, footPoint, standRagdoll, toePoint, type Ragdoll } from './ragdoll.ts'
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

export type Rating = 'smooth' | 'good' | 'quick' | 'rushed' | 'late' | 'stumble' | 'clip' | 'hop'

export type Hurdle = {
  x: number
  fallen: boolean
  cleared: boolean
  angle: number
  spin: number
  height: number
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

export type AiStyle = 'clean' | 'wild'

export type AiProfile = {
  style: AiStyle
  push: number
  mistakeEvery: number
  nextAt: number
  attempts: number
}

export type StepSignal =
  | { kind: 'none' }
  | { kind: 'takeoff' }
  | { kind: 'finish' }
  | { kind: 'landing'; result: 'foul' | 'nomark' | 'mark' }
  | { kind: 'runthrough' }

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

/**
 * One physics athlete. The player and the lane rivals share this body.
 * Steps kick every part forward, joint servos play a stride, and `balance`
 * is form: low form lets a stumble or a clipped hurdle become a faceplant.
 */
export class Runner {
  readonly name: string
  readonly lane: number
  readonly scale: number
  readonly strength: number
  readonly ai: AiProfile | null
  look: Look
  ragdoll: Ragdoll
  hurdles: Hurdle[] = []
  puffs: Puff[] = []
  groundY = m(8)
  originX = m(6)
  balance = 1
  energy = 1
  leaning = 0
  hops = 0
  /** Speed a clean stride is currently holding. Mashing lowers it. */
  carried = 0
  groove = tune.driveCadence
  sinceStep = 0
  speed = 0
  down = false
  footDown = true
  canJump = false
  rating: Rating | null = null
  ratingUntil = 0
  knocked = 0
  cleared = 0
  fouled = false
  noMark = false
  jumpDistance = 0
  zoneHalf = 0.16
  rank: number | null = null
  finishTime: number | null = null
  finished = false
  reaction: number | null = null

  private engine: Matter.Engine
  private finishX = 0
  private boardX = 0
  private event: EventInfo | null = null
  private phase: Phase = 'menu'
  private raceTime = 0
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
  private prevSamples: Array<{ x: number; y: number }> = []
  private sounds: Sfx[] = []
  private signal: StepSignal = { kind: 'none' }

  constructor(opts: {
    name: string
    lane: number
    scale: number
    strength: number
    look: Look
    ai: AiProfile | null
  }) {
    this.name = opts.name
    this.lane = opts.lane
    this.scale = opts.scale
    this.strength = opts.strength
    this.look = opts.look
    this.ai = opts.ai
    this.engine = Matter.Engine.create()
    this.ragdoll = createRagdoll(this.originX, this.groundY)
  }

  get expectedSide(): Side {
    return this.expected
  }

  get stepCount(): number {
    return this.steps
  }

  get x(): number {
    return this.ragdoll.torso.position.x
  }

  reset(event: EventInfo, originX: number, groundY: number) {
    this.event = event
    this.originX = originX
    this.groundY = groundY
    this.engine = Matter.Engine.create({
      gravity: { x: 0, y: GRAVITY_Y, scale: 0.001 },
      enableSleeping: false,
    })
    this.engine.positionIterations = this.ai ? 8 : 12
    this.engine.velocityIterations = this.ai ? 6 : 8
    this.ragdoll = createRagdoll(originX, groundY)
    const span = Math.max(event.distance, tune.runway + tune.pitLength) + 70
    const width = m(span)
    const ground = Matter.Bodies.rectangle(originX - m(24) + width / 2, groundY + m(2), width, m(4), {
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

    this.finishX = originX + m(event.distance)
    this.boardX = originX + m(tune.runway)
    this.hurdles = []
    if (event.hurdles) {
      for (let i = 0; i < event.hurdles.count; i++) {
        this.hurdles.push({
          x: originX + m(event.hurdles.first + event.hurdles.gap * i),
          fallen: false,
          cleared: false,
          angle: 0,
          spin: 0,
          height: event.hurdles.height,
        })
      }
    }

    this.balance = 1
    this.energy = 1
    this.leaning = 0
    this.hops = 0
    this.carried = 0
    this.groove = tune.driveCadence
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
    this.zoneHalf = 0.16
    this.rank = null
    this.finishTime = null
    this.finished = false
    this.reaction = null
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
    this.prevSamples = []
    this.sounds = []
    this.puffs = []
    this.signal = { kind: 'none' }
    this.phase = 'marks'
    this.raceTime = 0
  }

  beginRace() {
    this.lastStepAt = 0
    this.sinceStep = 0
    this.steps = 0
    this.expected = 'left'
    this.stance = 'right'
    this.finished = false
    this.finishTime = null
    this.rank = null
    if (this.ai) {
      this.ai.nextAt = 0.16 + this.lane * 0.03
      this.ai.attempts = 0
    }
  }

  jolt() {
    this.balance = 0.72
    Matter.Body.setAngularVelocity(this.ragdoll.torso, tune.stumbleSpin)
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

  step(dt: number, intent: Intent, phase: Phase, raceTime: number): StepSignal {
    this.phase = phase
    this.raceTime = raceTime
    this.signal = { kind: 'none' }
    this.sounds = []
    const live = phase === 'race' || phase === 'flight'
    this.sinceStep = this.steps === 0 ? this.raceTime : this.raceTime - this.lastStepAt
    this.jumpLock = Math.max(0, this.jumpLock - dt)
    this.stun = Math.max(0, this.stun - dt)
    if (this.airPose) this.airTime += dt
    if (live && !this.finished) {
      this.updateGroove(dt)
      this.applyHold(intent, dt)
      this.drainEnergy(dt)
      if (intent.lean) this.applyLean(dt)
      if (intent.jump) this.tryJump()
      if (intent.stride) this.onStride(intent.stride)
    }

    this.poseT = Math.min(1, this.poseT + dt / Math.max(0.1, this.groove * 0.8))
    this.applyMuscles()
    Matter.Engine.update(this.engine, dt * 1000)
    this.afterPhysics(dt)
    this.updatePuffs(dt)
    this.updateHurdleMotion(dt)
    this.zoneHalf = 0.16 - this.tightness() * 0.06
    return this.signal
  }

  private onStride(side: Side) {
    if (this.steps > 0 && side !== this.expected) {
      this.stumble(side)
      return
    }

    const dt = this.steps === 0 ? this.raceTime : this.raceTime - this.lastStepAt
    const ratio = dt / Math.max(0.05, this.groove)
    const drive = this.steps < 3
    const perfect = drive ? 0.2 : 0.12
    const rushedCut = drive ? 0.62 : 0.78
    const plant = this.plantKind(side)
    let rating: Rating
    let quality: number

    if (this.landingGrace) {
      this.landingGrace = false
      rating = ratio < 1.4 && ratio > 0.72 ? 'smooth' : ratio <= 0.72 ? 'rushed' : 'late'
      quality = rating === 'smooth' ? 0.9 : 0.12
      if (rating !== 'smooth') this.balance -= tune.balance.late * 0.4
    } else if (ratio < rushedCut) {
      rating = 'rushed'
      quality = 0
      this.balance -= drive ? tune.balance.rushed * 1.15 : tune.balance.rushed
      this.buckle(side, 0.16)
      this.addSpin(tune.stumbleSpin * 0.45)
    } else if (ratio < 1 - perfect) {
      rating = 'quick'
      quality = 0.42
      this.balance -= 0.04
    } else if (ratio <= 1 + perfect) {
      rating = 'smooth'
      quality = 1
      this.balance += tune.balance.smooth
    } else if (ratio <= 1 + perfect + 0.28) {
      rating = 'good'
      quality = 0.62
    } else {
      rating = 'late'
      quality = ratio > 1.8 ? 0.08 : 0.28
      this.balance -= tune.balance.late * (ratio > 1.8 ? 1.4 : 0.8)
    }

    if (plant === 'front' && rating !== 'rushed' && rating !== 'smooth') {
      rating = 'hop'
      quality = Math.min(quality, 0.22)
      this.hops += 1
      this.balance -= 0.05
    } else if (plant === 'under' && rating === 'smooth') {
      quality = 1
    }

    // A fast tap never pulls the groove shorter. A broken step only slows it.
    if (rating === 'rushed' || rating === 'hop' || rating === 'late') {
      this.groove = Math.min(tune.driveCadence, this.groove + 0.025)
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

    const fade = this.fadeFactor()
    const cap = tune.maxSpeed * fade
    let hop = tune.stepHop * (rating === 'smooth' ? 0.55 : 0.3)
    if (rating === 'rushed') {
      this.carried = Math.max(0, this.carried - 1.8)
      hop = tune.hopPop
      this.energy = clamp01(this.energy - tune.energyMash)
    } else if (rating === 'hop') {
      this.carried = Math.max(0, this.carried - 0.7)
      hop = tune.hopPop
      this.energy = clamp01(this.energy - tune.energyMash * 0.35)
    } else {
      const add = (rating === 'smooth' ? 1.45 : rating === 'good' ? 0.85 : 0.35) * this.strength * quality
      this.carried = Math.min(cap, this.carried + add)
      this.energy = clamp01(this.energy - (rating === 'smooth' ? tune.energySmooth : 0.01))
    }
    if (this.down) this.carried *= 0.4
    const gap = this.carried - this.speed
    this.boost(gap > 0 ? gap : gap * 0.65, this.footDown ? hop : 0)

    if (rating === 'smooth') this.sounds.push('smooth')
    else if (rating === 'rushed' || rating === 'hop') this.sounds.push('stumble')
    else this.sounds.push('step')

    if (this.footDown && quality > 0.4) {
      const foot = footPoint(side === 'left' ? this.ragdoll.shinL : this.ragdoll.shinR)
      this.spawnDust(foot.x, this.groundY)
    }
  }

  private updateGroove(dt: number) {
    const target = this.steps < 3
      ? tune.driveCadence
      : tune.cruiseCadence + (tune.driveCadence - tune.cruiseCadence) * (1 - clamp01(this.speed / 6.5))
    const goal = Math.max(tune.minCadence, target)
    this.groove += (goal - this.groove) * Math.min(1, dt * 0.45)
  }

  private plantKind(side: Side): 'under' | 'front' | 'back' {
    const foot = footPoint(side === 'left' ? this.ragdoll.shinL : this.ragdoll.shinR)
    const dx = pxToM(foot.x - this.ragdoll.torso.position.x)
    if (dx > 0.16) return 'front'
    if (dx < -0.32) return 'back'
    return 'under'
  }

  private fadeFactor() {
    if (this.energy > 0.22) return 1
    return 0.42 + 0.58 * (this.energy / 0.22)
  }

  private applyHold(intent: Intent, dt: number) {
    const age = Math.max(intent.holdLeft, intent.holdRight)
    if (age > tune.holdLeanAfter) {
      this.leaning = clamp01((age - tune.holdLeanAfter) / 0.45)
      if (this.speed > 0.4) this.boost(-tune.holdBrake * this.leaning * dt, 0)
      this.energy = clamp01(this.energy - 0.05 * this.leaning * dt)
    } else {
      this.leaning *= 0.9
    }
  }

  private applyLean(dt: number) {
    this.leaning = Math.min(1, this.leaning + dt * 2.2)
    const left = this.event ? pxToM(this.finishX - this.x) : 99
    const useful = this.balance > 0.5 && this.energy > 0.12 && (left < 20 || this.event?.needsJump)
    if (useful) {
      this.boost(2.1 * dt, 0)
      this.energy = clamp01(this.energy - 0.07 * dt)
    } else {
      this.balance = clamp01(this.balance - 0.25 * dt)
    }
  }

  private drainEnergy(dt: number) {
    const id = this.event?.id ?? 'sprint100'
    const base = tune.energyDrain[id] ?? 0.008
    this.energy = clamp01(this.energy - base * dt)
    const pacing = id === 'sprint400' || id === 'hurdles400' || id === 'sprint200'
    const easing = this.sinceStep > this.groove * 1.02 && this.sinceStep < this.groove * 1.4 && this.speed < 7.2
    if (pacing && easing) this.energy = clamp01(this.energy + tune.energyRecover * dt)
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
    if (!this.event || !this.footDown || this.jumpLock > 0 || this.down || this.phase !== 'race') return
    this.jumpLock = 0.24
    this.airTime = 0
    this.leftGround = false
    if (this.event.kind === 'distance') {
      this.fouled = this.frontToe() > this.boardX + m(0.04)
      this.airPose = 'long'
      this.phase = 'flight'
      this.signal = { kind: 'takeoff' }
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

  takeSounds(): Sfx[] {
    const sounds = this.sounds
    this.sounds = []
    return sounds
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
    const lean = (this.down ? 0.2 : 0.05 + clamp(this.speed / 10, 0, 1) * 0.12) + this.leaning * 0.42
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
      if (this.checkFinish()) this.signal = { kind: 'finish' }
      this.checkJumpLanding()
      this.checkRunThrough()
    }

    if (!this.down && (this.rating === 'smooth' || this.rating === 'good') && this.sinceStep < this.groove * 1.3) {
      if (this.speed < this.carried * 0.94) this.boost((this.carried - this.speed) * 0.45, 0)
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
    if (!this.event?.hurdles) return
    if (this.phase !== 'race' && this.phase !== 'flight' && this.phase !== 'finishing') return
    const samples = this.samplePoints()
    const half = m(0.2)
    for (const hurdle of this.hurdles) {
      if (hurdle.fallen || hurdle.cleared) continue
      const barTop = this.groundY - m(hurdle.height)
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
    if (!this.event || this.event.kind !== 'time') return false
    if (this.phase !== 'race' && this.phase !== 'flight') return false
    if (this.finished) return false
    if (this.ragdoll.torso.position.x < this.finishX) return false
    this.finished = true
    this.finishTime = this.raceTime
    this.sounds.push('finish')
    return true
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
    this.airPose = null
    let result: 'foul' | 'nomark' | 'mark' = 'mark'
    if (this.fouled) result = 'foul'
    else if (this.noMark) result = 'nomark'
    this.signal = { kind: 'landing', result }
    this.sounds.push('land')
    this.balance = Math.min(this.balance, 0.4)
    for (const body of this.ragdoll.bodies) {
      const velocity = Matter.Body.getVelocity(body)
      Matter.Body.setVelocity(body, { x: velocity.x * 0.7, y: velocity.y * 0.18 })
    }
    this.addSpin(0.04)
  }

  private checkRunThrough() {
    if (!this.event || this.event.kind !== 'distance' || this.phase !== 'race') return
    if (this.ragdoll.torso.position.x <= this.boardX + m(1.15)) return
    this.noMark = true
    this.signal = { kind: 'runthrough' }
    this.sounds.push('false')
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
    if (this.puffs.length > 24) this.puffs.splice(0, this.puffs.length - 24)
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
