import type { Meet } from './meet.ts'
import { LANE_WIDTH, pose, toLocal, type TrackPose, type TrackShape } from './track.ts'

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
}

const LANES = 8

export function createView(meet: Meet, cssW: number, cssH: number, dpr: number): View {
  const traveled = meet.traveled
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
    const depth = dist + lateral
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
  }
}

export function drawStadium(ctx: CanvasRenderingContext2D, view: View, meet: Meet) {
  const from = -7
  const to = 18
  const far = LANES * LANE_WIDTH

  drawRibbon(ctx, view, from, to, far + 0.15, far + 1.7, '#6a2030', 0.01)
  drawStands(ctx, view, from, to, far + 1.75)
  drawFlags(ctx, view, meet, from, to, far + 1.75 + 4 * 1.15)
  for (let lane = LANES - 1; lane >= 0; lane--) {
    const lat = lane * LANE_WIDTH
    const shade = lane % 2 === 0 ? '#17191e' : '#101216'
    drawRibbon(ctx, view, from, to, lat - LANE_WIDTH * 0.5, lat + LANE_WIDTH * 0.5, shade, 0.02)
    drawLine(ctx, view, from, to, lat - LANE_WIDTH * 0.5, '#f7f4ef', 0.09)
    drawLine(ctx, view, from, to, lat + LANE_WIDTH * 0.5, '#f7f4ef', 0.09)
  }
  drawLaneNumbers(ctx, view)
  drawStartFinish(ctx, view, meet)
}

function centerLocal(shape: TrackShape, origin: TrackPose, traveled: number, along: number) {
  return toLocal(origin, pose(shape, 0, traveled + along))
}

function drawRibbon(
  ctx: CanvasRenderingContext2D,
  view: View,
  from: number,
  to: number,
  lat0: number,
  lat1: number,
  color: string,
  lift: number,
) {
  const step = 1
  let prev0: Screen | null = null
  let prev1: Screen | null = null
  for (let along = from; along <= to; along += step) {
    const a = view.projectLocal(along, lat0, lift)
    const b = view.projectLocal(along, lat1, lift)
    if (prev0 && prev1 && a && b) fillQuad(ctx, [prev0, a, b, prev1], color)
    prev0 = a
    prev1 = b
  }
}

function drawLine(
  ctx: CanvasRenderingContext2D,
  view: View,
  from: number,
  to: number,
  lat: number,
  color: string,
  width: number,
) {
  drawRibbon(ctx, view, from, to, lat - width, lat + width, color, 0.035)
}

function drawStands(ctx: CanvasRenderingContext2D, view: View, from: number, to: number, lat: number) {
  const colors = ['#d9dde3', '#f3f5f7', '#e6eaee', '#f7f8fa', '#cfd4db']
  for (let tier = 0; tier < 5; tier++) {
    const rise = 0.72
    const low = 0.2 + tier * rise
    const high = low + rise
    const back = lat + tier * 1.15
    wall(ctx, view, from, to, back, low, high, colors[tier] ?? '#e8ebf0')
    drawRibbon(ctx, view, from, to, back, back + 1.2, tier % 2 === 0 ? '#fbfcfd' : '#d5dae1', high)
  }
}

function wall(
  ctx: CanvasRenderingContext2D,
  view: View,
  from: number,
  to: number,
  lat: number,
  low: number,
  high: number,
  color: string,
) {
  let prevLow: Screen | null = null
  let prevHigh: Screen | null = null
  for (let along = from; along <= to; along += 1) {
    const a = view.projectLocal(along, lat, low)
    const b = view.projectLocal(along, lat, high)
    if (prevLow && prevHigh && a && b) fillQuad(ctx, [prevLow, a, b, prevHigh], color)
    prevLow = a
    prevHigh = b
  }
}

function drawFlags(ctx: CanvasRenderingContext2D, view: View, meet: Meet, from: number, to: number, lat: number) {
  const colors: Array<[string, string]> = [
    ['#c3453a', '#f4f1ea'],
    ['#2a649e', '#f7f4ef'],
    ['#2f7a46', '#f2c14e'],
    ['#e0b33a', '#1c2430'],
    ['#5c46b0', '#f7f4ef'],
    ['#d6d3cc', '#2a3340'],
  ]
  const first = Math.ceil((meet.traveled + from) / 7) * 7
  for (let d = first; d < meet.traveled + to; d += 7) {
    const along = d - meet.traveled
    const i = Math.round(d / 7)
    const foot = view.projectLocal(along, lat, 4.35)
    const tip = view.projectLocal(along, lat, 5.55)
    if (!foot || !tip || tip.s < 6) continue
    ctx.strokeStyle = '#b7bec6'
    ctx.lineWidth = Math.max(1.25, foot.s * 0.035)
    ctx.beginPath()
    ctx.moveTo(foot.x, foot.y)
    ctx.lineTo(tip.x, tip.y)
    ctx.stroke()
    const pair = colors[i % colors.length] ?? colors[0]
    const w = Math.max(8, tip.s * 0.42)
    const h = Math.max(5, tip.s * 0.26)
    ctx.fillStyle = pair[0]
    ctx.fillRect(tip.x, tip.y - h, w, h)
    ctx.fillStyle = pair[1]
    ctx.fillRect(tip.x, tip.y - h * 0.42, w, h * 0.16)
  }
}

function drawLaneNumbers(ctx: CanvasRenderingContext2D, view: View) {
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let lane = 0; lane < 4; lane++) {
    const p = view.projectLocal(7, lane * LANE_WIDTH, 0.04)
    if (!p) continue
    ctx.fillStyle = 'rgba(244, 241, 234, 0.9)'
    ctx.font = `800 ${Math.round(Math.min(64, Math.max(18, p.s * 0.95)))}px Trebuchet MS, sans-serif`
    ctx.fillText(String(lane + 1), p.x, p.y)
  }
}

function drawStartFinish(ctx: CanvasRenderingContext2D, view: View, meet: Meet) {
  // Marks are painted in the runner's lane frame, so 0 is the start only when traveled is 0.
  // Use absolute distances by passing along = mark - traveled through projectLocal's centerline.
  paintBar(ctx, view, meet, 0, '#f7f4ef')
  if (meet.event.kind === 'time') paintBar(ctx, view, meet, meet.event.distance, '#f2c14e')
}

function paintBar(ctx: CanvasRenderingContext2D, view: View, meet: Meet, traveled: number, color: string) {
  const along = traveled - meet.traveled
  if (along < -8 || along > 20) return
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
