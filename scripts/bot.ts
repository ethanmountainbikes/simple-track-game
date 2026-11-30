import { actionForKey, actionForPad, cloneBindings } from '../src/game/bindings.ts'
import type { EventId } from '../src/game/events.ts'
import type { Intent, Side } from '../src/game/input.ts'
import { Meet } from '../src/game/meet.ts'
import { normalizeSave, pushBoard } from '../src/game/storage.ts'
import { exitReplay, type ReplayExit } from '../src/game/replay.ts'
import { BEND, STRAIGHT, lapLength, pose, stagger, type TrackShape } from '../src/game/track.ts'
import { tune } from '../src/game/tune.ts'
import { cameraYaw, drawsCrowd, runnerFrame } from '../src/game/view3d.ts'

function intent(partial: Partial<Intent> = {}): Intent {
  return { stride: null, jump: false, lean: false, pass: false, holdLeft: 0, holdRight: 0, ...partial }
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
runs.push(await runPace())
runs.push(await runEnergy())
runs.push(await runOval())
runs.push(await runSettings())
runs.push(await runStill())
runs.push(await runBests())
runs.push(await runBlocks())
runs.push(await runBoard())
runs.push(await runRelay('relay4x100', 80))
runs.push(await runRelay('relay4x400', 220))
runs.push(await runRelayDq())
runs.push(await runReplay())
runs.push(await runReplayExit())
runs.push(await runSplitSave())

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
  let nextAt = skilled ? 0.2 : 0.2
  let t = 0
  const limit = skilled ? (id === 'sprint400' ? 90 : id === 'sprint200' ? 45 : 20) : 6
  while (t < limit && meet.phase !== 'done') {
    let stride: Side | null = null
    if (meet.phase === 'race' && meet.raceTime >= nextAt) {
      stride = skilled ? side : 'left'
      if (skilled) side = side === 'left' ? 'right' : 'left'
      nextAt = meet.raceTime + 0.2
    }
    meet.update(STEP, intent({ stride }))
    t += STEP
  }
  if (!skilled) {
    const ok = meet.traveled < 40 && meet.speed < 8
    return {
      name,
      ok,
      detail: `traveled ${meet.traveled.toFixed(1)} speed ${meet.speed.toFixed(1)} balance ${meet.balance.toFixed(2)}`,
    }
  }
  const time = meet.result?.time ?? null
  const window =
    id === 'sprint60' ? time !== null && time > 4.5 && time < 9.5
    : id === 'sprint200' ? time !== null && time > 12 && time < 32
    : id === 'sprint400' ? time !== null && time > 28 && time < 75
    : time !== null && time > 7.5 && time < 13.2
  const placeOk = /^(1st|2nd|3rd|4th)$/.test(meet.placeLabel)
  const rivalsOk = meet.rivals.length === 3
  const splitOk = distanceSplits(id, meet)
  const ok = meet.phase === 'done' && window && !meet.down && placeOk && rivalsOk && splitOk
  const rivals = meet.rivals.map((rival) => `${rival.name} ${rival.down ? 'down' : rival.balance.toFixed(2)}`).join(', ')
  const splits = meet.splits.map((split) => `${split.label} ${split.value.toFixed(2)}`).join(', ')
  return {
    name,
    ok,
    detail: `phase ${meet.phase} time ${time?.toFixed(2) ?? '—'} place ${meet.placeLabel || '—'} splits ${splits || 'none'} rivals ${rivals}`,
  }
}

function distanceSplits(id: EventId, meet: Meet) {
  const labels = id === 'sprint60' || id === 'sprint100' ? ['50 m'] : id === 'sprint200' ? ['100 m'] : ['100 m', '200 m', '300 m']
  const time = meet.result?.time ?? null
  return labels.every((label, index) => {
    const split = meet.splits.find((item) => item.label === label)
    const previous = index === 0 ? 0 : (meet.splits.find((item) => item.label === labels[index - 1])?.value ?? 0)
    return !!split && split.unit === 's' && split.value > previous + 1 && (time == null || split.value < time)
  })
}

async function runHurdles(id: 'hurdles110' | 'hurdles400'): Promise<Run> {
  const meet = new Meet()
  meet.layout(1280, 720)
  meet.start(id, { setDelay: 0.15 })
  let side: Side = 'left'
  let nextAt = 0.2
  let t = 0
  const limit = id === 'hurdles400' ? 80 : 22
  while (t < limit && meet.phase !== 'done') {
    let stride: Side | null = null
    let jump = false
    if (meet.phase === 'race' && meet.footDown && meet.raceTime >= nextAt) {
      stride = side
      side = side === 'left' ? 'right' : 'left'
      nextAt = meet.raceTime + 0.2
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
  const timeCap = id === 'hurdles400' ? 70 : 16
  const clearedNeed = id === 'hurdles110' ? 6 : 8
  const hurdleSplits = meet.splits.filter((split) => split.label.startsWith('Hurdle')).length
  const splitOk = id === 'hurdles110' ? hurdleSplits >= 6 : distanceSplits(id, meet)
  const ok =
    meet.phase === 'done' &&
    time !== null &&
    time < timeCap &&
    meet.cleared >= clearedNeed &&
    meet.knocked <= 2 &&
    !meet.down &&
    splitOk
  return {
    name: id,
    ok,
    detail: `phase ${meet.phase} time ${time?.toFixed(2) ?? '—'} cleared ${meet.cleared} knocked ${meet.knocked} splits ${meet.splits.map((split) => split.label).join(',') || 'none'}`,
  }
}

async function runJump(): Promise<Run> {
  const meet = new Meet()
  meet.layout(1280, 720)
  meet.start('longJump')
  let side: Side = 'left'
  let nextAt = 0.2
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
  const board = meet.splits.find((split) => split.label === 'Board')
  const ok =
    meet.phase === 'done' &&
    meet.result?.foul === false &&
    distance !== null &&
    distance >= 3.8 &&
    !!board &&
    board.unit === 'mps' &&
    board.value > 4
  return {
    name: 'long jump',
    ok,
    detail: `phase ${meet.phase} dist ${distance?.toFixed(2) ?? '—'} foul ${meet.result?.foul} board ${board?.value.toFixed(2) ?? '—'} m/s`,
  }
}

async function runRhythm(): Promise<Run> {
  const fast = await sample('sprint100', 0.2, 6)
  const slow = await sample('sprint100', 0.5, 6)
  const ok = fast.traveled > slow.traveled + 12 && fast.speed > 9 && fast.speed > slow.speed + 3 && !fast.down
  return {
    name: 'five per second beats two',
    ok,
    detail: `5/s ${fast.traveled.toFixed(1)}m ${fast.speed.toFixed(1)} 2/s ${slow.traveled.toFixed(1)}m ${slow.speed.toFixed(1)}`,
  }
}

async function runPace(): Promise<Run> {
  const sweet = await sample('sprint100', 0.2, 5)
  const slow = await sample('sprint100', 0.5, 5)
  const hot = await sample('sprint100', 0.12, 2.4)
  const inZone = sweet.cadence >= tune.paceLow && sweet.cadence <= tune.paceHigh
  const sweetOk = inZone && sweet.speed > 10 && sweet.balance > 0.7 && !sweet.down
  const slowOk = slow.cadence < tune.paceLow && slow.speed < sweet.speed - 3 && slow.traveled + 8 < sweet.traveled
  const hotOk = hot.cadence > tune.paceHigh && (hot.balance < 0.45 || hot.down)
  return {
    name: 'pace zone',
    ok: sweetOk && slowOk && hotOk,
    detail: `sweet ${sweet.cadence.toFixed(2)}/s ${sweet.speed.toFixed(1)} bal ${sweet.balance.toFixed(2)} slow ${slow.cadence.toFixed(2)}/s ${slow.speed.toFixed(1)} hot ${hot.cadence.toFixed(2)}/s bal ${hot.balance.toFixed(2)} down ${hot.down}`,
  }
}

async function runEnergy(): Promise<Run> {
  const fast = await sample('sprint400', 0.2, 12)
  const slow = await sample('sprint400', 0.5, 12)
  const ok = fast.traveled > slow.traveled + 20 && fast.energy < 0.85 && fast.energy > 0.15 && fast.speed > 8
  return {
    name: '400m energy',
    ok,
    detail: `fast ${fast.traveled.toFixed(0)}m e ${fast.energy.toFixed(2)} v ${fast.speed.toFixed(1)} slow ${slow.traveled.toFixed(0)}m e ${slow.energy.toFixed(2)}`,
  }
}

async function sample(id: EventId, interval: number, seconds: number) {
  const meet = new Meet()
  meet.layout(1280, 720)
  meet.start(id, { setDelay: 0.1 })
  let side: Side = 'left'
  let nextAt = interval
  let t = 0
  while (t < seconds + 2 && meet.phase !== 'done' && (meet.phase !== 'race' || meet.raceTime < seconds)) {
    let stride: Side | null = null
    if (meet.phase === 'race' && meet.raceTime >= nextAt) {
      stride = side
      side = side === 'left' ? 'right' : 'left'
      nextAt = meet.raceTime + interval
    }
    meet.update(STEP, intent({ stride }))
    t += STEP
  }
  return {
    traveled: meet.traveled,
    speed: meet.speed,
    energy: meet.energy,
    down: meet.down,
    cadence: meet.cadence,
    balance: meet.balance,
  }
}

async function runOval(): Promise<Run> {
  const home = pose('straight', 0, 40)
  const bend = pose('half', 0, 40)
  const lap = pose('lap', 0, 100)
  const gap = stagger('lap', 3)
  const later = pose('lap', 0, 250)
  const segments = laneSegments()
  const pieces =
    segments.length === 4 && segments.every((length) => length > 90 && length < 110) && Math.abs(STRAIGHT - 100) < 0.01 && Math.abs(BEND - 100) < 0.01
  const lane1 = Math.abs(lapLength(0) - 400) < 0.05
  const hurdlesOnStraight = Math.abs(pose('straight', 0, 15).heading) < 0.02 && Math.abs(pose('straight', 0, 95).heading) < 0.02 && pose('straight', 0, 110).x > STRAIGHT
  const yawOk =
    sameAngle(cameraYaw('straight', 20), pose('straight', 0, 20).heading) &&
    yawDelta('half', 8, 55) > 0.7 &&
    yawDelta('lap', 0, 40) > 0.7 &&
    yawDelta('lap', 40, 160) > 0.7 &&
    yawDelta('lap', 160, 250) > 0.7 &&
    yawDelta('straight', 10, 70) < 0.08 &&
    headingFollowsTravel('half') &&
    headingFollowsTravel('lap') &&
    lapCloses()
  const ok =
    !drawsCrowd &&
    yawOk &&
    pieces &&
    lane1 &&
    hurdlesOnStraight &&
    Math.abs(home.heading) < 0.2 &&
    Math.abs(bend.heading) > 0.45 &&
    Math.abs(lap.heading - later.heading) > 0.8 &&
    gap > 8
  return {
    name: 'oval path',
    ok,
    detail: `crowd ${drawsCrowd} yaw ${yawOk} pieces ${segments.map((length) => length.toFixed(0)).join('/')} lane1 ${lapLength(0).toFixed(1)} straight ${home.heading.toFixed(2)} bend ${bend.heading.toFixed(2)}`,
  }
}

function laneSegments() {
  const lengths: number[] = []
  let current = 0
  let bending: boolean | null = null
  for (let traveled = 0; traveled < 400; traveled += 1) {
    const turn = angleGap(pose('lap', 0, traveled).heading, pose('lap', 0, traveled + 1).heading)
    const isBend = turn > 0.015
    if (bending === null) bending = isBend
    if (isBend !== bending) {
      lengths.push(current)
      current = 0
      bending = isBend
    }
    current += 1
  }
  if (current > 0) lengths.push(current)
  return lengths
}

function lapCloses() {
  const start = pose('lap', 0, 0)
  const finish = pose('lap', 0, 400)
  const same = Math.hypot(start.x - finish.x, start.y - finish.y) < 0.2
  let straight = false
  let back = false
  let bendA = false
  let bendB = false
  for (let traveled = 0; traveled <= 400; traveled += 10) {
    const heading = pose('lap', 0, traveled).heading
    const wrapped = Math.atan2(Math.sin(heading), Math.cos(heading))
    if (Math.abs(wrapped) < 0.25) straight = true
    if (Math.abs(Math.abs(wrapped) - Math.PI) < 0.25) back = true
    if (wrapped > 0.7 && wrapped < 2.2) bendA = true
    if (wrapped < -0.7 && wrapped > -2.2) bendB = true
  }
  return same && straight && back && bendA && bendB
}

function headingFollowsTravel(shape: TrackShape) {
  const end = shape === 'half' ? 200 : 400
  let prev = pose(shape, 0, 0)
  for (let traveled = 4; traveled <= end; traveled += 4) {
    const next = pose(shape, 0, traveled)
    const dx = next.x - prev.x
    const dy = next.y - prev.y
    const step = Math.hypot(dx, dy)
    const forward = dx * Math.cos(prev.heading) + dy * Math.sin(prev.heading)
    if (step > 6 || forward < step * 0.8) return false
    if (angleGap(cameraYaw(shape, traveled), next.heading) > 0.02) return false
    prev = next
  }
  return true
}

function yawDelta(shape: TrackShape, a: number, b: number) {
  return angleGap(cameraYaw(shape, a), cameraYaw(shape, b))
}

function sameAngle(a: number, b: number) {
  return angleGap(a, b) < 0.02
}

function angleGap(a: number, b: number) {
  let d = a - b
  while (d > Math.PI) d -= Math.PI * 2
  while (d < -Math.PI) d += Math.PI * 2
  return Math.abs(d)
}

async function runStill(): Promise<Run> {
  const meet = new Meet()
  meet.layout(1280, 720)
  meet.start('sprint100', { setDelay: 0.05 })
  let t = 0
  while (meet.phase !== 'race' && t < 4) {
    meet.update(STEP, intent())
    t += STEP
  }
  const beforeGun = meet.energy
  for (let i = 0; i < 120; i++) meet.update(STEP, intent())
  const stood = meet.energy
  let side: Side = 'left'
  let nextAt = meet.raceTime
  for (let i = 0; i < 180; i++) {
    let stride: Side | null = null
    if (meet.raceTime >= nextAt) {
      stride = side
      side = side === 'left' ? 'right' : 'left'
      nextAt = meet.raceTime + 0.2
    }
    meet.update(STEP, intent({ stride }))
  }
  const ran = meet.energy
  let guard = 0
  while (meet.speed > 0.7 && guard < 400) {
    meet.update(STEP, intent())
    guard += 1
  }
  const atRest = meet.energy
  for (let i = 0; i < 150; i++) meet.update(STEP, intent())
  const later = meet.energy
  const ok =
    beforeGun > 0.995 &&
    stood > 0.995 &&
    ran < stood - 0.02 &&
    meet.speed < 0.7 &&
    later > atRest - 0.004
  return {
    name: 'energy only while moving',
    ok,
    detail: `gun ${beforeGun.toFixed(3)} stood ${stood.toFixed(3)} ran ${ran.toFixed(3)} rest ${atRest.toFixed(3)} later ${later.toFixed(3)} v ${meet.speed.toFixed(2)}`,
  }
}

async function runBests(): Promise<Run> {
  const bindings = cloneBindings()
  bindings.keys.left = 'KeyF'
  const wiped = normalizeSave({
    version: 1,
    marks: { sprint100: 9.4, sprint400: 48, longJump: 7.1 },
    sprint100: 11,
    cameraScale: 1.33,
    look: 3,
    hair: 'braids',
    muted: true,
    seenCoach: true,
    bindings,
  } as Partial<ReturnType<typeof normalizeSave>>)
  const kept = normalizeSave({
    version: 2,
    marks: { sprint60: 7.2 },
    cameraScale: 1.1,
    bindings,
  })
  const ok =
    Object.keys(wiped.marks).length === 0 &&
    wiped.version === 2 &&
    Math.abs(wiped.cameraScale - 1.33) < 0.001 &&
    wiped.look === 3 &&
    wiped.hair === 'braids' &&
    wiped.muted &&
    actionForKey('KeyF', wiped.bindings) === 'left' &&
    kept.marks.sprint60 === 7.2 &&
    kept.version === 2
  return {
    name: 'personal bests reset',
    ok,
    detail: `wiped ${Object.keys(wiped.marks).length} camera ${wiped.cameraScale.toFixed(2)} hair ${wiped.hair} kept ${kept.marks.sprint60 ?? 'none'}`,
  }
}

async function runBlocks(): Promise<Run> {
  const meet = new Meet()
  meet.layout(1280, 720)
  meet.start('sprint100', { setDelay: 0.35 })
  let t = 0
  let setAngle = 0
  while (t < 2.4) {
    meet.update(STEP, intent())
    if (meet.phase === 'set') setAngle = Math.abs(meet.ragdoll.torso.angle)
    t += STEP
  }
  const ok = setAngle > 0.55 && (meet.phase === 'race' || meet.phase === 'set')
  return {
    name: 'set in the blocks',
    ok,
    detail: `phase ${meet.phase} set lean ${setAngle.toFixed(2)}`,
  }
}

async function runBoard(): Promise<Run> {
  const save = normalizeSave({ version: 2, marks: { sprint100: 11.2 }, cameraScale: 1.25, playerName: 'Ada' })
  const marksKept = save.marks.sprint100 === 11.2 && save.playerName === 'Ada' && Object.keys(save.board).length === 0
  const times = [8.4, 7.1, 9.6, 7.8, 8.9, 6.9, 10.2, 7.5, 8.1, 9.2, 7.3, 11.4]
  let highlight = 0
  for (const time of times) {
    const placed = pushBoard(save, 'sprint60', 'time', time, time === 6.9 ? 'Ada' : 'Lane')
    if (time === 6.9 && placed) highlight = placed.rank
  }
  const jumps = [5.2, 6.4, 4.8, 5.9]
  let jumpRank = 0
  for (const distance of jumps) {
    const placed = pushBoard(save, 'longJump', 'distance', distance, 'Ada')
    if (distance === 6.4 && placed) jumpRank = placed.rank
  }
  const sixty = save.board.sprint60 ?? []
  const pit = save.board.longJump ?? []
  const ordered = sixty.every((row, index) => index === 0 || row.mark >= sixty[index - 1]!.mark)
  const longestFirst = pit[0]?.mark === 6.4
  const again = normalizeSave(JSON.parse(JSON.stringify(save)))
  const ok =
    marksKept &&
    sixty.length === times.length &&
    ordered &&
    highlight === 1 &&
    sixty[0]?.name === 'Ada' &&
    longestFirst &&
    jumpRank === 1 &&
    again.board.sprint60?.length === times.length &&
    again.marks.sprint100 === 11.2 &&
    again.playerName === 'Ada' &&
    Math.abs(again.cameraScale - 1.25) < 0.001
  return {
    name: 'leaderboard',
    ok,
    detail: `kept pb ${marksKept} sixty ${sixty.length} best ${sixty[0]?.mark.toFixed(1)} rank ${highlight} jump ${pit[0]?.mark.toFixed(1)}`,
  }
}

async function runRelay(id: 'relay4x100' | 'relay4x400', limit: number): Promise<Run> {
  const plan = id === 'relay4x100' ? { leg: 100, zone: 30 } : { leg: 400, zone: 20 }
  const meet = new Meet()
  meet.layout(1280, 720)
  meet.start(id, { setDelay: 0.1 })
  let side: Side = 'left'
  let nextAt = 0.2
  let handed = 0
  let t = 0
  while (t < limit && meet.phase !== 'done') {
    let stride: Side | null = null
    let pass = false
    if (meet.phase === 'race' && meet.raceTime >= nextAt) {
      stride = side
      side = side === 'left' ? 'right' : 'left'
      nextAt = meet.raceTime + 0.2
    }
    const end = (handed + 1) * plan.leg
    const into = (meet.traveled - (end - plan.zone)) / plan.zone
    if (meet.phase === 'race' && handed < 3 && into > 0.4 && into < 0.6) {
      pass = true
      handed += 1
    }
    meet.update(STEP, intent({ stride, pass }))
    t += STEP
  }
  const time = meet.result?.time ?? null
  const legs = meet.splits.length === 4 && meet.splits.every((split, index) => index === 0 || split.value > meet.splits[index - 1]!.value)
  const ok = meet.phase === 'done' && time !== null && time > 0 && !meet.result?.dq && handed === 3 && legs
  return {
    name: id,
    ok,
    detail: `phase ${meet.phase} time ${time?.toFixed(2) ?? '—'} dq ${meet.result?.dq} hands ${handed} legs ${meet.splits.map((split) => split.value.toFixed(1)).join('/')}`,
  }
}

async function runRelayDq(): Promise<Run> {
  const meet = new Meet()
  meet.layout(1280, 720)
  meet.start('relay4x100', { setDelay: 0.1 })
  let t = 0
  let passed = false
  while (t < 8 && meet.phase !== 'done') {
    const pass = meet.phase === 'race' && !passed
    if (pass) passed = true
    meet.update(STEP, intent({ stride: null, pass }))
    t += STEP
  }
  const ok = passed && meet.result?.dq === true && (meet.phase === 'done' || meet.phase === 'finishing')
  return {
    name: 'relay dq',
    ok,
    detail: `phase ${meet.phase} dq ${meet.result?.dq} passed ${passed}`,
  }
}

async function runReplay(): Promise<Run> {
  const meet = new Meet()
  meet.layout(1280, 720)
  meet.start('sprint60', { setDelay: 0.05 })
  let side: Side = 'left'
  let nextAt = 0.15
  let t = 0
  while (t < 12 && meet.phase !== 'done') {
    let stride: Side | null = null
    if (meet.phase === 'race' && meet.raceTime >= nextAt) {
      stride = side
      side = side === 'left' ? 'right' : 'left'
      nextAt = meet.raceTime + 0.2
    }
    meet.update(STEP, intent({ stride }))
    t += STEP
  }
  const frames = meet.tape.length
  meet.tape.speed = 0.25
  meet.tape.scrub(0)
  meet.tape.advance(60)
  const slow = meet.tape.cursor
  meet.tape.speed = 2
  const mid = meet.tape.cursor
  meet.tape.advance(30)
  const fast = meet.tape.cursor - mid
  const posed = limbSwing(meet)
  meet.tape.scrub(Math.floor(frames * 0.55))
  meet.tape.watch(1)
  meet.tape.apply(meet)
  const focus = meet.focusRunner
  const self = runnerFrame(meet, focus)
  const you = runnerFrame(meet, meet.player)
  const aimed =
    focus.name === 'Nia Cole' &&
    focus.lane === 1 &&
    focus.lane + 1 === 2 &&
    meet.tape.targetName() === 'Nia Cole' &&
    Math.abs(self.along) < 0.001 &&
    Math.abs(self.lateral) < 0.001 &&
    Math.abs(you.lateral) > 0.5
  const ok = frames > 40 && slow > 10 && slow < 20 && fast > 50 && fast < 70 && aimed && posed.span > 0.7 && posed.blended
  return {
    name: 'replay',
    ok,
    detail: `frames ${frames} slow ${slow.toFixed(1)} fast ${fast.toFixed(1)} swing ${posed.span.toFixed(2)} blend ${posed.blended} watching ${meet.tape.targetName()} bib ${focus.lane + 1}`,
  }
}

function limbSwing(meet: Meet) {
  const thigh = () => meet.player.ragdoll.thighL.angle - meet.player.ragdoll.torso.angle
  let min = 99
  let max = -99
  const from = Math.floor(meet.tape.length * 0.3)
  const to = Math.floor(meet.tape.length * 0.85)
  for (let frame = from; frame < to; frame += 2) {
    meet.tape.scrub(frame)
    meet.tape.apply(meet)
    const rel = thigh()
    if (rel < min) min = rel
    if (rel > max) max = rel
  }
  let blended = false
  for (let frame = from; frame < to - 1; frame++) {
    meet.tape.scrub(frame)
    meet.tape.apply(meet)
    const a = thigh()
    meet.tape.scrub(frame + 1)
    meet.tape.apply(meet)
    const b = thigh()
    const gap = b - a
    if (Math.abs(gap) < 0.08) continue
    meet.tape.cursor = frame + 0.5
    meet.tape.apply(meet)
    blended = Math.abs(thigh() - (a + gap * 0.5)) < 0.05
    break
  }
  return { span: max - min, blended }
}

async function runReplayExit(): Promise<Run> {
  const routes: ReplayExit[] = ['back', 'close', 'restart', 'escape', 'menu', 'newRace']
  const hidden = routes.every((route) => {
    const chrome = exitReplay(route)
    return chrome.panel === false && chrome.playing === false
  })
  const back = exitReplay('back')
  const escape = exitReplay('escape')
  const restart = exitReplay('restart')
  const menu = exitReplay('close')
  const fresh = exitReplay('newRace')
  const ok =
    hidden &&
    back.results &&
    !back.raceHud &&
    escape.results &&
    !escape.panel &&
    restart.raceHud &&
    !restart.results &&
    !restart.panel &&
    !menu.panel &&
    !menu.results &&
    !exitReplay('menu').panel &&
    fresh.raceHud &&
    !fresh.panel
  return {
    name: 'replay exits',
    ok,
    detail: `routes ${routes.length} panel hidden ${hidden} back results ${back.results} restart hud ${restart.raceHud}`,
  }
}

async function runSplitSave(): Promise<Run> {
  const kept = normalizeSave({ version: 2, marks: { sprint60: 7.2, sprint100: 11.2 }, cameraScale: 1.1, playerName: 'Ada' })
  const untouched = kept.marks.sprint60 === 7.2 && kept.marks.sprint100 === 11.2 && kept.splits.sprint60 == null && kept.version === 2
  kept.splits.sprint100 = [6.4]
  kept.marks.sprint100 = 11.2
  const again = normalizeSave(JSON.parse(JSON.stringify(kept)))
  const ok =
    untouched &&
    again.version === 2 &&
    again.marks.sprint60 === 7.2 &&
    again.marks.sprint100 === 11.2 &&
    again.splits.sprint100?.[0] === 6.4 &&
    Math.abs(again.cameraScale - 1.1) < 0.001 &&
    again.playerName === 'Ada'
  return {
    name: 'split save',
    ok,
    detail: `kept ${untouched} sixty ${again.marks.sprint60 ?? 'none'} split ${again.splits.sprint100?.[0] ?? 'none'} version ${again.version}`,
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
