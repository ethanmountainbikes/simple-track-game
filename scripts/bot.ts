import { Meet } from '../src/game/meet.ts'
import type { Side } from '../src/game/input.ts'

const STEP = 1 / 60

type Run = {
  name: string
  ok: boolean
  detail: string
}

const runs: Run[] = []

runs.push(await runSprint('steady sprint', true))
runs.push(await runSprint('sloppy sprint', false))
runs.push(await runHurdles())
runs.push(await runJump())
runs.push(await runStand())

let failed = 0
for (const run of runs) {
  const mark = run.ok ? 'ok' : 'FAIL'
  if (!run.ok) failed += 1
  console.log(`${mark}  ${run.name}: ${run.detail}`)
}
if (failed > 0) throw new Error(`${failed} bot run(s) failed`)

async function runStand(): Promise<Run> {
  const meet = new Meet()
  meet.layout(1280, 720)
  meet.start('sprint100', { setDelay: 0.2 })
  let t = 0
  while (t < 3.2) {
    meet.update(STEP, { stride: null, jump: false })
    t += STEP
  }
  const angle = Math.abs(meet.ragdoll.torso.angle)
  const ok = meet.phase === 'race' && !meet.down && angle < 0.55 && meet.balance > 0.8
  return {
    name: 'stands through the gun',
    ok,
    detail: `phase ${meet.phase} angle ${angle.toFixed(2)} balance ${meet.balance.toFixed(2)}`,
  }
}

async function runSprint(name: string, skilled: boolean): Promise<Run> {
  const meet = new Meet()
  meet.layout(1280, 720)
  meet.start('sprint100', { setDelay: 0.15 })
  let side: Side = 'left'
  let nextAt = 0.18
  let t = 0
  let fellAt: number | null = null
  const limit = skilled ? 22 : 4
  while (t < limit && meet.phase !== 'done') {
    let stride: Side | null = null
    if (meet.phase === 'race' && meet.raceTime >= nextAt) {
      stride = side
      side = skilled ? (side === 'left' ? 'right' : 'left') : 'left'
      const push = skilled ? 0.93 : 0.55
      nextAt = meet.raceTime + meet.groove * push
    }
    meet.update(STEP, { stride, jump: false })
    if (!skilled && meet.down && fellAt === null) fellAt = meet.raceTime
    t += STEP
  }
  if (!skilled) {
    const ok = fellAt !== null && fellAt < 2.8
    return {
      name,
      ok,
      detail: `fell ${fellAt?.toFixed(2) ?? 'never'} balance ${meet.balance.toFixed(2)} down ${meet.down}`,
    }
  }
  const time = meet.result?.time ?? null
  const ok = meet.phase === 'done' && time !== null && time > 8 && time < 16 && !meet.down
  return {
    name,
    ok,
    detail: `phase ${meet.phase} time ${time?.toFixed(2) ?? '—'} speed ${meet.speed.toFixed(1)} balance ${meet.balance.toFixed(2)} down ${meet.down} x ${((meet.ragdoll.torso.position.x - meet.originX) / 90).toFixed(1)}`,
  }
}

async function runHurdles(): Promise<Run> {
  const meet = new Meet()
  meet.layout(1280, 720)
  meet.start('hurdles110', { setDelay: 0.15 })
  let side: Side = 'left'
  let nextAt = 0.18
  let t = 0
  while (t < 28 && meet.phase !== 'done') {
    let stride: Side | null = null
    let jump = false
    if (meet.phase === 'race' && meet.footDown && meet.raceTime >= nextAt) {
      stride = side
      side = side === 'left' ? 'right' : 'left'
      nextAt = meet.raceTime + meet.groove * 0.94
    }
    const next = meet.nextHurdleDistance()
    if (meet.phase === 'race' && meet.canJump && next !== null && meet.speed > 2.5) {
      const timeToBar = next / meet.speed
      if (timeToBar < 0.5 && timeToBar > 0.26) jump = true
    }
    if (!meet.footDown) nextAt = Math.max(nextAt, meet.raceTime + 0.12)
    meet.update(STEP, { stride, jump })
    if (jump) nextAt = meet.raceTime + meet.groove
    t += STEP
  }
  const time = meet.result?.time ?? null
  const ok =
    meet.phase === 'done' &&
    time !== null &&
    time < 22 &&
    meet.cleared >= 8 &&
    meet.knocked <= 2
  return {
    name: 'hurdles',
    ok,
    detail: `phase ${meet.phase} time ${time?.toFixed(2) ?? '—'} cleared ${meet.cleared} knocked ${meet.knocked} down ${meet.down} x ${((meet.ragdoll.torso.position.x - meet.originX) / 90).toFixed(1)}`,
  }
}

async function runJump(): Promise<Run> {
  const meet = new Meet()
  meet.layout(1280, 720)
  meet.start('longJump')
  let side: Side = 'left'
  let nextAt = 0.16
  let t = 0
  let jumped = false
  while (t < 16 && meet.phase !== 'done') {
    let stride: Side | null = null
    let jump = false
    if ((meet.phase === 'race' || meet.phase === 'flight') && meet.phase === 'race' && meet.raceTime >= nextAt) {
      stride = side
      side = side === 'left' ? 'right' : 'left'
      nextAt = meet.raceTime + Math.max(0.19, meet.groove * 0.93)
    }
    const gap = meet.boardDistance()
    if (!jumped && meet.phase === 'race' && meet.canJump && gap < 0.9 && gap > 0.2 && meet.speed > 6.5) {
      jump = true
      jumped = true
    }
    meet.update(STEP, { stride, jump })
    t += STEP
  }
  const distance = meet.result?.distance ?? null
  const ok = meet.phase === 'done' && meet.result?.foul === false && distance !== null && distance >= 3.8
  return {
    name: 'long jump',
    ok,
    detail: `phase ${meet.phase} dist ${distance?.toFixed(2) ?? '—'} foul ${meet.result?.foul} nomark ${meet.result?.noMark} speed ${meet.speed.toFixed(1)}`,
  }
}
