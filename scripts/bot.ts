import { actionForKey, actionForPad, cloneBindings } from '../src/game/bindings.ts'
import type { EventId } from '../src/game/events.ts'
import type { Intent, Side } from '../src/game/input.ts'
import { Meet } from '../src/game/meet.ts'
import { normalizeSave } from '../src/game/storage.ts'
import { pose, stagger } from '../src/game/track.ts'

function intent(partial: Partial<Intent> = {}): Intent {
  return { stride: null, jump: false, lean: false, holdLeft: 0, holdRight: 0, ...partial }
}

const STEP = 1 / 60

type Run = {
  name: string
  ok: boolean
  detail: string
}

const runs: Run[] = []

runs.push(await runSprint('steady sprint', true, 'sprint100'))
runs.push(await runSprint('sloppy sprint', false, 'sprint100'))
runs.push(await runSprint('steady 60m', true, 'sprint60'))
runs.push(await runSprint('steady 200m', true, 'sprint200'))
runs.push(await runSprint('steady 400m', true, 'sprint400'))
runs.push(await runHurdles('hurdles110'))
runs.push(await runHurdles('hurdles400'))
runs.push(await runJump())
runs.push(await runStand())
runs.push(await runRhythm())
runs.push(await runEnergy())
runs.push(await runOval())
runs.push(await runSettings())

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
    meet.update(STEP, intent())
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

async function runSprint(name: string, skilled: boolean, id: EventId): Promise<Run> {
  const meet = new Meet()
  meet.layout(1280, 720)
  meet.start(id, { setDelay: 0.15 })
  let side: Side = 'left'
  let nextAt = 0.62
  let t = 0
  let fellAt: number | null = null
  let rivalLow = false
  const limit = skilled ? (id === 'sprint400' ? 130 : id === 'sprint200' ? 60 : 30) : 6
  while (t < limit && meet.phase !== 'done') {
    let stride: Side | null = null
    if (meet.phase === 'race' && meet.raceTime >= nextAt) {
      stride = side
      side = skilled ? (side === 'left' ? 'right' : 'left') : 'left'
      const push = skilled ? 1 : 0.55
      nextAt = meet.raceTime + (skilled ? meet.groove * push : 0.16)
    }
    meet.update(STEP, intent({ stride }))
    if (!skilled && meet.down && fellAt === null) fellAt = meet.raceTime
    if (meet.rivals.some((rival) => rival.down || rival.balance < 0.45)) rivalLow = true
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
  const window =
    id === 'sprint60' ? time !== null && time > 6 && time < 18
    : id === 'sprint200' ? time !== null && time > 18 && time < 55
    : id === 'sprint400' ? time !== null && time > 40 && time < 120
    : time !== null && time > 10 && time < 24
  const placeOk = /^(1st|2nd|3rd|4th)$/.test(meet.placeLabel)
  const rivalsOk = meet.rivals.length === 3 && (id === 'sprint100' ? rivalLow : true)
  const ok = meet.phase === 'done' && window && !meet.down && placeOk && rivalsOk
  const rivals = meet.rivals.map((rival) => `${rival.name} ${rival.down ? 'down' : rival.balance.toFixed(2)}`).join(', ')
  return {
    name,
    ok,
    detail: `phase ${meet.phase} time ${time?.toFixed(2) ?? '—'} place ${meet.placeLabel || '—'} balance ${meet.balance.toFixed(2)} down ${meet.down} rivals ${rivals}`,
  }
}

async function runHurdles(id: 'hurdles110' | 'hurdles400'): Promise<Run> {
  const meet = new Meet()
  meet.layout(1280, 720)
  meet.start(id, { setDelay: 0.15 })
  let side: Side = 'left'
  let nextAt = 0.62
  let t = 0
  const limit = id === 'hurdles400' ? 100 : 28
  while (t < limit && meet.phase !== 'done') {
    let stride: Side | null = null
    let jump = false
    if (meet.phase === 'race' && meet.footDown && meet.raceTime >= nextAt) {
      stride = side
      side = side === 'left' ? 'right' : 'left'
      nextAt = meet.raceTime + meet.groove
    }
    const next = meet.nextHurdleDistance()
    if (meet.phase === 'race' && meet.canJump && next !== null && meet.speed > 2.5) {
      const timeToBar = next / meet.speed
      if (timeToBar < 0.5 && timeToBar > 0.26) jump = true
    }
    if (!meet.footDown) nextAt = Math.max(nextAt, meet.raceTime + 0.12)
    meet.update(STEP, intent({ stride, jump }))
    if (jump) nextAt = meet.raceTime + meet.groove
    t += STEP
  }
  const time = meet.result?.time ?? null
  const timeCap = id === 'hurdles400' ? 130 : 32
  const ok =
    meet.phase === 'done' &&
    time !== null &&
    time < timeCap &&
    meet.cleared >= 8 &&
    meet.knocked <= 2 &&
    !meet.down
  return {
    name: id,
    ok,
    detail: `phase ${meet.phase} time ${time?.toFixed(2) ?? '—'} cleared ${meet.cleared} knocked ${meet.knocked} down ${meet.down} place ${meet.placeLabel || '—'}`,
  }
}

async function runJump(): Promise<Run> {
  const meet = new Meet()
  meet.layout(1280, 720)
  meet.start('longJump')
  let side: Side = 'left'
  let nextAt = 0.62
  let t = 0
  let jumped = false
  while (t < 24 && meet.phase !== 'done') {
    let stride: Side | null = null
    let jump = false
    if ((meet.phase === 'race' || meet.phase === 'flight') && meet.phase === 'race' && meet.raceTime >= nextAt) {
      stride = side
      side = side === 'left' ? 'right' : 'left'
      nextAt = meet.raceTime + meet.groove
    }
    const gap = meet.boardDistance()
    if (!jumped && meet.phase === 'race' && meet.canJump && gap < 1.1 && gap > 0.15 && meet.speed > 4.5) {
      jump = true
      jumped = true
    }
    meet.update(STEP, intent({ stride, jump }))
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

async function runRhythm(): Promise<Run> {
  const even = await sample('sprint100', 'even', 10)
  const mash = await sample('sprint100', 'mash', 10)
  const late = await sample('sprint100', 'late', 8)
  const ok = even.traveled > mash.traveled + 8 && (late.down || late.hops > 2 || late.traveled < even.traveled * 0.75)
  return {
    name: 'even rhythm beats mash',
    ok,
    detail: `even ${even.traveled.toFixed(1)}m ${even.speed.toFixed(1)} mash ${mash.traveled.toFixed(1)}m ${mash.speed.toFixed(1)} late hops ${late.hops} down ${late.down} ${late.traveled.toFixed(1)}m`,
  }
}

async function runEnergy(): Promise<Run> {
  const even = await sample('sprint400', 'even', 36)
  const mash = await sample('sprint400', 'mash', 36)
  const ok = even.traveled > mash.traveled + 15 && even.energy > mash.energy + 0.15
  return {
    name: '400m energy',
    ok,
    detail: `even ${even.traveled.toFixed(0)}m energy ${even.energy.toFixed(2)} mash ${mash.traveled.toFixed(0)}m energy ${mash.energy.toFixed(2)}`,
  }
}

async function sample(id: EventId, mode: 'even' | 'mash' | 'late', seconds: number) {
  const meet = new Meet()
  meet.layout(1280, 720)
  meet.start(id, { setDelay: 0.1 })
  let side: Side = 'left'
  let nextAt = mode === 'mash' ? 0.16 : mode === 'late' ? 1.05 : 0.64
  let t = 0
  while (t < seconds + 2 && meet.phase !== 'done' && meet.raceTime < seconds) {
    let stride: Side | null = null
    if (meet.phase === 'race' && meet.raceTime >= nextAt) {
      stride = side
      side = side === 'left' ? 'right' : 'left'
      if (mode === 'even') nextAt = meet.raceTime + meet.groove
      else if (mode === 'mash') nextAt = meet.raceTime + 0.16
      else nextAt = meet.raceTime + meet.groove * 1.75
    }
    meet.update(STEP, intent({ stride }))
    t += STEP
  }
  return { traveled: meet.traveled, speed: meet.speed, energy: meet.energy, hops: meet.player.hops, down: meet.down }
}

async function runOval(): Promise<Run> {
  const home = pose('straight', 0, 40)
  const bend = pose('half', 0, 40)
  const lap = pose('lap', 0, 100)
  const gap = stagger('lap', 3)
  const ok = Math.abs(home.heading) < 0.2 && Math.abs(bend.heading) > 0.45 && Math.abs(lap.heading) > 0.4 && gap > 8
  return {
    name: 'oval path',
    ok,
    detail: `straight ${home.heading.toFixed(2)} bend ${bend.heading.toFixed(2)} lap ${lap.heading.toFixed(2)} stagger ${gap.toFixed(1)}`,
  }
}

async function runSettings(): Promise<Run> {
  const bindings = cloneBindings()
  bindings.keys.left = 'KeyF'
  bindings.pad.jump = { kind: 'button', index: 2 }
  const save = normalizeSave({ cameraScale: 1.42, bindings, seenCoach: true })
  const again = normalizeSave(JSON.parse(JSON.stringify(save)))
  const ok =
    Math.abs(again.cameraScale - 1.42) < 0.001 &&
    actionForKey('KeyF', again.bindings) === 'left' &&
    actionForPad(2, again.bindings) === 'jump' &&
    actionForPad(4, again.bindings) === 'left'
  return {
    name: 'settings persist',
    ok,
    detail: `camera ${again.cameraScale.toFixed(2)} left ${actionForKey('KeyF', again.bindings)} jump ${actionForPad(2, again.bindings)}`,
  }
}
