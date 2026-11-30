export type Action =
  | 'left'
  | 'right'
  | 'jump'
  | 'lean'
  | 'pass'
  | 'pause'
  | 'restart'
  | 'confirm'
  | 'back'
  | 'mute'
  | 'replayPrev'
  | 'replayNext'
  | 'replaySpeed'

export type PadControl =
  | { kind: 'button'; index: number; alt?: number }
  | { kind: 'axis'; index: number; sign: 1 | -1 }

export type Bindings = {
  keys: Record<Action, string>
  pad: Record<Action, PadControl>
}

export const ACTIONS: readonly Action[] = [
  'left',
  'right',
  'jump',
  'lean',
  'pass',
  'pause',
  'restart',
  'confirm',
  'back',
  'mute',
  'replayPrev',
  'replayNext',
  'replaySpeed',
]

export const ACTION_LABEL: Record<Action, string> = {
  left: 'Left foot',
  right: 'Right foot',
  jump: 'Jump',
  lean: 'Lean',
  pass: 'Pass baton',
  pause: 'Pause',
  restart: 'Restart',
  confirm: 'Confirm',
  back: 'Back',
  mute: 'Mute',
  replayPrev: 'Replay previous',
  replayNext: 'Replay next',
  replaySpeed: 'Replay speed',
}

/** Standard gamepad mapping: shoulders are the two feet, A jumps, B leans. */
export const DEFAULT_BINDINGS: Bindings = {
  keys: {
    left: 'ArrowLeft',
    right: 'ArrowRight',
    jump: 'ArrowUp',
    lean: 'ArrowDown',
    pass: 'KeyE',
    pause: 'Escape',
    restart: 'KeyR',
    confirm: 'Enter',
    back: 'Backspace',
    mute: 'KeyM',
    replayPrev: 'Comma',
    replayNext: 'Period',
    replaySpeed: 'KeyF',
  },
  pad: {
    left: { kind: 'button', index: 4, alt: 14 },
    right: { kind: 'button', index: 5, alt: 15 },
    jump: { kind: 'button', index: 0 },
    lean: { kind: 'button', index: 1 },
    pass: { kind: 'button', index: 7 },
    pause: { kind: 'button', index: 9 },
    restart: { kind: 'button', index: 3 },
    confirm: { kind: 'button', index: 0 },
    back: { kind: 'button', index: 1 },
    mute: { kind: 'button', index: 2 },
    replayPrev: { kind: 'button', index: 6 },
    replayNext: { kind: 'button', index: 10 },
    replaySpeed: { kind: 'button', index: 11 },
  },
}

const BUTTON_NAMES = [
  'A / Cross',
  'B / Circle',
  'X / Square',
  'Y / Triangle',
  'LB / L1',
  'RB / R1',
  'LT / L2',
  'RT / R2',
  'Back / Share',
  'Start / Options',
  'L stick',
  'R stick',
  'D-pad up',
  'D-pad down',
  'D-pad left',
  'D-pad right',
]

export function cloneBindings(source: Bindings = DEFAULT_BINDINGS): Bindings {
  return {
    keys: { ...source.keys },
    pad: { ...source.pad },
  }
}

export function actionForKey(code: string, bindings: Bindings): Action | null {
  for (const action of ACTIONS) {
    if (bindings.keys[action] === code) return action
  }
  if (!Object.values(bindings.keys).includes(code)) {
    if (code === 'KeyA') return 'left'
    if (code === 'KeyD') return 'right'
    if (code === 'Space') return 'jump'
    if (code === 'KeyS') return 'lean'
    if (code === 'KeyW') return 'jump'
  }
  return null
}

export function actionsForPad(index: number, bindings: Bindings): Action[] {
  const found: Action[] = []
  for (const action of ACTIONS) {
    const control = bindings.pad[action]
    if (control.kind === 'button' && (control.index === index || control.alt === index)) found.push(action)
  }
  return found
}

export function actionForPad(index: number, bindings: Bindings): Action | null {
  return actionsForPad(index, bindings)[0] ?? null
}

export function padLabel(control: PadControl) {
  if (control.kind === 'axis') return control.sign < 0 ? `Axis ${control.index} −` : `Axis ${control.index} +`
  const name = BUTTON_NAMES[control.index] ?? `Button ${control.index}`
  return name
}

export function keyLabel(code: string) {
  if (code.startsWith('Key')) return code.slice(3)
  if (code.startsWith('Arrow')) return code.slice(5)
  if (code === 'Space') return 'Space'
  if (code === 'Escape') return 'Esc'
  return code
}

export function bindingConflict(bindings: Bindings, action: Action, code: string) {
  for (const other of ACTIONS) {
    if (other !== action && bindings.keys[other] === code) return other
  }
  return null
}

export function padConflict(bindings: Bindings, action: Action, index: number) {
  for (const other of ACTIONS) {
    if (other === action) continue
    const control = bindings.pad[other]
    if (control.kind === 'button' && control.index === index) return other
  }
  return null
}
