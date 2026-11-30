import type { Body } from 'matter-js'
import type { Look } from './looks.ts'
import { m, pxToM } from './math.ts'
import { LANE_WIDTH } from './track.ts'
import type { Meet } from './meet.ts'
import type { Runner } from './runner.ts'
import { limb, tune } from './tune.ts'
import { createView, drawStadium, type Screen, type View } from './view3d.ts'

export function draw(ctx: CanvasRenderingContext2D, meet: Meet, cssW: number, cssH: number, dpr: number) {
  const view = createView(meet, cssW, cssH, dpr)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  const sky = ctx.createLinearGradient(0, 0, 0, cssH)
  sky.addColorStop(0, '#8b9098')
  sky.addColorStop(1, '#c8ccd2')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, cssW, cssH)
  drawStadium(ctx, view, meet)
  drawZones(ctx, view, meet)
  drawLongJump(ctx, view, meet)
  drawBlocks(ctx, view, meet)
  drawHurdles(ctx, view, meet)
  for (const runner of meet.painters) drawRunner(ctx, runner, meet, view)
  if (meet.flash > 0 && meet.phase !== 'menu') {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.fillStyle = `rgba(255, 250, 240, ${meet.flash * 0.45})`
    ctx.fillRect(0, 0, cssW, cssH)
  }
}

function drawZones(ctx: CanvasRenderingContext2D, view: View, meet: Meet) {
  const plan = meet.event.relay
  if (!plan) return
  for (let leg = 1; leg < plan.legs; leg++) {
    const end = leg * plan.leg
    const start = end - plan.zone
    const along = (start % 400) - meet.visualTraveled
    if (along > 45 || along + plan.zone < -25) continue
    paintStrip(ctx, view, along, along + plan.zone, -0.35, 8 * LANE_WIDTH, 'rgba(242, 193, 78, 0.38)', 0.028)
  }
}

function drawLongJump(ctx: CanvasRenderingContext2D, view: View, meet: Meet) {
  if (meet.event.id !== 'longJump') return
  const board = tune.runway - meet.traveled
  const pitEnd = board + tune.pitLength
  const start = -meet.traveled - 2
  paintStrip(ctx, view, start, board, -0.2, 1.35, '#2a241c', 0.03)
  paintStrip(ctx, view, start, board, -0.28, -0.18, '#f7f4ef', 0.035)
  paintStrip(ctx, view, start, board, 1.32, 1.42, '#f7f4ef', 0.035)
  paintStrip(ctx, view, board - 0.15, board + 0.35, -0.2, 1.35, '#f4f1ea', 0.05)
  paintStrip(ctx, view, board + 0.35, board + 0.52, -0.2, 1.35, '#1c2430', 0.055)
  paintStrip(ctx, view, board + 0.52, pitEnd, -0.55, 1.85, '#e6c58a', 0.02)
  paintStrip(ctx, view, board + 0.32, pitEnd, -0.7, -0.55, '#c4a46a', 0.018)
  paintStrip(ctx, view, board + 0.32, pitEnd, 1.85, 2.05, '#c4a46a', 0.018)
  for (let i = 0; i < 16; i++) {
    const along = board + 1.1 + ((i * 1.9) % Math.max(1, tune.pitLength - 1.4))
    const lat = -0.2 + (i % 5) * 0.38
    const speck = view.projectLocal(along, lat, 0.03)
    if (!speck || speck.depth > 40) continue
    ctx.fillStyle = i % 2 === 0 ? '#f3d7a2' : '#b8894e'
    ctx.beginPath()
    ctx.arc(speck.x, speck.y, Math.max(1.4, speck.s * 0.045), 0, Math.PI * 2)
    ctx.fill()
  }
  if (meet.jumpDistance > 0.2) {
    const mark = board + meet.jumpDistance
    paintStrip(ctx, view, mark - 0.06, mark + 0.1, 0.2, 0.95, '#8d5a32', 0.055)
  }
}

function paintStrip(
  ctx: CanvasRenderingContext2D,
  view: View,
  from: number,
  to: number,
  lat0: number,
  lat1: number,
  color: string,
  lift: number,
) {
  let prev0: Screen | null = null
  let prev1: Screen | null = null
  for (let along = from; along <= to; along += 1) {
    const a = view.projectLocal(along, lat0, lift)
    const b = view.projectLocal(along, lat1, lift)
    if (prev0 && prev1 && a && b) {
      ctx.beginPath()
      ctx.moveTo(prev0.x, prev0.y)
      ctx.lineTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
      ctx.lineTo(prev1.x, prev1.y)
      ctx.closePath()
      ctx.fillStyle = color
      ctx.fill()
    }
    prev0 = a
    prev1 = b
  }
}

function drawBlocks(ctx: CanvasRenderingContext2D, view: View, meet: Meet) {
  if (meet.event.kind !== 'time') return
  for (const runner of meet.painters) {
    const line = pxToM(runner.originX - meet.focusRunner.x)
    if (line < -12 || line > 18) continue
    const lat = runner.lane * LANE_WIDTH
    drawPedal(ctx, view, line - 0.78, lat, '#3a404a', 0.05)
    drawPedal(ctx, view, line - 0.32, lat, '#4a515c', 0.09)
    const railA = view.projectLocal(line - 1.05, lat - 0.16, 0.02)
    const railB = view.projectLocal(line - 0.12, lat - 0.16, 0.02)
    if (railA && railB) {
      ctx.strokeStyle = '#2a3038'
      ctx.lineWidth = Math.max(2, railA.s * 0.05)
      ctx.beginPath()
      ctx.moveTo(railA.x, railA.y)
      ctx.lineTo(railB.x, railB.y)
      ctx.stroke()
    }
  }
}

function drawPedal(ctx: CanvasRenderingContext2D, view: View, along: number, lat: number, color: string, rise: number) {
  const quad = (y0: number, y1: number) => {
    const pts = [
      view.projectLocal(along, lat - 0.16, y0),
      view.projectLocal(along + 0.22, lat - 0.16, y1),
      view.projectLocal(along + 0.22, lat + 0.16, y1),
      view.projectLocal(along, lat + 0.16, y0),
    ]
    if (pts.some((point) => !point)) return
    const solid = pts as Screen[]
    ctx.beginPath()
    ctx.moveTo(solid[0]!.x, solid[0]!.y)
    for (const point of solid.slice(1)) ctx.lineTo(point.x, point.y)
    ctx.closePath()
    ctx.fillStyle = color
    ctx.fill()
  }
  quad(0, rise * 0.4)
  quad(rise * 0.4, rise)
}

function drawHurdles(ctx: CanvasRenderingContext2D, view: View, meet: Meet) {
  for (const runner of meet.painters) {
    for (const hurdle of runner.hurdles) {
      const along = pxToM(hurdle.x - meet.focusRunner.x)
      const lat = runner.lane * LANE_WIDTH
      const base = view.projectLocal(along, lat, 0)
      const top = view.projectLocal(along, lat, hurdle.height * (hurdle.fallen ? 0.25 : 1))
      if (!base || !top) continue
      ctx.strokeStyle = '#f4f1ea'
      ctx.lineWidth = Math.max(2, base.s * 0.08)
      ctx.beginPath()
      ctx.moveTo(base.x - base.s * 0.12, base.y)
      ctx.lineTo(top.x - top.s * 0.12, top.y)
      ctx.moveTo(base.x + base.s * 0.18, base.y)
      ctx.lineTo(top.x + top.s * 0.18, top.y)
      ctx.stroke()
      ctx.strokeStyle = '#d7dde6'
      ctx.lineWidth = Math.max(3, base.s * 0.1)
      ctx.beginPath()
      ctx.moveTo(top.x - top.s * 0.28, top.y)
      ctx.lineTo(top.x + top.s * 0.38, top.y)
      ctx.stroke()
    }
  }
}

function drawRunner(ctx: CanvasRenderingContext2D, runner: Runner, meet: Meet, view: View) {
  const along = pxToM(runner.x - meet.focusRunner.x)
  const height = pxToM(runner.groundY - runner.ragdoll.torso.position.y)
  const anchor = view.projectLocal(along, runner.lane * LANE_WIDTH, height)
  if (!anchor) return
  const s = anchor.s / 90
  ctx.save()
  ctx.setTransform(view.dpr * s, 0, 0, view.dpr * s, view.dpr * anchor.x, view.dpr * anchor.y)
  ctx.rotate(view.bank)
  ctx.translate(-runner.ragdoll.torso.position.x, -runner.ragdoll.torso.position.y)
  const ragdoll = runner.ragdoll
  const look = runner.look
  drawArm(ctx, ragdoll.armL, look)
  drawLeg(ctx, ragdoll.thighL, ragdoll.shinL, look, false)
  drawTorso(ctx, ragdoll.torso, look, runner.lane + 1)
  drawHead(ctx, ragdoll.head, look, runner.balance, runner.down)
  drawLeg(ctx, ragdoll.thighR, ragdoll.shinR, look, true)
  drawArm(ctx, ragdoll.armR, look)
  if (runner.hasBaton) drawBaton(ctx, ragdoll.armR)
  ctx.restore()
  const watching = meet.cameraFocus != null && runner === meet.focusRunner
  if (meet.phase === 'menu' || runner.lane === 0 || watching) return
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0)
  ctx.fillStyle = 'rgba(20, 22, 28, 0.8)'
  ctx.font = `700 ${Math.max(12, anchor.s * 0.28)}px Trebuchet MS, sans-serif`
  ctx.textAlign = 'center'
  ctx.fillText(runner.name, anchor.x, anchor.y - anchor.s * 1.05)
}

function drawBaton(ctx: CanvasRenderingContext2D, arm: Body) {
  const len = m(limb.armH)
  const handX = arm.position.x - Math.sin(arm.angle) * (len / 2)
  const handY = arm.position.y + Math.cos(arm.angle) * (len / 2)
  ctx.save()
  ctx.translate(handX, handY)
  ctx.rotate(arm.angle + 0.7)
  ctx.fillStyle = '#e0b33a'
  ctx.fillRect(m(-0.02), m(-0.16), m(0.045), m(0.28))
  ctx.fillStyle = '#f4e2a0'
  ctx.fillRect(m(-0.012), m(-0.16), m(0.012), m(0.28))
  ctx.restore()
}

function drawLeg(ctx: CanvasRenderingContext2D, thigh: Body, shin: Body, look: Look, near: boolean) {
  const tw = m(limb.thighW) * 0.92
  const th = m(limb.thighH)
  ctx.save()
  ctx.translate(thigh.position.x, thigh.position.y)
  ctx.rotate(thigh.angle)
  const shorts = ctx.createLinearGradient(-tw, 0, tw, 0)
  shorts.addColorStop(0, shade(look.shorts, 36))
  shorts.addColorStop(0.55, near ? look.shorts : shade(look.shorts, -18))
  shorts.addColorStop(1, shade(look.shorts, -28))
  roundRect(ctx, -tw / 2, -th / 2, tw, th * 0.5, tw * 0.45)
  ctx.fillStyle = shorts
  ctx.fill()
  const skin = ctx.createLinearGradient(-tw, 0, tw, 0)
  skin.addColorStop(0, shade(look.skin, 30))
  skin.addColorStop(0.5, near ? look.skin : shade(look.skin, -12))
  skin.addColorStop(1, shade(look.skin, -32))
  roundRect(ctx, -tw / 2, -th * 0.02, tw * 0.86, th * 0.52, tw * 0.4)
  ctx.fillStyle = skin
  ctx.fill()
  ctx.restore()

  const sw = m(limb.shinW) * 0.9
  const sh = m(limb.shinH)
  ctx.save()
  ctx.translate(shin.position.x, shin.position.y)
  ctx.rotate(shin.angle)
  const shinShade = ctx.createLinearGradient(-sw, 0, sw, 0)
  shinShade.addColorStop(0, shade(look.skin, 28))
  shinShade.addColorStop(0.5, near ? look.skin : shade(look.skin, -14))
  shinShade.addColorStop(1, shade(look.skin, -36))
  roundRect(ctx, -sw / 2, -sh / 2, sw, sh, sw * 0.7)
  ctx.fillStyle = shinShade
  ctx.fill()
  ctx.strokeStyle = look.skinLine
  ctx.lineWidth = 1
  ctx.stroke()
  roundRect(ctx, -sw * 0.2, sh / 2 - m(0.045), m(limb.shoe), m(0.07), 3)
  ctx.fillStyle = near ? look.shoe : shade(look.shoe, -16)
  ctx.fill()
  ctx.fillStyle = look.sole
  ctx.fillRect(-sw * 0.2, sh / 2 + m(0.02), m(limb.shoe), m(0.018))
  ctx.fillStyle = look.trim
  ctx.fillRect(-sw * 0.05, sh / 2 - m(0.01), m(0.08), m(0.02))
  ctx.restore()
}

function drawArm(ctx: CanvasRenderingContext2D, arm: Body, look: Look) {
  const w = m(limb.armW) * 0.82
  const h = m(limb.armH)
  ctx.save()
  ctx.translate(arm.position.x, arm.position.y)
  ctx.rotate(arm.angle)
  const armShade = ctx.createLinearGradient(-w, 0, w, 0)
  armShade.addColorStop(0, shade(look.skin, 32))
  armShade.addColorStop(0.45, look.skin)
  armShade.addColorStop(1, shade(look.skin, -34))
  roundRect(ctx, -w / 2, -h / 2, w, h, w / 2)
  ctx.fillStyle = armShade
  ctx.fill()
  ctx.fillStyle = look.trim
  ctx.fillRect(-w / 2, -h * 0.08, w, m(0.035))
  ctx.restore()
  const hand = {
    x: arm.position.x - Math.sin(arm.angle) * (h / 2),
    y: arm.position.y + Math.cos(arm.angle) * (h / 2),
  }
  ctx.fillStyle = look.skin
  ctx.beginPath()
  ctx.arc(hand.x, hand.y, m(0.04), 0, Math.PI * 2)
  ctx.fill()
}

function drawTorso(ctx: CanvasRenderingContext2D, body: Body, look: Look, bib: number) {
  const w = m(limb.torsoW)
  const h = m(limb.torsoH)
  ctx.save()
  ctx.translate(body.position.x, body.position.y)
  ctx.rotate(body.angle)
  ctx.beginPath()
  ctx.moveTo(-w * 0.28, -h * 0.48)
  ctx.quadraticCurveTo(0, -h * 0.28, w * 0.28, -h * 0.48)
  ctx.lineTo(w * 0.5, -h * 0.22)
  ctx.lineTo(w * 0.42, h * 0.48)
  ctx.lineTo(-w * 0.42, h * 0.48)
  ctx.lineTo(-w * 0.5, -h * 0.22)
  ctx.closePath()
  const kit = ctx.createLinearGradient(-w, -h, w, h)
  kit.addColorStop(0, shade(look.singlet, 28))
  kit.addColorStop(0.45, look.singlet)
  kit.addColorStop(1, look.singletDeep)
  ctx.fillStyle = kit
  ctx.fill()
  ctx.fillStyle = 'rgba(0,0,0,0.16)'
  ctx.fillRect(-w * 0.1, -h * 0.2, w * 0.55, h * 0.7)
  ctx.fillStyle = look.singletDeep
  ctx.fillRect(-w * 0.42, h * 0.12, w * 0.84, h * 0.36)
  ctx.fillStyle = look.trim
  ctx.fillRect(w * 0.34, -h * 0.42, m(0.045), h * 0.7)
  ctx.fillStyle = look.bib
  ctx.font = `800 ${Math.round(h * 0.28)}px Trebuchet MS, Segoe UI, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(String(bib), -w * 0.02, -h * 0.02)
  ctx.restore()
}

function drawHead(ctx: CanvasRenderingContext2D, body: Body, look: Look, balance: number, down: boolean) {
  const r = m(limb.headR) * 0.92
  ctx.save()
  ctx.translate(body.position.x, body.position.y)
  ctx.rotate(body.angle)
  ctx.fillStyle = look.skin
  ctx.beginPath()
  ctx.ellipse(-r * 0.92, r * 0.05, r * 0.18, r * 0.28, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.lineWidth = 1.25
  ctx.strokeStyle = look.skinLine
  ctx.stroke()
  drawHair(ctx, look, r)
  ctx.fillStyle = '#1c2430'
  ctx.beginPath()
  ctx.ellipse(r * 0.34, -r * 0.02, r * 0.09, r * 0.11, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#f7f4ef'
  ctx.beginPath()
  ctx.arc(r * 0.37, -r * 0.05, r * 0.035, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#1c2430'
  ctx.lineWidth = 1.4
  ctx.beginPath()
  if (down || balance < 0.35) {
    ctx.arc(r * 0.2, r * 0.34, r * 0.14, 0.2, Math.PI - 0.2)
  } else {
    ctx.moveTo(r * 0.12, r * 0.36)
    ctx.quadraticCurveTo(r * 0.3, r * 0.52, r * 0.46, r * 0.34)
  }
  ctx.stroke()
  ctx.restore()
}

function drawHair(ctx: CanvasRenderingContext2D, look: Look, r: number) {
  ctx.fillStyle = look.hair
  if (look.hairStyle === 'shaved') {
    ctx.beginPath()
    ctx.arc(0, -r * 0.15, r * 0.72, Math.PI, Math.PI * 2)
    ctx.fill()
    return
  }
  if (look.hairStyle === 'buzz') {
    ctx.beginPath()
    ctx.arc(0, -r * 0.05, r * 0.98, Math.PI * 0.95, Math.PI * 1.85)
    ctx.fill()
    return
  }
  if (look.hairStyle === 'ponytail') {
    ctx.beginPath()
    ctx.arc(0, -r * 0.05, r, Math.PI * 0.85, Math.PI * 1.9)
    ctx.fill()
    ctx.beginPath()
    ctx.ellipse(-r * 0.95, r * 0.15, r * 0.28, r * 0.62, -0.4, 0, Math.PI * 2)
    ctx.fill()
    return
  }
  if (look.hairStyle === 'braids') {
    ctx.beginPath()
    ctx.arc(0, -r * 0.08, r, Math.PI * 0.8, Math.PI * 2.05)
    ctx.fill()
    ctx.fillRect(-r * 1.05, -r * 0.1, r * 0.28, r * 1.15)
    ctx.fillRect(r * 0.15, r * 0.35, r * 0.22, r * 0.7)
    return
  }
  if (look.hairStyle === 'curls') {
    ctx.beginPath()
    ctx.arc(-r * 0.45, -r * 0.35, r * 0.55, 0, Math.PI * 2)
    ctx.arc(r * 0.05, -r * 0.55, r * 0.48, 0, Math.PI * 2)
    ctx.arc(-r * 0.7, r * 0.05, r * 0.4, 0, Math.PI * 2)
    ctx.fill()
    return
  }
  ctx.beginPath()
  ctx.arc(0, -r * 0.02, r * 1.02, Math.PI * 0.82, Math.PI * 1.78)
  ctx.quadraticCurveTo(-r * 0.15, -r * 0.05, -r * 0.05, r * 0.2)
  ctx.fill()
}

function shade(hex: string, amount: number) {
  const value = hex.replace('#', '')
  if (value.length !== 6) return hex
  const channels = [0, 2, 4].map((index) => {
    const channel = Number.parseInt(value.slice(index, index + 2), 16)
    return Math.max(0, Math.min(255, channel + amount))
  })
  return `rgb(${channels[0]}, ${channels[1]}, ${channels[2]})`
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}
