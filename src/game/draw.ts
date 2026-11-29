import type { Body } from 'matter-js'
import type { Look } from './looks.ts'
import { m, pxToM } from './math.ts'
import { pose } from './track.ts'
import type { Meet } from './meet.ts'
import type { Hurdle, Runner } from './runner.ts'
import { limb, tune } from './tune.ts'

type Speck = { x: number; y: number; skin: string; shirt: string; hair: string; h: number }

const SHIRTS = ['#1e4d86', '#b4232c', '#f2c14e', '#1f7a4d', '#f7f4ef', '#e36a2c', '#6d4bd0', '#1b1e27', '#3aa0d8']
const SKINS = ['#f3d0b5', '#e7b08a', '#c68642', '#8d5524', '#5c3317', '#d9a07a']
const HAIRS = ['#1a120e', '#4a3428', '#d8b15a', '#2a211c', '#6b3a2a']

const CROWD: Speck[] = []
const rand = mulberry32(19)
for (let row = 0; row < 6; row++) {
  const seats = 28
  for (let i = 0; i < seats; i++) {
    if (i % 9 === 8) continue
    CROWD.push({
      x: (i + 0.5) / seats + (rand() - 0.5) * 0.012,
      y: row,
      skin: SKINS[Math.floor(rand() * SKINS.length)] ?? '#e7b08a',
      shirt: SHIRTS[Math.floor(rand() * SHIRTS.length)] ?? '#1e4d86',
      hair: HAIRS[Math.floor(rand() * HAIRS.length)] ?? '#1a120e',
      h: 0.72 + rand() * 0.28,
    })
  }
}

let crowdTile: HTMLCanvasElement | null = null

export function draw(ctx: CanvasRenderingContext2D, meet: Meet, cssW: number, cssH: number, dpr: number) {
  drawSky(ctx, cssW, cssH, dpr, meet.camX, meet.zoom)
  ctx.setTransform(dpr * meet.zoom, 0, 0, dpr * meet.zoom, 0, 0)
  ctx.translate(-meet.camX, -meet.camY)
  drawWorld(ctx, meet)
  for (const runner of meet.painters) drawRunner(ctx, runner, meet)
  drawScoreboard(ctx, meet)
  if (meet.flash > 0 && meet.phase !== 'menu') {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.fillStyle = `rgba(255, 250, 240, ${meet.flash * 0.55})`
    ctx.fillRect(0, 0, cssW, cssH)
  }
}

function drawSky(ctx: CanvasRenderingContext2D, w: number, h: number, dpr: number, camX: number, zoom: number) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  const sky = ctx.createLinearGradient(0, 0, 0, h)
  sky.addColorStop(0, '#6eb0e0')
  sky.addColorStop(0.42, '#d7f0fb')
  sky.addColorStop(1, '#f6e2c4')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = '#ffe7b0'
  ctx.beginPath()
  ctx.arc(w * 0.82, h * 0.12, Math.max(22, Math.min(58, w * 0.035)), 0, Math.PI * 2)
  ctx.fill()
  const cloudShift = (camX * zoom * 0.04) % (w + 280)
  drawCloud(ctx, 90 - cloudShift, h * 0.1, 1)
  drawCloud(ctx, w * 0.46 - cloudShift * 0.7, h * 0.16, 0.8)
  drawCloud(ctx, w * 0.72 - cloudShift * 0.35, h * 0.08, 0.9)
}

function drawWorld(ctx: CanvasRenderingContext2D, meet: Meet) {
  const span = laneSpan(meet)
  const x0 = meet.camX - m(1)
  const x1 = meet.camX + meet.viewW + m(1)
  const standBot = meet.camY + meet.viewH * 0.4
  const standTop = standBot - m(1.65)
  const trackTop = Math.min(span.top, span.bottom - m(1.15)) - m(0.04)
  drawStands(ctx, x0, x1, standTop, standBot)
  drawFlags(ctx, meet, standBot)

  ctx.fillStyle = '#3f8f45'
  ctx.fillRect(x0, standBot, x1 - x0, Math.max(0, trackTop - standBot))
  ctx.fillStyle = '#67b85a'
  ctx.fillRect(x0, standBot + m(0.08), x1 - x0, m(0.07))
  const lanes = meet.painters
  drawCurvedTrack(ctx, meet, lanes)
  if (meet.event.kind === 'distance') drawPit(ctx, meet)
  drawMarks(ctx, meet, span.bottom)
  if (meet.event.kind === 'time') {
    for (const runner of lanes) {
      if (meet.finishX > x0 && meet.finishX < x1) drawFinishPost(ctx, meet.finishX, runner.groundY, runner.lane === 0)
    }
  }
  for (const runner of lanes) {
    for (const hurdle of runner.hurdles) {
      const traveled = meet.traveled + pxToM(hurdle.x - meet.player.x)
      const spot = project(meet, traveled, runner.groundY)
      if (spot.x < x0 - m(2) || spot.x > x1 + m(2)) continue
      ctx.save()
      ctx.translate(spot.x - hurdle.x, spot.y - runner.groundY)
      drawHurdle(ctx, hurdle, runner.groundY, runner.scale)
      ctx.restore()
    }
  }

  if (meet.originX > x0 && meet.originX < x1) {
    ctx.fillStyle = '#f7f4ef'
    ctx.fillRect(meet.originX - 3, span.bottom - m(0.05), 5, m(0.7))
  }

  drawPhotographer(ctx, meet.originX + m(16), standBot)
  drawPhotographer(ctx, meet.originX + m(62), standBot)
}

function project(meet: Meet, traveled: number, groundY: number) {
  const along = traveled - meet.traveled
  const shape = meet.event.shape
  const here = pose(shape, 0, meet.traveled).heading
  const ahead = pose(shape, 0, meet.traveled + 8).heading
  let turn = ahead - here
  while (turn > Math.PI) turn -= Math.PI * 2
  while (turn < -Math.PI) turn += Math.PI * 2
  const curvature = turn / 8
  const lateral = 0.5 * curvature * along * along
  return {
    x: meet.player.x + m(along),
    y: groundY + m(lateral),
  }
}

function drawCurvedTrack(ctx: CanvasRenderingContext2D, meet: Meet, lanes: Runner[]) {
  const cam = meet.traveled
  const samples: number[] = []
  for (let d = -8; d <= 16; d += 1) samples.push(cam + d)
  const near = lanes[lanes.length - 1]
  const far = lanes[0]
  if (!near || !far) return
  ctx.beginPath()
  samples.forEach((d, i) => {
    const p = project(meet, d, far.groundY - m(0.2))
    if (i === 0) ctx.moveTo(p.x, p.y)
    else ctx.lineTo(p.x, p.y)
  })
  for (let i = samples.length - 1; i >= 0; i--) {
    const d = samples[i] ?? cam
    const p = project(meet, d, near.groundY + m(1.05))
    ctx.lineTo(p.x, p.y)
  }
  ctx.closePath()
  const track = ctx.createLinearGradient(0, far.groundY, 0, near.groundY + m(1))
  track.addColorStop(0, '#ef7a45')
  track.addColorStop(0.45, '#e25b2a')
  track.addColorStop(1, '#c44722')
  ctx.fillStyle = track
  ctx.fill()

  ctx.strokeStyle = 'rgba(255,255,255,0.92)'
  ctx.lineWidth = 3
  for (const runner of lanes) {
    for (const offset of [0, m(0.34)]) {
      ctx.beginPath()
      samples.forEach((d, i) => {
        const p = project(meet, d, runner.groundY + offset)
        if (i === 0) ctx.moveTo(p.x, p.y)
        else ctx.lineTo(p.x, p.y)
      })
      ctx.stroke()
    }
  }
}

function drawStands(ctx: CanvasRenderingContext2D, x0: number, x1: number, top: number, bot: number) {
  ctx.fillStyle = '#8b939e'
  ctx.fillRect(x0, top, x1 - x0, bot - top)
  const rows = 6
  const rowH = (bot - top) / rows
  for (let row = 0; row < rows; row++) {
    ctx.fillStyle = row % 2 === 0 ? '#9aa3ae' : '#7f8894'
    ctx.fillRect(x0, top + row * rowH, x1 - x0, rowH - 2)
    ctx.fillStyle = '#6c7580'
    ctx.fillRect(x0, top + (row + 1) * rowH - 3, x1 - x0, 3)
  }
  const tile = crowdCanvas()
  const tileW = m(4.6)
  const start = Math.floor(x0 / tileW) * tileW
  for (let x = start; x < x1; x += tileW) {
    ctx.drawImage(tile, x, top + 4, tileW, bot - top - 8)
  }
  ctx.fillStyle = '#d5dbe2'
  ctx.fillRect(x0, bot - 5, x1 - x0, 6)
  ctx.fillStyle = '#5e6772'
  ctx.fillRect(x0, bot, x1 - x0, m(0.12))
}

function crowdCanvas() {
  if (crowdTile) return crowdTile
  const canvas = document.createElement('canvas')
  canvas.width = 420
  canvas.height = 168
  const g = canvas.getContext('2d')
  if (!g) return canvas
  for (const person of CROWD) {
    const rowH = canvas.height / 6
    const y = person.y * rowH + 2
    const x = person.x * canvas.width
    const bodyH = rowH * 0.62 * person.h
    const bodyW = 11
    g.fillStyle = '#6a7380'
    g.fillRect(x - bodyW * 0.7, y + rowH * 0.72, bodyW * 1.4, 3)
    g.fillStyle = person.shirt
    roundRect(g, x - bodyW / 2, y + rowH * 0.38, bodyW, bodyH * 0.62, 3)
    g.fill()
    g.fillStyle = person.skin
    g.beginPath()
    g.arc(x, y + rowH * 0.3, 5.2, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = person.hair
    g.beginPath()
    g.arc(x, y + rowH * 0.26, 5.2, Math.PI, Math.PI * 2)
    g.fill()
    g.fillRect(x - 5.2, y + rowH * 0.24, 10.4, 3)
  }
  crowdTile = canvas
  return canvas
}

function drawFlags(ctx: CanvasRenderingContext2D, meet: Meet, y: number) {
  const designs = ['bands', 'circle', 'diag', 'bars'] as const
  const colors: Array<[string, string]> = [
    ['#1e4d86', '#f2c14e'],
    ['#b4232c', '#f7f4ef'],
    ['#1f7a4d', '#f4f1ea'],
    ['#6d4bd0', '#f2c14e'],
  ]
  const x0 = meet.camX - m(2)
  const x1 = meet.camX + meet.viewW + m(2)
  const step = m(16)
  let index = 0
  for (let x = meet.originX - m(8); x < meet.originX + m(meet.event.distance + 30); x += step) {
    const design = designs[index % designs.length] ?? 'bands'
    const pair = colors[index % colors.length] ?? ['#1e4d86', '#f2c14e']
    index += 1
    if (x < x0 || x > x1) continue
    drawFlag(ctx, x, y, pair[0], pair[1], design)
  }
}

function drawFlag(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  a: string,
  b: string,
  kind: 'bands' | 'circle' | 'diag' | 'bars',
) {
  ctx.fillStyle = '#d7dde4'
  ctx.fillRect(x, y - m(1.15), 3, m(1.15))
  const w = m(1.05)
  const h = m(0.62)
  const top = y - m(1.12)
  ctx.fillStyle = a
  ctx.fillRect(x + 3, top, w, h)
  if (kind === 'bands') {
    ctx.fillStyle = b
    ctx.fillRect(x + 3, top + h * 0.33, w, h * 0.18)
    ctx.fillRect(x + 3, top + h * 0.66, w, h * 0.18)
  } else if (kind === 'circle') {
    ctx.fillStyle = b
    ctx.beginPath()
    ctx.arc(x + 3 + w * 0.48, top + h * 0.5, h * 0.22, 0, Math.PI * 2)
    ctx.fill()
  } else if (kind === 'diag') {
    ctx.fillStyle = b
    ctx.beginPath()
    ctx.moveTo(x + 3, top)
    ctx.lineTo(x + 3 + w * 0.45, top)
    ctx.lineTo(x + 3, top + h)
    ctx.fill()
  } else {
    ctx.fillStyle = b
    ctx.fillRect(x + 3 + w * 0.2, top, w * 0.16, h)
    ctx.fillRect(x + 3 + w * 0.55, top, w * 0.16, h)
  }
}

function drawMarks(ctx: CanvasRenderingContext2D, meet: Meet, ground: number) {
  const length = meet.event.kind === 'time' ? meet.event.distance : tune.runway
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let meter = 20; meter < length; meter += 20) {
    const x = meet.originX + m(meter)
    const w = m(0.92)
    const h = m(0.42)
    const y = ground + m(0.28)
    ctx.fillStyle = '#f7f4ef'
    roundRect(ctx, x - w / 2, y, w, h, 6)
    ctx.fill()
    ctx.fillStyle = '#1c2430'
    ctx.font = `800 ${Math.round(m(0.22))}px Trebuchet MS, Segoe UI, sans-serif`
    ctx.fillText(`${meter}m`, x, y + h * 0.52)
  }
}

function drawPit(ctx: CanvasRenderingContext2D, meet: Meet) {
  const ground = meet.groundY
  const board = meet.boardX
  ctx.fillStyle = '#e7d3a1'
  ctx.fillRect(board, ground - m(0.08), m(tune.pitLength), m(0.62))
  ctx.fillStyle = 'rgba(176, 140, 78, 0.45)'
  for (let i = 0; i < 16; i++) ctx.fillRect(board + m(0.4 + i * 0.7), ground + 8 + (i % 3) * 6, 10, 3)
  ctx.fillStyle = '#f7f4ef'
  ctx.fillRect(board - m(0.16), ground - m(0.12), m(0.16), m(0.55))
  ctx.fillStyle = '#c1121f'
  ctx.fillRect(board - 3, ground - m(0.16), 5, m(0.7))
}

function drawFinishPost(ctx: CanvasRenderingContext2D, x: number, ground: number, main: boolean) {
  ctx.fillStyle = '#f7f4ef'
  ctx.fillRect(x - 2, ground - m(main ? 2.15 : 1.35), 4, m(main ? 2.15 : 1.35))
  if (!main) return
  ctx.fillStyle = '#163864'
  ctx.fillRect(x - m(0.55), ground - m(2.25), m(1.2), m(0.32))
  ctx.fillStyle = '#f6f1e7'
  ctx.font = `800 ${Math.round(m(0.16))}px Trebuchet MS, Segoe UI, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('FINISH', x + m(0.05), ground - m(2.09))
}

function drawHurdle(ctx: CanvasRenderingContext2D, hurdle: Hurdle, ground: number, scale: number) {
  const height = m(hurdle.height) * scale
  ctx.save()
  ctx.translate(hurdle.x, ground)
  ctx.rotate(hurdle.angle)
  ctx.fillStyle = '#f7f4ef'
  ctx.fillRect(-m(0.045), -height, m(0.05), height)
  ctx.fillRect(m(0.12), -height, m(0.05), height)
  ctx.fillStyle = '#1e4d86'
  ctx.fillRect(-m(0.16), -8, m(0.08), 8)
  ctx.fillRect(m(0.1), -8, m(0.08), 8)
  ctx.fillStyle = '#f4f1ea'
  ctx.beginPath()
  ctx.moveTo(-m(0.18), -height)
  ctx.lineTo(m(0.32), -height)
  ctx.lineTo(m(0.4), -height + m(0.07))
  ctx.lineTo(-m(0.1), -height + m(0.07))
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#1e4d86'
  ctx.fillRect(-m(0.14), -height + m(0.02), m(0.46), m(0.025))
  ctx.restore()
}

function drawRunner(ctx: CanvasRenderingContext2D, runner: Runner, meet: Meet) {
  const ragdoll = runner.ragdoll
  const look = runner.look
  ctx.save()
  ctx.translate(runner.x, runner.groundY)
  ctx.scale(runner.scale, runner.scale)
  ctx.translate(-runner.x, -runner.groundY)

  const lift = Math.max(0, runner.groundY - Math.max(ragdoll.shinL.bounds.max.y, ragdoll.shinR.bounds.max.y))
  ctx.fillStyle = `rgba(70, 32, 16, ${Math.max(0.14, 0.32 - lift / 280)})`
  ctx.beginPath()
  ctx.ellipse(ragdoll.torso.position.x, runner.groundY + 3, m(0.28) + lift * 0.02, m(0.06), 0, 0, Math.PI * 2)
  ctx.fill()

  drawArm(ctx, ragdoll.armL, look)
  drawLeg(ctx, ragdoll.thighL, ragdoll.shinL, look, false)
  drawTorso(ctx, ragdoll.torso, look, runner.lane + 1)
  drawHead(ctx, ragdoll.head, look, runner.balance, runner.down)
  drawLeg(ctx, ragdoll.thighR, ragdoll.shinR, look, true)
  drawArm(ctx, ragdoll.armR, look)
  ctx.restore()

  if (meet.phase === 'menu' || runner.lane === 0) return
  const head = ragdoll.head.position
  ctx.fillStyle = 'rgba(20, 16, 12, 0.78)'
  ctx.font = `700 ${Math.round(m(0.2))}px Trebuchet MS, Segoe UI, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'bottom'
  ctx.fillText(runner.name, head.x, head.y - m(0.28))
}

function drawLeg(ctx: CanvasRenderingContext2D, thigh: Body, shin: Body, look: Look, near: boolean) {
  const tw = m(limb.thighW) * 0.92
  const th = m(limb.thighH)
  ctx.save()
  ctx.translate(thigh.position.x, thigh.position.y)
  ctx.rotate(thigh.angle)
  roundRect(ctx, -tw / 2, -th / 2, tw, th * 0.5, 7)
  ctx.fillStyle = near ? look.shorts : shade(look.shorts, -18)
  ctx.fill()
  roundRect(ctx, -tw / 2, -th * 0.02, tw * 0.86, th * 0.52, 8)
  ctx.fillStyle = near ? look.skin : shade(look.skin, -12)
  ctx.fill()
  ctx.restore()

  const sw = m(limb.shinW) * 0.9
  const sh = m(limb.shinH)
  ctx.save()
  ctx.translate(shin.position.x, shin.position.y)
  ctx.rotate(shin.angle)
  roundRect(ctx, -sw / 2, -sh / 2, sw, sh, 7)
  ctx.fillStyle = near ? look.skin : shade(look.skin, -14)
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
  roundRect(ctx, -w / 2, -h / 2, w, h, w / 2)
  ctx.fillStyle = look.skin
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
  ctx.fillStyle = look.singlet
  ctx.fill()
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

function drawScoreboard(ctx: CanvasRenderingContext2D, meet: Meet) {
  if (meet.phase === 'menu') return
  const x = meet.camX + meet.viewW * 0.78
  const y = meet.camY + meet.viewH * 0.43
  ctx.fillStyle = '#12161c'
  roundRect(ctx, x, y, m(1.7), m(0.62), 6)
  ctx.fill()
  ctx.fillStyle = '#1ee07a'
  ctx.font = `700 ${Math.round(m(0.32))}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const time = meet.event.kind === 'distance' && meet.phase === 'done' ? meet.jumpDistance : meet.raceTime
  const text = meet.event.kind === 'distance' && (meet.phase === 'finishing' || meet.phase === 'done') && !meet.fouled && !meet.noMark
    ? time.toFixed(2)
    : meet.raceTime.toFixed(2)
  ctx.fillText(text, x + m(0.85), y + m(0.32))
}

function drawPhotographer(ctx: CanvasRenderingContext2D, x: number, ground: number) {
  ctx.fillStyle = '#5c6770'
  ctx.fillRect(x - 2, ground - m(0.72), 3, m(0.72))
  ctx.fillRect(x + m(0.28), ground - m(0.72), 3, m(0.72))
  ctx.fillRect(x - m(0.08), ground - m(0.78), m(0.42), 4)
  ctx.fillStyle = '#c68642'
  ctx.beginPath()
  ctx.arc(x + m(0.08), ground - m(1.28), m(0.09), 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#1e4d86'
  ctx.fillRect(x - m(0.08), ground - m(1.16), m(0.22), m(0.32))
  ctx.fillStyle = '#1c2430'
  ctx.fillRect(x + m(0.1), ground - m(1.05), m(0.16), m(0.1))
  ctx.fillStyle = '#9ad7ff'
  ctx.fillRect(x + m(0.2), ground - m(1.03), m(0.05), m(0.06))
}

function laneSpan(meet: Meet) {
  let top = meet.groundY
  let bottom = meet.groundY
  for (const runner of meet.painters) {
    top = Math.min(top, runner.groundY)
    bottom = Math.max(bottom, runner.groundY)
  }
  return { top, bottom }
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

function drawCloud(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number) {
  ctx.fillStyle = 'rgba(255,255,255,0.78)'
  ctx.beginPath()
  ctx.ellipse(x, y, 36 * scale, 16 * scale, 0, 0, Math.PI * 2)
  ctx.ellipse(x + 26 * scale, y + 4 * scale, 22 * scale, 12 * scale, 0, 0, Math.PI * 2)
  ctx.ellipse(x - 24 * scale, y + 6 * scale, 18 * scale, 11 * scale, 0, 0, Math.PI * 2)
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
