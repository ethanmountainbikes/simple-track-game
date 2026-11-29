export type Side = 'left' | 'right'

export type Intent = {
  stride: Side | null
  jump: boolean
}

const EMPTY: Intent = { stride: null, jump: false }

/**
 * Arrow keys are the controls. Left and right stride, up jumps.
 * A/D, the on-screen arrows, and tapping either half of the screen do the same stride.
 */
export class Input {
  private queue: Intent[] = []
  private jump = false
  private back = false
  private restart = false
  private mute = false
  private bound = false

  attach(
    canvas: HTMLCanvasElement,
    jumpButton: HTMLButtonElement,
    leftArrow: HTMLButtonElement,
    rightArrow: HTMLButtonElement,
  ) {
    if (this.bound) return
    this.bound = true

    window.addEventListener('keydown', (event) => {
      if (event.repeat) return
      const key = event.key
      if (key === 'ArrowLeft' || key === 'a' || key === 'A') {
        event.preventDefault()
        this.queue.push({ stride: 'left', jump: false })
      } else if (key === 'ArrowRight' || key === 'd' || key === 'D') {
        event.preventDefault()
        this.queue.push({ stride: 'right', jump: false })
      } else if (key === 'ArrowUp' || key === ' ' || key === 'w' || key === 'W') {
        event.preventDefault()
        this.jump = true
      } else if (key === 'Escape') {
        this.back = true
      } else if (key === 'r' || key === 'R') {
        this.restart = true
      } else if (key === 'm' || key === 'M') {
        this.mute = true
      }
      if (this.queue.length > 4) this.queue.splice(0, this.queue.length - 4)
    })

    const stride = (side: Side) => (event: PointerEvent) => {
      if (event.button !== 0) return
      event.preventDefault()
      event.stopPropagation()
      this.queue.push({ stride: side, jump: false })
    }
    leftArrow.addEventListener('pointerdown', stride('left'))
    rightArrow.addEventListener('pointerdown', stride('right'))

    canvas.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return
      const rect = canvas.getBoundingClientRect()
      const x = event.clientX - rect.left
      this.queue.push({ stride: x < rect.width * 0.5 ? 'left' : 'right', jump: false })
    })

    canvas.addEventListener('contextmenu', (event) => event.preventDefault())

    jumpButton.addEventListener('pointerdown', (event) => {
      event.preventDefault()
      event.stopPropagation()
      this.jump = true
    })
  }

  consume(): Intent {
    const next = this.queue.shift() ?? { stride: null, jump: false }
    if (this.jump) {
      next.jump = true
      this.jump = false
    }
    return next
  }

  clear() {
    this.queue.length = 0
    this.jump = false
  }

  takeCommands() {
    const commands = { back: this.back, restart: this.restart, mute: this.mute }
    this.back = false
    this.restart = false
    this.mute = false
    return commands
  }
}

export { EMPTY }
