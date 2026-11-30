import type { Meet } from './meet.ts'
import { pxToM } from './math.ts'
import type { Runner } from './runner.ts'
import { LANE_WIDTH, LAP, STRAIGHT, pose, toLocal, type TrackPose, type TrackShape } from './track.ts'

/** The stadium is empty. Spectators are not drawn. */
export const drawsCrowd = false

/** Camera yaw is the runner's lane tangent. */
export function cameraYaw(shape: TrackShape, traveled: number) {
  return pose(shape, 0, traveled).heading
}

export type Screen = { x: number; y: number; s: number; depth: number }

export type View = {
  dpr: number
  cssW: number
  cssH: number
  bank: number
  projectLocal(along: number, lateral: number, height: number): Screen | null
  projectWorld(x: number, y: number, height: number): Screen | null
}

const LANES = 8

/** Along-track and lane offset of a runner relative to whoever the camera is following. */
export function runnerFrame(meet: Meet, runner: Runner) {
  const focus = meet.focusRunner
  return {
    along: pxToM(runner.x - focus.x),
    lateral: (runner.lane - focus.lane) * LANE_WIDTH,
  }
}

export function createView(meet: Meet, cssW: number, cssH: number, dpr: number): View {
  const traveled = meet.visualTraveled
  const focusLateral = meet.focusRunner.lane * LANE_WIDTH
  const origin = pose(meet.event.shape, 0, traveled)
  const ahead = pose(meet.event.shape, 0, traveled + 5)
  let turn = ahead.heading - origin.heading
  while (turn > Math.PI) turn -= Math.PI * 2
  while (turn < -Math.PI) turn += Math.PI * 2
  const scale = meet.cameraScale
  const dist = 3.35 * scale
  const eyeH = 0.78 * scale
  const behind = traveled < 12 ? 1.35 * (1 - traveled / 12) : 0
  const bob = Math.sin(Math.min(1, meet.sinceStep / Math.max(0.12, meet.groove)) * Math.PI) * 0.04
  const focal = cssH * 0.9
  const cx = cssW * 0.36
  const cy = cssH * 0.5

  function project(along: number, lateral: number, height: number): Screen | null {
    const depth = dist + lateral - focusLateral
    if (depth < 0.45) return null
    const f = focal / depth
    return {
      x: cx + (along - behind) * f,
      y: cy - (height - eyeH + bob) * f,
      s: f,
      depth,
    }
  }

  return {
    dpr,
    cssW,
    cssH,
    bank: turn * 0.15,
    projectLocal(along, lateral, height) {
      const local = centerLocal(meet.event.shape, origin, traveled, along)
      return project(local.forward, local.lateral + lateral, height)
    },
    projectWorld(x, y, height) {
      const local = toLocal(origin, { x, y, heading: 0 })
      return project(local.forward, local.lateral, height)
    },
  }
}

type Quad = { pts: Screen[]; color: string; depth: number }

export function drawStadium(ctx: CanvasRenderingContext2D, view: View, meet: Meet) {
  const quads: Quad[] = []
  const far = LANES * LANE_WIDTH
  // Outside the outer lane, then stepping further out, so the bowl wraps the oval.
  const stand0 = -LANE_WIDTH * 0.55 - 3.2

  pushStands(quads, view, stand0)
  pushRibbon(quads, view, far + 0.4, far + 18, '#3d6a45', 0.006)
  pushRibbon(quads, view, far, far + 0.85, '#6a2030', 0.012)
  for (let lane = LANES - 1; lane >= 0; lane--) {
    const lat = lane * LANE_WIDTH
    const shade = lane % 2 === 0 ? '#17191e' : '#101216'
    pushRibbon(quads, view, lat - LANE_WIDTH * 0.5, lat + LANE_WIDTH * 0.5, shade, 0.02)
    pushDashes(quads, view, lat - LANE_WIDTH * 0.5, '#f4f1ea', 0.08)
    pushDashes(quads, view, lat + LANE_WIDTH * 0.5, '#f4f1ea', 0.08)
  }
  pushFlow(quads, view, -0.2, far - 0.15)
  if (meet.event.shape === 'straight' && meet.event.distance > STRAIGHT) pushStraightRunout(quads, view)
  quads.sort((a, b) => b.depth - a.depth)
  for (const quad of quads) fillQuad(ctx, quad.pts, quad.color)
  pushFlags(ctx, view, stand0 - 4 * 1.25)
  drawLaneNumbers(ctx, view, meet)
  drawStartFinish(ctx, view, meet)
}

function centerLocal(shape: TrackShape, origin: TrackPose, traveled: number, along: number) {
  return toLocal(origin, pose(shape, 0, traveled + along))
}

/** A point on the full oval. Positive lateral is toward the infield. */
function ovalPoint(distance: number, lateral: number) {
  const here = pose('lap', 0, distance)
  return {
    x: here.x - Math.sin(here.heading) * lateral,
    y: here.y + Math.cos(here.heading) * lateral,
  }
}

function pushRibbon(quads: Quad[], view: View, lat0: number, lat1: number, color: string, lift: number, farOnly = false) {
  const step = 2
  let prev0: Screen | null = null
  let prev1: Screen | null = null
  for (let d = 0; d <= LAP; d += step) {
    const p0 = ovalPoint(d, lat0)
    const p1 = ovalPoint(d, lat1)
    const a = view.projectWorld(p0.x, p0.y, lift)
    const b = view.projectWorld(p1.x, p1.y, lift)
    const pts = prev0 && prev1 && a && b ? [prev0, a, b, prev1] : null
    if (pts && (farOnly ? standOk(pts) : quadOk(pts))) {
      quads.push({ pts, color, depth: avgDepth(pts) })
    }
    prev0 = a
    prev1 = b
  }
}

function pushDashes(quads: Quad[], view: View, lat: number, color: string, width: number) {
  const period = 2.6
  const dash = 1.45
  for (let d = 0; d < LAP; d += period) {
    const a = ovalPoint(d, lat - width)
    const b = ovalPoint(d + dash, lat - width)
    const c = ovalPoint(d + dash, lat + width)
    const e = ovalPoint(d, lat + width)
    const pts = [a, b, c, e].map((p) => view.projectWorld(p.x, p.y, 0.04))
    if (pts.some((p) => !p)) continue
    const solid = pts as Screen[]
    if (!quadOk(solid)) continue
    quads.push({ pts: solid, color, depth: avgDepth(solid) })
  }
}

function pushFlow(quads: Quad[], view: View, lat0: number, lat1: number) {
  for (let d = 0; d < LAP; d += 5) {
    const pts = [ovalPoint(d, lat0), ovalPoint(d + 0.7, lat0), ovalPoint(d + 0.7, lat1), ovalPoint(d, lat1)].map((p) =>
      view.projectWorld(p.x, p.y, 0.03),
    )
    if (pts.some((p) => !p)) continue
    const solid = pts as Screen[]
    if (!quadOk(solid)) continue
    quads.push({ pts: solid, color: 'rgba(255,255,255,0.05)', depth: avgDepth(solid) })
  }
}

/** Lane paint past the home straight, so the 110m finish stays on a straight. */
function pushStraightRunout(quads: Quad[], view: View) {
  const from = STRAIGHT
  const to = STRAIGHT + 16
  for (let lane = LANES - 1; lane >= 0; lane--) {
    const lat = lane * LANE_WIDTH
    const shade = lane % 2 === 0 ? '#17191e' : '#101216'
    pushStraightRibbon(quads, view, from, to, lat - LANE_WIDTH * 0.5, lat + LANE_WIDTH * 0.5, shade, 0.02)
    pushStraightRibbon(quads, view, from, to, lat - LANE_WIDTH * 0.5 - 0.04, lat - LANE_WIDTH * 0.5 + 0.04, '#f4f1ea', 0.05)
  }
}

function pushStraightRibbon(
  quads: Quad[],
  view: View,
  from: number,
  to: number,
  lat0: number,
  lat1: number,
  color: string,
  lift: number,
) {
  const step = 2
  let prev0: Screen | null = null
  let prev1: Screen | null = null
  for (let x = from; x <= to; x += step) {
    const a = view.projectWorld(x, lat0, lift)
    const b = view.projectWorld(x, lat1, lift)
    const pts = prev0 && prev1 && a && b ? [prev0, a, b, prev1] : null
    if (pts && quadOk(pts)) quads.push({ pts, color, depth: avgDepth(pts) })
    prev0 = a
    prev1 = b
  }
}

function pushStands(quads: Quad[], view: View, lat: number) {
  const colors = ['#d9dde3', '#f3f5f7', '#e6eaee', '#f7f8fa', '#cfd4db']
  for (let tier = 0; tier < 5; tier++) {
    const rise = 0.95
    const low = 0.2 + tier * rise
    const high = low + rise
    const face = lat - tier * 1.25
    pushWall(quads, view, face, low, high, colors[tier] ?? '#e8ebf0')
    pushRibbon(quads, view, face - 1.45, face, tier % 2 === 0 ? '#fbfcfd' : '#d5dae1', high, true)
  }
}

function pushWall(quads: Quad[], view: View, lat: number, low: number, high: number, color: string) {
  const step = 3
  let prevLow: Screen | null = null
  let prevHigh: Screen | null = null
  for (let d = 0; d <= LAP; d += step) {
    const here = ovalPoint(d, lat)
    const a = view.projectWorld(here.x, here.y, low)
    const b = view.projectWorld(here.x, here.y, high)
    if (prevLow && prevHigh && a && b && standOk([prevLow, a, b, prevHigh])) {
      quads.push({ pts: [prevLow, a, b, prevHigh], color, depth: avgDepth([prevLow, a, b, prevHigh]) })
    }
    prevLow = a
    prevHigh = b
  }
}

function pushFlags(ctx: CanvasRenderingContext2D, view: View, lat: number) {
  const colors: Array<[string, string]> = [
    ['#c3453a', '#f4f1ea'],
    ['#2a649e', '#f7f4ef'],
    ['#2f7a46', '#f2c14e'],
    ['#e0b33a', '#1c2430'],
    ['#5c46b0', '#f7f4ef'],
    ['#d6d3cc', '#2a3340'],
  ]
  for (let d = 0; d < LAP; d += 14) {
    const here = ovalPoint(d, lat)
    const foot = view.projectWorld(here.x, here.y, 4.6)
    const tip = view.projectWorld(here.x, here.y, 5.8)
    if (!foot || !tip || foot.depth < 16 || tip.s < 3.5) continue
    ctx.strokeStyle = '#b7bec6'
    ctx.lineWidth = Math.max(1.25, foot.s * 0.035)
    ctx.beginPath()
    ctx.moveTo(foot.x, foot.y)
    ctx.lineTo(tip.x, tip.y)
    ctx.stroke()
    const pair = colors[Math.round(d / 14) % colors.length] ?? colors[0]
    const w = Math.max(7, tip.s * 0.42)
    const h = Math.max(4, tip.s * 0.26)
    ctx.fillStyle = pair[0]
    ctx.fillRect(tip.x, tip.y - h, w, h)
    ctx.fillStyle = pair[1]
    ctx.fillRect(tip.x, tip.y - h * 0.42, w, h * 0.16)
  }
}

function quadOk(pts: Screen[]) {
  if (pts.some((p) => p.depth < 0.6 || p.depth > 220)) return false
  const depths = pts.map((p) => p.depth)
  return Math.max(...depths) - Math.min(...depths) < 40
}

/** Drop stand pieces that swing around to the camera side of the track. */
function standOk(pts: Screen[]) {
  if (!quadOk(pts)) return false
  return Math.min(...pts.map((p) => p.depth)) > 14
}

function avgDepth(pts: Screen[]) {
  return pts.reduce((sum, p) => sum + p.depth, 0) / pts.length
}

function drawLaneNumbers(ctx: CanvasRenderingContext2D, view: View, meet: Meet) {
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const marks = [8, 50, 100, 150, 200, 250, 300, 350]
  for (const mark of marks) {
    const along = mark - meet.visualTraveled
    for (let lane = 0; lane < 4; lane++) {
      const p = view.projectLocal(along, lane * LANE_WIDTH, 0.04)
      if (!p || p.s < 10 || p.depth > 28 || p.x < -30 || p.x > view.cssW + 30) continue
      ctx.fillStyle = 'rgba(244, 241, 234, 0.9)'
      ctx.font = `800 ${Math.round(Math.min(64, Math.max(16, p.s * 0.9)))}px Trebuchet MS, sans-serif`
      ctx.fillText(String(lane + 1), p.x, p.y)
    }
  }
}

function drawStartFinish(ctx: CanvasRenderingContext2D, view: View, meet: Meet) {
  // Marks are painted in the runner's lane frame, so 0 is the start only when traveled is 0.
  // Use absolute distances by passing along = mark - traveled through projectLocal's centerline.
  paintBar(ctx, view, meet, 0, '#f7f4ef')
  if (meet.event.kind === 'time' && meet.event.distance <= LAP) paintBar(ctx, view, meet, meet.event.distance, '#f2c14e')
}

function paintBar(ctx: CanvasRenderingContext2D, view: View, meet: Meet, traveled: number, color: string) {
  const along = traveled - meet.visualTraveled
  if (along < -30 || along > 80) return
  const a = view.projectLocal(along, -0.2, 0.03)
  const b = view.projectLocal(along, 4 * LANE_WIDTH, 0.03)
  if (!a || !b) return
  ctx.strokeStyle = color
  ctx.lineWidth = Math.max(2, a.s * 0.06)
  ctx.beginPath()
  ctx.moveTo(a.x, a.y)
  ctx.lineTo(b.x, b.y)
  ctx.stroke()
}

function fillQuad(ctx: CanvasRenderingContext2D, pts: Screen[], color: string) {
  ctx.beginPath()
  ctx.moveTo(pts[0]!.x, pts[0]!.y)
  for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y)
  ctx.closePath()
  ctx.fillStyle = color
  ctx.fill()
}
