import { AudioBus } from './game/audio.ts'
import { draw } from './game/draw.ts'
import { EMPTY, Input } from './game/input.ts'
import { Meet } from './game/meet.ts'
import { Ui } from './game/ui.ts'
import type { EventId } from './game/events.ts'
import type { Hair } from './game/looks.ts'

const canvasEl = document.querySelector<HTMLCanvasElement>('#view')
const jump = document.querySelector<HTMLButtonElement>('#jump')
const lean = document.querySelector<HTMLButtonElement>('#lean')
const arrowLeft = document.querySelector<HTMLButtonElement>('#arrow-left')
const arrowRight = document.querySelector<HTMLButtonElement>('#arrow-right')
if (!canvasEl || !jump || !lean || !arrowLeft || !arrowRight) {
  throw new Error('Simple Track Game is missing its page structure.')
}
const canvas: HTMLCanvasElement = canvasEl

const context = canvas.getContext('2d')
if (!context) throw new Error('Could not get a canvas context.')
const ctx: CanvasRenderingContext2D = context

const meet = new Meet()
const input = new Input()
input.attach(canvas, jump, arrowLeft, arrowRight, lean)

let current: EventId = 'sprint100'
const ui = new Ui({
  pick: (id) => start(id),
  again: () => start(current),
  menu: () => {
    input.clear()
    meet.start('sprint100', { attract: true })
    ui.showMenu()
  },
  mute: () => {
    audio.unlock()
    ui.setMuted(audio.toggle())
  },
  look: (index: number, hair: Hair | null) => {
    meet.setLook(index, hair)
  },
  camera: (scale: number) => meet.setCameraScale(scale),
  bindings: () => input.setBindings(ui.save.bindings),
})

const audio = new AudioBus(ui.save.muted)
meet.setLook(ui.save.look, ui.save.hair)
meet.setCameraScale(ui.save.cameraScale)
input.setBindings(ui.save.bindings)
input.onZoom = (ratio) => {
  const next = meet.cameraScale * (ratio > 1 ? 1.04 : 0.96)
  meet.setCameraScale(next)
  ui.setCamera(meet.cameraScale, true)
}
meet.start('sprint100', { attract: true })
let padAnnounced = false

function start(id: EventId) {
  current = id
  input.clear()
  audio.unlock()
  meet.start(id)
}

const STEP = 1 / 60
let last = performance.now()
let acc = 0

function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000)
  last = now
  acc += dt

  input.poll(dt)
  const commands = input.takeCommands()
  if (commands.mute) {
    audio.unlock()
    ui.setMuted(audio.toggle())
  }
  if (input.padConnected && !padAnnounced) {
    padAnnounced = true
    ui.showPad(input.padName)
  }
  if (!input.padConnected) padAnnounced = false
  const fresh = input.takeFreshButton()
  if (fresh != null && ui.capturePad(fresh)) input.clear()
  if (commands.menuDown) ui.moveFocus(1)
  if (commands.menuUp) ui.moveFocus(-1)
  if (commands.confirm) ui.activateFocus()

  if (ui.replaying) {
    let left = false
    if (commands.restart) {
      ui.endReplay('restart')
      start(current)
      left = true
    } else if (commands.pause || commands.back) {
      ui.endReplay(commands.pause ? 'escape' : 'back')
      left = true
    } else {
      ui.replayInput(commands)
    }
    if (ui.replaying) {
      ui.tickReplay(dt)
      draw(ctx, meet, window.innerWidth, window.innerHeight, Math.min(2, window.devicePixelRatio || 1))
      ui.sync(meet)
      requestAnimationFrame(frame)
      return
    }
    if (left) {
      draw(ctx, meet, window.innerWidth, window.innerHeight, Math.min(2, window.devicePixelRatio || 1))
      ui.sync(meet)
      requestAnimationFrame(frame)
      return
    }
  }

  if (commands.pause && !ui.paused && meet.phase !== 'menu') {
    ui.togglePause()
  } else if (commands.back && ui.paused) {
    ui.resume()
  } else if (commands.back && meet.phase !== 'menu') {
    input.clear()
    meet.start('sprint100', { attract: true })
    ui.showMenu()
  } else if (commands.restart && meet.phase !== 'menu' && !ui.paused) {
    start(current)
  }

  if (ui.paused) {
    draw(ctx, meet, window.innerWidth, window.innerHeight, Math.min(2, window.devicePixelRatio || 1))
    requestAnimationFrame(frame)
    return
  }

  resize()
  const listening = meet.phase === 'set' || meet.phase === 'race' || meet.phase === 'flight'
  if (!listening) input.clear()

  let steps = 0
  while (acc >= STEP && steps < 3) {
    const intent = listening ? input.consume() : EMPTY
    meet.update(STEP, intent)
    acc -= STEP
    steps += 1
  }
  if (acc > STEP) acc = 0

  for (const sound of meet.consumeSounds()) audio.play(sound)
  draw(ctx, meet, window.innerWidth, window.innerHeight, Math.min(2, window.devicePixelRatio || 1))
  ui.sync(meet)
  requestAnimationFrame(frame)
}

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const w = window.innerWidth
  const h = window.innerHeight
  const width = Math.floor(w * dpr)
  const height = Math.floor(h * dpr)
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }
  meet.layout(w, h)
}

window.addEventListener('pointerdown', () => audio.unlock(), { passive: true })
window.addEventListener('keydown', () => audio.unlock())

requestAnimationFrame(frame)
