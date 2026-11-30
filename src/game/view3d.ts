import type { Meet } from './meet.ts'
import { LANE_COUNT, LANE_WIDTH, pose, toLocal, type TrackPose, type TrackShape } from './track.ts'

/** The stadium is empty. Spectators are not drawn. */
export const drawsCrowd = false

export type Screen = { x: number; y: number; s: number; depth: number }

export type View = {
  dpr: number
  cssW: number
  cssH: number
  bank: number
  projectLocal(along: number, lateral: number, height: number): Screen | null
  projectPose(point: TrackPose, height: number): Screen | null
}

export function createView(meet: Meet, cssW: number, cssH: number, dpr: number): View {
  const shape = meet.event.shape
  const traveled = meet.traveled
  const origin = pose(shape, 0, traveled)
  const ahead = pose(shape, 0, traveled + 6)
  let turn = ahead.heading - origin.heading
  while (turn > Math.PI) turn -= Math.PI * 2
  while (turn < -Math.PI) turn += Math.PI * 2
  const scale = meet.cameraScale
  const dist = 3.55 * scale
  const eyeH = 1.15 * scale
  const behind = traveled < 16 ? 2.8 * (1 - traveled / 16) + 0.15 : 0.15
  const bob = Math.sin(Math.min(1, meet.sinceStep / Math.max(0.12, meet.groove)) * Math.PI) * 0.035
  const focal = cssH * 0.62
  const cx = cssW * (traveled < 16 ? 0.32 : 0.38)
  const cy = cssH * 0.58

  function project(along: number, lateral: number, height: number): Screen | null {
    const depth = dist + lateral
    if (depth < 0.3) return null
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
    bank: turn * 0.12,
    projectLocal: project,
    projectPose(point, height) {
      const local = toLocal(origin, point)
      return project(local.forward, local.lateral, height)
    },
  }
}

export function drawStadium(ctx: CanvasRenderingContext2D, view: View, meet: Meet) {
  const shape = meet.event.shape
  const cam = meet.traveled
  const from = cam - 14
  const to = cam + 42
  const step = 2

  drawInfield(ctx, view, shape, from, to, step)
  for (let lane = LANE_COUNT - 1; lane >= 0; lane--) {
    drawLane(ctx, view, shape, lane, from, to, step)
  }
  drawStands(ctx, view, shape, from, to, step)
  drawFlags(ctx, view, shape, from, to)
  drawLaneNumbers(ctx, view, shape, cam)
  drawStartFinish(ctx, view, meet)
}

function drawInfield(ctx: CanvasRenderingContext2D, view: View, shape: TrackShape, from: number, to: number, step: number) {
  const inner = samples(shape, 0, from, to, step, -LANE_WIDTH * 0.55)
  const far = samples(shape, 0, from, to, step, 7.5)
  ribbon(ctx, view, inner, far, '#6e2430', 0)
}

function drawLane(ctx: CanvasRenderingContext2D, view: View, shape: TrackShape, lane: number, from: number, to: number, step: number) {
  const left = samples(shape, lane, from, to, step, -LANE_WIDTH * 0.5)
  const right = samples(shape, lane, from, to, step, LANE_WIDTH * 0.5)
  const shade = lane % 2 === 0 ? '#1c1e24' : '#14161b'
  ribbon(ctx, view, left, right, shade, 0.02)
  strokeLine(ctx, view, left, '#f4f1ea', 0.07)
  strokeLine(ctx, view, right, '#f4f1ea', 0.07)
}

function drawStands(ctx: CanvasRenderingContext2D, view: View, shape: TrackShape, from: number, to: number, step: number) {
  const base = samples(shape, 0, from, to, step, 8.2)
  const tiers = [0.3, 1.3, 2.5, 3.8, 5.2, 6.4]
  const colors = ['#d5d8de', '#eceff3', '#f7f8fa', '#e3e6eb', '#f4f5f7', '#cfd3da']
  for (let i = 0; i < tiers.length - 1; i++) {
    const low = tiers[i] ?? 0
    const high = tiers[i + 1] ?? low
    wall(ctx, view, base, low, high, colors[i] ?? '#e7eaef')
  }
}

function drawFlags(ctx: CanvasRenderingContext2D, view: View, shape: TrackShape, from: number, to: number) {
  const colors: Array<[string, string]> = [
    ['#d24a3a', '#f4f1ea'],
    ['#2c6cb0', '#f4f1ea'],
    ['#2f7d4a', '#f2c14e'],
    ['#f2c14e', '#1c2430'],
    ['#6d4bd0', '#f7f4ef'],
  ]
  for (let d = Math.ceil(from / 16) * 16; d < to; d += 16) {
    const pole = shift(pose(shape, 0, d), 8.4)
    const foot = view.projectPose(pole, 5.2)
    const tip = view.projectPose(pole, 6.7)
    if (!foot || !tip) continue
    ctx.strokeStyle = '#c5cad1'
    ctx.lineWidth = Math.max(1, foot.s * 0.04)
    ctx.beginPath()
    ctx.moveTo(foot.x, foot.y)
    ctx.lineTo(tip.x, tip.y)
    ctx.stroke()
    const pair = colors[Math.abs(Math.round(d / 16)) % colors.length] ?? colors[0]
    const w = tip.s * 0.55
    const h = tip.s * 0.32
    ctx.fillStyle = pair[0]
    ctx.fillRect(tip.x, tip.y - h, w, h)
    ctx.fillStyle = pair[1]
    ctx.fillRect(tip.x, tip.y - h * 0.45, w, h * 0.18)
  }
}

function drawLaneNumbers(ctx: CanvasRenderingContext2D, view: View, shape: TrackShape, cam: number) {
  const marks = [6, 40, 80]
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const at of marks) {
    if (Math.abs(at - cam) > 22 || Math.abs(at - cam) < 3) continue
    for (let lane = 0; lane < LANE_COUNT; lane++) {
      const p = view.projectPose(pose(shape, lane, at), 0.02)
      if (!p || p.s < 9 || p.s > 34) continue
      ctx.fillStyle = 'rgba(244, 241, 234, 0.82)'
      ctx.font = `800 ${Math.round(p.s * 0.7)}px Trebuchet MS, sans-serif`
      ctx.fillText(String(lane + 1), p.x, p.y)
    }
  }
}

function drawStartFinish(ctx: CanvasRenderingContext2D, view: View, meet: Meet) {
  paintAcross(ctx, view, meet, 0, '#f7f4ef')
  if (meet.event.kind === 'time') paintAcross(ctx, view, meet, meet.event.distance, '#f2c14e')
}

function paintAcross(ctx: CanvasRenderingContext2D, view: View, meet: Meet, traveled: number, color: string) {
  const shape = meet.event.shape
  ctx.strokeStyle = color
  ctx.lineWidth = 3
  ctx.beginPath()
  let started = false
  for (let lane = 0; lane < LANE_COUNT; lane++) {
    const p = view.projectPose(pose(shape, lane, traveled), 0.03)
    if (!p) continue
    if (!started) {
      ctx.moveTo(p.x, p.y)
      started = true
    } else ctx.lineTo(p.x, p.y)
  }
  ctx.stroke()
}

function samples(shape: TrackShape, lane: number, from: number, to: number, step: number, extraLateral: number) {
  const out: TrackPose[] = []
  for (let d = from; d <= to; d += step) out.push(shift(pose(shape, lane, d), extraLateral))
  return out
}

function shift(p: TrackPose, lateral: number): TrackPose {
  return {
    x: p.x - Math.sin(p.heading) * lateral,
    y: p.y + Math.cos(p.heading) * lateral,
    heading: p.heading,
  }
}

function ribbon(ctx: CanvasRenderingContext2D, view: View, a: TrackPose[], b: TrackPose[], color: string, lift: number) {
  for (let i = 0; i < a.length - 1; i++) {
    const a0 = a[i]
    const a1 = a[i + 1]
    const b0 = b[i]
    const b1 = b[i + 1]
    if (!a0 || !a1 || !b0 || !b1) continue
    quad(ctx, view, [a0, a1, b1, b0], color, lift)
  }
}

function strokeLine(ctx: CanvasRenderingContext2D, view: View, line: TrackPose[], color: string, width: number) {
  const left = line.map((p) => shift(p, -width))
  const right = line.map((p) => shift(p, width))
  ribbon(ctx, view, left, right, color, 0.03)
}

function wall(ctx: CanvasRenderingContext2D, view: View, line: TrackPose[], low: number, high: number, color: string) {
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i]
    const b = line[i + 1]
    if (!a || !b) continue
    const corners = [a, b, b, a].map((p, index) => ({
      pose: p,
      h: index < 2 ? low : high,
    }))
    const proj = corners.map((c) => view.projectPose(c.pose, c.h))
    if (proj.some((p) => !p)) continue
    const pts = proj as Screen[]
    ctx.beginPath()
    ctx.moveTo(pts[0]!.x, pts[0]!.y)
    for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y)
    ctx.closePath()
    ctx.fillStyle = color
    ctx.fill()
  }
}

function quad(ctx: CanvasRenderingContext2D, view: View, poses: TrackPose[], color: string, lift: number) {
  const proj = poses.map((p) => view.projectPose(p, lift))
  if (proj.some((p) => !p)) return
  const pts = proj as Screen[]
  ctx.beginPath()
  ctx.moveTo(pts[0]!.x, pts[0]!.y)
  for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y)
  ctx.closePath()
  ctx.fillStyle = color
  ctx.fill()
}
