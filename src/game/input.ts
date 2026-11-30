import {
  actionForKey,
  actionsForPad,
  type Action,
  type Bindings,
  DEFAULT_BINDINGS,
} from './bindings.ts'

export type Side = 'left' | 'right'

export type Intent = {
  stride: Side | null
  jump: boolean
  lean: boolean
  /** Hand the baton to the next runner. */
  pass: boolean
  /** How long that foot has been held, in seconds. 0 means it is up. */
  holdLeft: number
  holdRight: number
}

const EMPTY: Intent = { stride: null, jump: false, lean: false, pass: false, holdLeft: 0, holdRight: 0 }

export type Commands = {
  pause: boolean
  restart: boolean
  mute: boolean
  confirm: boolean
  back: boolean
  menuUp: boolean
  menuDown: boolean
  replayPrev: boolean
  replayNext: boolean
  replaySpeed: boolean
}

/**
 * Arrow keys, A/D, on-screen feet, and the two halves of the screen all stride.
 * A gamepad uses the same actions. Holding a foot past a short tap is reported
 * separately so the runner can lean and lose speed.
 */
export class Input {
  bindings: Bindings = DEFAULT_BINDINGS
  padConnected = false
  padName = ''
  private freshButton: number | null = null
  private queue: Intent[] = []
  private jump = false
  private pass = false
  private leanEdge = false
  private leanHeld = false
  private commands: Commands = emptyCommands()
  private bound = false
  private holdLeft = 0
  private holdRight = 0
  private leftDown = false
  private rightDown = false
  private prevPad: boolean[] = []
  private pointers = new Map<number, { x: number; y: number }>()
  private pinchDistance = 0
  onZoom: ((scale: number) => void) | null = null

  attach(
    canvas: HTMLCanvasElement,
    jumpButton: HTMLButtonElement,
    leftArrow: HTMLButtonElement,
    rightArrow: HTMLButtonElement,
    leanButton: HTMLButtonElement,
  ) {
    if (this.bound) return
    this.bound = true

    window.addEventListener('keydown', (event) => {
      if (event.repeat) return
      const action = actionForKey(event.code, this.bindings)
      if (!action) return
      if (isGameAction(action)) event.preventDefault()
      this.press(action)
    })

    window.addEventListener('keyup', (event) => {
      const action = actionForKey(event.code, this.bindings)
      if (action === 'left') this.leftDown = false
      if (action === 'right') this.rightDown = false
      if (action === 'lean') this.leanHeld = false
    })

    const foot = (side: Side) => {
      const down = (event: PointerEvent) => {
        if (event.button !== 0) return
        event.preventDefault()
        event.stopPropagation()
        this.press(side)
        if (side === 'left') this.leftDown = true
        else this.rightDown = true
      }
      const up = () => {
        if (side === 'left') this.leftDown = false
        else this.rightDown = false
      }
      return { down, up }
    }
    const left = foot('left')
    const right = foot('right')
    leftArrow.addEventListener('pointerdown', left.down)
    leftArrow.addEventListener('pointerup', left.up)
    leftArrow.addEventListener('pointercancel', left.up)
    rightArrow.addEventListener('pointerdown', right.down)
    rightArrow.addEventListener('pointerup', right.up)
    rightArrow.addEventListener('pointercancel', right.up)

    canvas.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return
      this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
      if (this.pointers.size >= 2) {
        this.pinchDistance = this.span()
        return
      }
      const rect = canvas.getBoundingClientRect()
      const x = event.clientX - rect.left
      this.press(x < rect.width * 0.5 ? 'left' : 'right')
    })
    canvas.addEventListener('pointermove', (event) => {
      if (!this.pointers.has(event.pointerId)) return
      this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
      if (this.pointers.size < 2 || this.pinchDistance <= 0) return
      const next = this.span()
      const ratio = next / this.pinchDistance
      if (Math.abs(ratio - 1) > 0.02) {
        this.onZoom?.(ratio)
        this.pinchDistance = next
      }
    })
    const forget = (event: PointerEvent) => {
      this.pointers.delete(event.pointerId)
      if (this.pointers.size < 2) this.pinchDistance = 0
    }
    canvas.addEventListener('pointerup', forget)
    canvas.addEventListener('pointercancel', forget)
    canvas.addEventListener('contextmenu', (event) => event.preventDefault())

    jumpButton.addEventListener('pointerdown', (event) => {
      event.preventDefault()
      event.stopPropagation()
      this.press('jump')
    })
    leanButton.addEventListener('pointerdown', (event) => {
      event.preventDefault()
      event.stopPropagation()
      this.press('lean')
      this.leanHeld = true
    })
    leanButton.addEventListener('pointerup', () => {
      this.leanHeld = false
    })
    leanButton.addEventListener('pointercancel', () => {
      this.leanHeld = false
    })

    window.addEventListener('gamepadconnected', (event) => {
      this.padConnected = true
      this.padName = event.gamepad.id
    })
    window.addEventListener('gamepaddisconnected', () => {
      const pads = navigator.getGamepads?.() ?? []
      this.padConnected = pads.some((pad) => pad != null)
      if (!this.padConnected) this.padName = ''
    })
  }

  setBindings(bindings: Bindings) {
    this.bindings = bindings
  }

  press(action: Action) {
    if (action === 'left' || action === 'right') {
      this.queue.push({ stride: action, jump: false, lean: false, pass: false, holdLeft: 0, holdRight: 0 })
      if (action === 'left') this.leftDown = true
      else this.rightDown = true
    } else if (action === 'jump') this.jump = true
    else if (action === 'pass') this.pass = true
    else if (action === 'lean') {
      this.leanEdge = true
      this.leanHeld = true
    } else if (action === 'pause') this.commands.pause = true
    else if (action === 'restart') this.commands.restart = true
    else if (action === 'mute') this.commands.mute = true
    else if (action === 'confirm') this.commands.confirm = true
    else if (action === 'back') this.commands.back = true
    else if (action === 'replayPrev') this.commands.replayPrev = true
    else if (action === 'replayNext') this.commands.replayNext = true
    else if (action === 'replaySpeed') this.commands.replaySpeed = true
    if (this.queue.length > 4) this.queue.splice(0, this.queue.length - 4)
  }

  /** Advance holds and read the gamepad. Call once per frame before consume. */
  poll(dt: number) {
    this.holdLeft = this.leftDown ? this.holdLeft + dt : 0
    this.holdRight = this.rightDown ? this.holdRight + dt : 0
    this.readPad()
  }

  consume(): Intent {
    const next = this.queue.shift() ?? { stride: null, jump: false, lean: false, pass: false, holdLeft: 0, holdRight: 0 }
    if (this.jump) {
      next.jump = true
      this.jump = false
    }
    if (this.pass) {
      next.pass = true
      this.pass = false
    }
    if (this.leanEdge) {
      next.lean = true
      this.leanEdge = false
    }
    next.holdLeft = this.holdLeft
    next.holdRight = this.holdRight
    if (this.leanHeld) next.lean = true
    return next
  }

  clear() {
    this.queue.length = 0
    this.jump = false
    this.pass = false
    this.leanEdge = false
  }

  takeFreshButton() {
    const index = this.freshButton
    this.freshButton = null
    return index
  }

  takeCommands(): Commands {
    const commands = this.commands
    this.commands = emptyCommands()
    return commands
  }

  private readPad() {
    const pads = navigator.getGamepads?.()
    if (!pads) return
    let pad: Gamepad | null = null
    for (const candidate of pads) {
      if (candidate) pad = candidate
    }
    if (!pad) return
    this.padConnected = true
    if (!this.padName) this.padName = pad.id
    pad.buttons.forEach((button, index) => {
      const down = button.pressed || button.value > 0.55
      const was = this.prevPad[index] === true
      if (down && !was) {
        this.freshButton = index
        if (index === 12) this.commands.menuUp = true
        if (index === 13) this.commands.menuDown = true
        for (const action of actionsForPad(index, this.bindings)) this.press(action)
      }
      if (!down && was) {
        for (const action of actionsForPad(index, this.bindings)) {
          if (action === 'left') this.leftDown = false
          if (action === 'right') this.rightDown = false
          if (action === 'lean') this.leanHeld = false
        }
      }
      this.prevPad[index] = down
    })
  }

  private span() {
    const points = [...this.pointers.values()]
    if (points.length < 2) return 0
    const a = points[0]
    const b = points[1]
    if (!a || !b) return 0
    return Math.hypot(a.x - b.x, a.y - b.y)
  }
}

function emptyCommands(): Commands {
  return {
    pause: false,
    restart: false,
    mute: false,
    confirm: false,
    back: false,
    menuUp: false,
    menuDown: false,
    replayPrev: false,
    replayNext: false,
    replaySpeed: false,
  }
}

function isGameAction(action: Action) {
  return (
    action === 'left' ||
    action === 'right' ||
    action === 'jump' ||
    action === 'lean' ||
    action === 'pass' ||
    action === 'pause' ||
    action === 'replayPrev' ||
    action === 'replayNext' ||
    action === 'replaySpeed'
  )
}

export { EMPTY }
