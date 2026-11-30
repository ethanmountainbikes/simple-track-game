import Matter from 'matter-js'
import type { Meet } from './meet.ts'
import type { Runner } from './runner.ts'

/** In-memory race tape. It is wiped when a new race starts and is not saved. */
export class ReplayTape {
  runners: Runner[] = []
  private frames: Float32Array[] = []
  private batons: Uint8Array[] = []
  private times: number[] = []
  private stride = 0
  cursor = 0
  speed = 1
  paused = false
  target = 0

  get length() {
    return this.frames.length
  }

  get time() {
    const frame = this.frameIndex()
    return this.times[frame] ?? 0
  }

  begin(runners: Runner[]) {
    this.runners = runners.slice()
    this.frames = []
    this.batons = []
    this.times = []
    this.cursor = 0
    this.paused = false
    this.speed = 1
    this.target = 0
    this.stride = (runners[0]?.ragdoll.bodies.length ?? 0) * 3
  }

  capture(time: number) {
    if (!this.runners.length || this.stride === 0) return
    const data = new Float32Array(this.runners.length * this.stride)
    const flags = new Uint8Array(this.runners.length)
    this.runners.forEach((runner, index) => {
      runner.ragdoll.bodies.forEach((body, bodyIndex) => {
        const offset = index * this.stride + bodyIndex * 3
        data[offset] = body.position.x
        data[offset + 1] = body.position.y
        data[offset + 2] = body.angle
      })
      flags[index] = runner.hasBaton ? 1 : 0
    })
    this.frames.push(data)
    this.batons.push(flags)
    this.times.push(time)
    this.cursor = this.frames.length - 1
  }

  /** Move the playhead by a number of playback ticks. One tick is one recorded frame at 1x. */
  advance(ticks: number) {
    if (this.paused || this.frames.length === 0) return
    this.cursor = Math.max(0, Math.min(this.frames.length - 1, this.cursor + ticks * this.speed))
  }

  scrub(index: number) {
    this.cursor = Math.max(0, Math.min(this.frames.length - 1, index))
  }

  restart() {
    this.cursor = 0
    this.paused = false
  }

  watch(index: number) {
    const list = this.watchList()
    if (!list.length) return
    this.target = (index + list.length) % list.length
  }

  watchList(): Array<{ lane: number; name: string; runner: Runner }> {
    const seen = new Map<number, Runner>()
    for (const runner of this.runners) {
      if (!seen.has(runner.lane)) seen.set(runner.lane, runner)
    }
    return [...seen.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([lane, runner]) => ({ lane, name: lane === 0 ? 'You' : runner.name, runner }))
  }

  targetName() {
    return this.watchList()[this.target]?.name ?? 'You'
  }

  apply(meet: Meet) {
    const frame = this.frameIndex()
    const data = this.frames[frame]
    const flags = this.batons[frame]
    if (!data || !flags) return
    this.runners.forEach((runner, index) => {
      runner.ragdoll.bodies.forEach((body, bodyIndex) => {
        const offset = index * this.stride + bodyIndex * 3
        Matter.Body.setPosition(body, { x: data[offset] ?? 0, y: data[offset + 1] ?? 0 })
        Matter.Body.setAngle(body, data[offset + 2] ?? 0)
        Matter.Body.setVelocity(body, { x: 0, y: 0 })
        Matter.Body.setAngularVelocity(body, 0)
      })
      runner.hasBaton = flags[index] === 1
    })
    const watch = this.watchList()[this.target]
    meet.cameraFocus = watch?.runner ?? null
  }

  private frameIndex() {
    if (!this.frames.length) return 0
    return Math.max(0, Math.min(this.frames.length - 1, Math.floor(this.cursor)))
  }
}
