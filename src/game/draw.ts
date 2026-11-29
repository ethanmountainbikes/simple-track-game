import type { Body } from 'matter-js'
import { m } from './math.ts'
import type { Meet } from './meet.ts'
import { limb, tune } from './tune.ts'

const SKIN = '#f0b48a'
const SKIN_LINE = '#c4846a'
const HAIR = '#241c19'
const NAVY = '#1e4d86'
const NAVY_DEEP = '#173968'
const GOLD = '#f2c14e'
const SHOE = '#f7f4ef'
const SOLE = '#241c19'
const INK = '#241c19'

type Speck = { x: number; y: number; c: string; r: number }

const CROWD = '#f2c14e #f7f4ef #e07a5f #8ecae6 #d8e2dc #1e4d86 #f4a261'.split(' ')
const SPECKS: Speck[] = []
const rand = mulberry32(11)
for (let i = 0; i < 110; i++) {
  SPECKS.push({
    x: rand(),
    y: rand(),
    c: CROWD[Math.floor(rand() * CROWD.length)] ?? '#f7f4ef',
    r: 1.3 + rand() * 1.7,
  })
}

export function draw(ctx: CanvasRenderingContext2D, meet: Meet, cssW: number, cssH: number, dpr: number) {
  drawBackdrop(ctx, cssW, cssH, dpr, meet.camX, meet.zoom)
  ctx.setTransform(dpr * meet.zoom, 0, 0, dpr * meet.zoom, 0, 0)
  ctx.translate(-meet.camX, -meet.camY)
  drawWorld(ctx, meet)
  drawAthlete(ctx, meet)
  if (meet.flash > 0) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.fillStyle = `rgba(255, 250, 240, ${meet.flash * 0.55})`
    ctx.fillRect(0, 0, cssW, cssH)
  }
}

function drawBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  dpr: number,
  camX: number,
  zoom: number,
) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  const sky = ctx.createLinearGradient(0, 0, 0, h)
  sky.addColorStop(0, '#7eb6d9')
  sky.addColorStop(0.45, '#d5eef6')
  sky.addColorStop(1, '#f3d3a4')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, w, h)

  ctx.fillStyle = '#ffe6ad'
  ctx.beginPath()
  ctx.arc(w * 0.84, h * 0.14, Math.max(26, Math.min(64, w * 0.04)), 0, Math.PI * 2)
  ctx.fill()

  const cloudShift = (camX * zoom * 0.05) % (w + 260)
  drawCloud(ctx, 80 - cloudShift, h * 0.12, 1)
  drawCloud(ctx, w * 0.42 - cloudShift * 0.8, h * 0.18, 0.75)
  drawCloud(ctx, w * 0.68 - cloudShift * 0.4, h * 0.1, 0.9)

  const top = h * 0.18
  const band = Math.min(168, Math.max(78, h * 0.2))
  ctx.fillStyle = '#5b6b7e'
  ctx.fillRect(0, top, w, band)
  ctx.fillStyle = '#2f3b4c'
  roundTop(ctx, 0, top - 8, w, 12)
  for (let row = 0; row < 5; row++) {
    const y = top + 8 + row * ((band - 16) / 5)
    ctx.fillStyle = row % 2 === 0 ? '#46566a' : '#3d4c60'
    ctx.fillRect(0, y, w, (band - 16) / 5 - 3)
  }
  const tile = 240
  const offset = (camX * zoom * 0.32) % tile
  ctx.save()
  for (let x = -tile; x < w + tile; x += tile) {
    for (const speck of SPECKS) {
      ctx.fillStyle = speck.c
      ctx.beginPath()
      ctx.arc(x + speck.x * tile - offset, top + 12 + speck.y * (band - 24), speck.r, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.restore()
  ctx.fillStyle = '#d7dde4'
  ctx.fillRect(0, top + band - 5, w, 5)
}

function drawWorld(ctx: CanvasRenderingContext2D, meet: Meet) {
  const ground = meet.groundY
  const x0 = meet.originX - m(30)
  const x1 = meet.originX + m(170)
  ctx.fillStyle = '#8d3f30'
  ctx.fillRect(x0, ground + m(1.15), x1 - x0, m(8))

  const grassTop = ground - m(2.15)
  const grass = ctx.createLinearGradient(0, grassTop, 0, ground)
  grass.addColorStop(0, '#387a43')
  grass.addColorStop(1, '#4ea15a')
  ctx.fillStyle = grass
  ctx.fillRect(x0, grassTop, x1 - x0, ground - grassTop)
  ctx.fillStyle = 'rgba(255,255,255,0.05)'
  for (let x = x0; x < x1; x += m(2.4)) {
    ctx.fillRect(x, grassTop, m(1.2), ground - grassTop)
  }

  const track = ctx.createLinearGradient(0, ground - 8, 0, ground + m(1.15))
  track.addColorStop(0, '#d2644e')
  track.addColorStop(0.35, '#c6533e')
  track.addColorStop(1, '#a34130')
  ctx.fillStyle = track
  ctx.fillRect(x0, ground - 6, x1 - x0, m(1.15))
  ctx.strokeStyle = 'rgba(255,255,255,0.8)'
  ctx.lineWidth = 2
  for (const offset of [m(0.22), m(0.52), m(0.82)]) {
    ctx.beginPath()
    ctx.moveTo(x0, ground + offset)
    ctx.lineTo(x1, ground + offset)
    ctx.stroke()
  }
  ctx.fillStyle = '#f7f4ef'
  ctx.fillRect(x0, ground - 8, x1 - x0, 5)

  if (meet.event.kind === 'distance') drawPit(ctx, meet)
  drawMarks(ctx, meet)
  if (meet.event.kind === 'time') drawGantry(ctx, meet.finishX, ground)
  for (const hurdle of meet.hurdles) drawHurdle(ctx, hurdle.x, ground, hurdle.angle)

  for (const puff of meet.puffs) {
    ctx.fillStyle = `rgba(255, 228, 214, ${puff.life / puff.max * 0.7})`
    ctx.beginPath()
    ctx.ellipse(puff.x, puff.y, puff.r, puff.r * 0.6, 0, 0, Math.PI * 2)
    ctx.fill()
  }
}

function drawPit(ctx: CanvasRenderingContext2D, meet: Meet) {
  const ground = meet.groundY
  const board = meet.boardX
  ctx.fillStyle = '#e7d3a4'
  ctx.fillRect(board, ground - 4, m(tune.pitLength), m(0.55))
  ctx.fillStyle = 'rgba(196, 160, 96, 0.35)'
  for (let i = 0; i < 18; i++) {
    const x = board + m(0.4 + i * 0.62)
    ctx.fillRect(x, ground + 6 + (i % 3) * 7, 8, 3)
  }
  ctx.fillStyle = '#f7f4ef'
  ctx.fillRect(board - m(0.2), ground - 7, m(0.2), m(0.7))
  ctx.fillStyle = '#c1121f'
  ctx.fillRect(board - 2, ground - 10, 4, m(0.78))
}

function drawMarks(ctx: CanvasRenderingContext2D, meet: Meet) {
  const ground = meet.groundY
  ctx.fillStyle = '#f7f4ef'
  ctx.fillRect(meet.originX - 3, ground - 8, 6, m(1.05))
  ctx.fillStyle = 'rgba(255,255,255,0.9)'
  ctx.font = `700 ${Math.round(m(0.16))}px Trebuchet MS, Segoe UI, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const length = meet.event.kind === 'time' ? meet.event.distance : tune.runway + 8
  for (let meter = 10; meter < length; meter += 10) {
    const x = meet.originX + m(meter)
    ctx.fillRect(x - 1, ground + m(0.08), 2, m(0.28))
    ctx.fillText(String(meter), x, ground + m(0.55))
  }
}

function drawGantry(ctx: CanvasRenderingContext2D, x: number, ground: number) {
  ctx.fillStyle = '#f7f4ef'
  ctx.fillRect(x - m(0.08), ground - m(2.3), m(0.08), m(2.3))
  ctx.fillRect(x + m(0.55), ground - m(2.3), m(0.08), m(2.3))
  ctx.fillStyle = '#1e4d86'
  ctx.fillRect(x - m(0.12), ground - m(2.35), m(0.86), m(0.28))
  ctx.fillStyle = '#f6f1e7'
  ctx.font = `700 ${Math.round(m(0.16))}px Trebuchet MS, Segoe UI, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('FINISH', x + m(0.28), ground - m(2.21))
  ctx.fillStyle = '#f7f4ef'
  ctx.fillRect(x - 2, ground - 6, 4, m(1.05))
}

function drawHurdle(ctx: CanvasRenderingContext2D, x: number, ground: number, angle: number) {
  const height = m(tune.hurdleHeight)
  ctx.save()
  ctx.translate(x, ground)
  ctx.rotate(angle)
  ctx.fillStyle = '#1e4d86'
  ctx.fillRect(-m(0.16), -8, m(0.08), 8)
  ctx.fillRect(m(0.08), -8, m(0.08), 8)
  ctx.fillStyle = '#f7f4ef'
  ctx.fillRect(-m(0.05), -height, m(0.06), height)
  ctx.fillRect(m(0.12), -height, m(0.06), height)
  ctx.fillStyle = '#f7f4ef'
  ctx.beginPath()
  ctx.moveTo(-m(0.2), -height)
  ctx.lineTo(m(0.28), -height)
  ctx.lineTo(m(0.36), -height + m(0.08))
  ctx.lineTo(-m(0.12), -height + m(0.08))
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#1e4d86'
  ctx.fillRect(-m(0.16), -height + m(0.015), m(0.46), m(0.025))
  // A faint takeoff scuff, two strides out. It stays put when the hurdle falls.
  ctx.restore()
  ctx.fillStyle = 'rgba(255,255,255,0.35)'
  ctx.fillRect(x - m(2.35), ground + m(0.16), m(0.08), m(0.16))
}

function drawAthlete(ctx: CanvasRenderingContext2D, meet: Meet) {
  const ragdoll = meet.ragdoll
  const lift = Math.max(0, meet.groundY - Math.max(ragdoll.shinL.bounds.max.y, ragdoll.shinR.bounds.max.y))
  ctx.fillStyle = `rgba(60, 28, 18, ${Math.max(0.12, 0.34 - lift / 260)})`
  ctx.beginPath()
  ctx.ellipse(ragdoll.torso.position.x, meet.groundY + 3, m(0.26) + lift * 0.03, m(0.055), 0, 0, Math.PI * 2)
  ctx.fill()

  limbBox(ctx, ragdoll.armL, m(limb.armW), m(limb.armH), SKIN, SKIN_LINE)
  drawShoe(ctx, ragdoll.shinL, false)
  limbBox(ctx, ragdoll.thighL, m(limb.thighW), m(limb.thighH), NAVY_DEEP, '#142c52')
  limbBox(ctx, ragdoll.shinL, m(limb.shinW), m(limb.shinH), SKIN, SKIN_LINE)
  drawTorso(ctx, ragdoll.torso)
  drawHead(ctx, ragdoll.head, meet.balance, meet.down)
  limbBox(ctx, ragdoll.thighR, m(limb.thighW), m(limb.thighH), NAVY, '#142c52')
  limbBox(ctx, ragdoll.shinR, m(limb.shinW), m(limb.shinH), SKIN, SKIN_LINE)
  drawShoe(ctx, ragdoll.shinR, true)
  limbBox(ctx, ragdoll.armR, m(limb.armW), m(limb.armH), SKIN, SKIN_LINE)
  drawHand(ctx, ragdoll.armL)
  drawHand(ctx, ragdoll.armR)
}

function drawTorso(ctx: CanvasRenderingContext2D, body: Body) {
  const w = m(limb.torsoW)
  const h = m(limb.torsoH)
  ctx.save()
  ctx.translate(body.position.x, body.position.y)
  ctx.rotate(body.angle)
  roundRect(ctx, -w / 2, -h / 2, w, h, 7)
  ctx.fillStyle = NAVY
  ctx.fill()
  ctx.fillStyle = GOLD
  ctx.fillRect(w / 2 - 5, -h / 2 + 2, 4, h * 0.62)
  ctx.fillStyle = NAVY_DEEP
  ctx.fillRect(-w / 2, h / 2 - h * 0.34, w, h * 0.34)
  ctx.fillStyle = '#f6f1e7'
  ctx.font = `700 ${Math.round(h * 0.26)}px Trebuchet MS, Segoe UI, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('7', -1, -h * 0.08)
  ctx.restore()
}

function drawHead(ctx: CanvasRenderingContext2D, body: Body, balance: number, down: boolean) {
  const r = m(limb.headR)
  ctx.save()
  ctx.translate(body.position.x, body.position.y)
  ctx.rotate(body.angle)
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, Math.PI * 2)
  ctx.fillStyle = SKIN
  ctx.fill()
  ctx.lineWidth = 1.5
  ctx.strokeStyle = SKIN_LINE
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(0, 0, r, Math.PI * 0.85, Math.PI * 1.72)
  ctx.quadraticCurveTo(-r * 0.1, -r * 0.15, -r * 0.05, r * 0.15)
  ctx.fillStyle = HAIR
  ctx.fill()
  ctx.fillStyle = INK
  ctx.beginPath()
  ctx.arc(r * 0.32, -r * 0.02, r * 0.1, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.arc(r * 0.32, -r * 0.02, r * 0.04, 0, Math.PI * 2)
  ctx.fillStyle = '#f7f4ef'
  ctx.fill()
  ctx.strokeStyle = INK
  ctx.lineWidth = 1.4
  ctx.beginPath()
  if (down || balance < 0.35) {
    ctx.arc(r * 0.22, r * 0.32, r * 0.16, 0, Math.PI * 2)
    ctx.stroke()
  } else {
    ctx.moveTo(r * 0.12, r * 0.38)
    ctx.quadraticCurveTo(r * 0.28, r * 0.5, r * 0.42, r * 0.34)
    ctx.stroke()
  }
  ctx.restore()
}

function drawShoe(ctx: CanvasRenderingContext2D, shin: Body, near: boolean) {
  const w = m(limb.shinW)
  const h = m(limb.shinH)
  ctx.save()
  ctx.translate(shin.position.x, shin.position.y)
  ctx.rotate(shin.angle)
  roundRect(ctx, -w * 0.35, h / 2 - m(0.02), m(limb.shoe), m(0.065), 3)
  ctx.fillStyle = near ? SHOE : '#e4e0d8'
  ctx.fill()
  ctx.fillStyle = SOLE
  ctx.fillRect(-w * 0.35, h / 2 + m(0.03), m(limb.shoe), m(0.02))
  ctx.restore()
}

function drawHand(ctx: CanvasRenderingContext2D, arm: Body) {
  const h = m(limb.armH)
  const point = {
    x: arm.position.x - Math.sin(arm.angle) * (h / 2),
    y: arm.position.y + Math.cos(arm.angle) * (h / 2),
  }
  ctx.fillStyle = SKIN
  ctx.beginPath()
  ctx.arc(point.x, point.y, m(0.035), 0, Math.PI * 2)
  ctx.fill()
}

function limbBox(
  ctx: CanvasRenderingContext2D,
  body: Body,
  w: number,
  h: number,
  fill: string,
  stroke: string,
) {
  ctx.save()
  ctx.translate(body.position.x, body.position.y)
  ctx.rotate(body.angle)
  roundRect(ctx, -w / 2, -h / 2, w, h, Math.min(w / 2, 8))
  ctx.fillStyle = fill
  ctx.fill()
  ctx.lineWidth = 1.25
  ctx.strokeStyle = stroke
  ctx.stroke()
  ctx.restore()
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

function roundTop(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.beginPath()
  ctx.moveTo(x, y + h)
  ctx.lineTo(x, y + 6)
  ctx.quadraticCurveTo(x, y, x + 8, y)
  ctx.lineTo(x + w - 8, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + 6)
  ctx.lineTo(x + w, y + h)
  ctx.fill()
}

function drawCloud(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number) {
  ctx.fillStyle = 'rgba(255,255,255,0.72)'
  ctx.beginPath()
  ctx.ellipse(x, y, 34 * scale, 16 * scale, 0, 0, Math.PI * 2)
  ctx.ellipse(x + 24 * scale, y + 4 * scale, 22 * scale, 12 * scale, 0, 0, Math.PI * 2)
  ctx.ellipse(x - 22 * scale, y + 6 * scale, 18 * scale, 11 * scale, 0, 0, Math.PI * 2)
  ctx.fill()
}

function mulberry32(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
