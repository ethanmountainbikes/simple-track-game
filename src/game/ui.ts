import {
  ACTION_LABEL,
  ACTIONS,
  bindingConflict,
  cloneBindings,
  DEFAULT_BINDINGS,
  keyLabel,
  padConflict,
  padLabel,
  type Action,
} from './bindings.ts'
import { EVENTS, RACE_DAY, type EventId, type MenuId } from './events.ts'
import { LOOKS, nextHair, resolveLook, type Hair } from './looks.ts'
import type { Meet, SplitMark } from './meet.ts'
import type { Commands } from './input.ts'
import { exitReplay, type ReplayExit } from './replay.ts'
import { bestFor, cleanName, loadSave, pushBoard, writeSave, type Save } from './storage.ts'
import { tune } from './tune.ts'

export type UiHandlers = {
  pick: (id: EventId) => void
  again: () => void
  menu: () => void
  mute: () => void
  look: (index: number, hair: Hair | null) => void
  camera: (scale: number) => void
  bindings: () => void
}

export class Ui {
  save: Save
  private events = new Map<EventId, HTMLElement>()
  private sawResult = false
  private handlers: UiHandlers
  private series: EventId[] | null = null
  private seriesIndex = 0
  private seriesNotes: string[] = []
  private seriesScores: number[] = []
  paused = false
  replaying = false
  private capture: { action: Action; kind: 'key' | 'pad' } | null = null
  private focusIndex = 0
  private boardEvent: EventId = 'sprint100'
  private freshId = ''

  constructor(handlers: UiHandlers) {
    this.handlers = handlers
    this.save = loadSave()
    this.buildEvents()
    this.bind()
    this.renderRecords()
    this.renderLook()
    this.renderName()
    this.setMuted(this.save.muted)
    this.renderSettings()
    this.setCamera(this.save.cameraScale, false)
    const how = document.querySelector<HTMLElement>('#howto')
    const menu = document.querySelector<HTMLElement>('#menu')
    if (!this.save.seenHowTo && how && menu) {
      menu.hidden = true
      how.hidden = false
    }
  }

  sync(meet: Meet) {
    if (this.replaying) {
      this.syncReplay(meet)
      return
    }
    const bar = document.querySelector<HTMLElement>('#replay-bar')
    if (bar) bar.hidden = true
    const racing = meet.phase !== 'menu' && meet.phase !== 'done'
    if (meet.phase !== 'menu' && meet.phase !== 'done') this.hideCards()
    const top = document.querySelector<HTMLElement>('#top')
    const hud = document.querySelector<HTMLElement>('#hud')
    const arrows = meet.phase !== 'menu' && meet.phase !== 'done'
    for (const id of ['#arrow-left', '#arrow-right']) {
      const node = document.querySelector<HTMLElement>(id)
      if (node) node.hidden = !arrows
    }
    if (top) top.hidden = meet.phase === 'menu'
    if (hud) hud.hidden = !racing && meet.phase !== 'finishing'
    const jump = document.querySelector<HTMLButtonElement>('#jump')
    if (jump) jump.hidden = !meet.event.needsJump || !arrows

    const place = document.querySelector<HTMLElement>('#place')
    if (place) {
      place.textContent = meet.placeLabel
      place.hidden = meet.placeLabel === '' || meet.phase === 'menu'
    }
    const clock = document.querySelector('#clock')
    if (clock) {
      const meters =
        meet.event.kind === 'distance' &&
        (meet.phase === 'finishing' || meet.phase === 'done') &&
        !meet.fouled &&
        !meet.noMark
      clock.textContent = meters ? `${this.clockText(meet)} m` : `${this.clockText(meet)} s`
    }
    const speed = document.querySelector('#speed')
    if (speed) {
      const kmh = (meet.speed * 3.6).toFixed(1)
      speed.innerHTML = `${kmh} <span>KM/H</span>`
    }
    const level = document.querySelector('#level')
    if (level) level.textContent = this.levelText()
    const target = document.querySelector('#target')
    if (target) {
      target.textContent =
        meet.event.kind === 'distance' ? `${meet.event.target.toFixed(2)} m` : `${meet.event.target.toFixed(2)} s`
    }

    this.syncRhythm(meet)
    this.paintSplitReadout(meet)
    const form = document.querySelector('#form')
    if (form) form.textContent = meet.formLabel

    const banner = document.querySelector<HTMLElement>('#banner')
    if (banner) {
      const show = meet.bannerKind !== '' && meet.message !== '' && meet.phase !== 'done'
      banner.hidden = !show
      banner.dataset.kind = meet.bannerKind
      banner.textContent = meet.message
    }

    if (meet.phase === 'done' && meet.result && !this.sawResult) {
      this.sawResult = true
      this.showResult(meet)
    }
    if (meet.phase !== 'done') this.sawResult = false
  }

  setMuted(muted: boolean) {
    this.save.muted = muted
    writeSave(this.save)
    const button = document.querySelector<HTMLButtonElement>('#mute')
    if (!button) return
    button.setAttribute('aria-pressed', muted ? 'true' : 'false')
    button.textContent = muted ? 'Off' : 'Sound'
  }

  showMenu() {
    this.series = null
    this.showOnly('menu')
    this.renderRecords()
    this.renderLook()
    this.renderName()
  }

  private clockText(meet: Meet) {
    if (meet.event.kind === 'distance') {
      if ((meet.phase === 'finishing' || meet.phase === 'done') && !meet.fouled && !meet.noMark) {
        return meet.jumpDistance.toFixed(2)
      }
    }
    const time =
      meet.phase === 'done' || meet.phase === 'finishing'
        ? (meet.result?.time ?? meet.raceTime)
        : meet.phase === 'race' || meet.phase === 'flight'
          ? meet.raceTime
          : 0
    return time.toFixed(2)
  }

  private levelText() {
    const beaten = EVENTS.some((event) => {
      const best = bestFor(this.save, event.id)
      if (best == null) return false
      return event.kind === 'time' ? best <= event.target : best >= event.target
    })
    return beaten ? 'LVL 2' : 'LVL 1'
  }

  private syncRhythm(meet: Meet) {
    const fill = document.querySelector<HTMLElement>('#balance-fill')
    if (fill) {
      fill.style.width = `${meet.balance * 100}%`
      fill.dataset.level = meet.balance > 0.66 ? 'good' : meet.balance > 0.38 ? 'warn' : 'bad'
    }
    const energy = document.querySelector<HTMLElement>('#energy-fill')
    if (energy) {
      energy.style.width = `${meet.energy * 100}%`
      energy.dataset.level = meet.energy > 0.45 ? 'good' : meet.energy > 0.18 ? 'warn' : 'bad'
    }
    const zone = document.querySelector<HTMLElement>('#pace-zone')
    const mark = document.querySelector<HTMLElement>('#pace-mark')
    if (zone && mark) {
      const span = tune.paceMax
      zone.style.left = `${(tune.paceLow / span) * 100}%`
      zone.style.width = `${((tune.paceHigh - tune.paceLow) / span) * 100}%`
      const place = Math.max(0, Math.min(1, meet.cadence / span))
      mark.style.left = `${place * 100}%`
      mark.dataset.band = meet.cadence > tune.paceHigh ? 'high' : meet.cadence >= tune.paceLow ? 'sweet' : 'low'
    }
    const coach = document.querySelector<HTMLElement>('#coach')
    if (coach) {
      const show =
        !this.save.seenCoach &&
        (meet.phase === 'marks' || meet.phase === 'set' || (meet.phase === 'race' && meet.raceTime < 4))
      coach.hidden = !show
      if (meet.phase === 'done' && !this.save.seenCoach) {
        this.save.seenCoach = true
        writeSave(this.save)
      }
    }
    const lean = document.querySelector<HTMLElement>('#lean')
    if (lean) lean.hidden = meet.phase === 'menu' || meet.phase === 'done'
  }

  private showResult(meet: Meet) {
    const result = meet.result
    if (!result) return
    this.replayMeet = meet
    const priorSplits = [...(this.save.splits[result.eventId] ?? [])]
    const title = document.querySelector('#result-title')
    const score = document.querySelector('#result-score')
    const detail = document.querySelector('#result-detail')
    const kicker = document.querySelector('#result-kicker')
    const again = document.querySelector('#again')
    if (title) title.textContent = meet.event.name
    if (kicker) kicker.textContent = this.series ? 'Race day' : 'Result'

    let headline = ''
    let note = ''
    if (result.dq) {
      headline = 'DQ'
      note = 'The baton changed hands outside the zone.'
    } else if (result.kind === 'time' && result.time != null) {
      headline = `${result.time.toFixed(2)} s`
      const previous = bestFor(this.save, result.eventId)
      const better = previous == null || result.time < previous - 0.005
      if (better) {
        this.save.marks[result.eventId] = result.time
        this.keepBestSplits(result.eventId, meet)
        writeSave(this.save)
        note = previous == null ? 'Personal best saved on this device.' : 'New personal best.'
      } else if (previous != null) {
        note = `Best ${previous.toFixed(2)} s`
      }
      if (result.place) note = [`${this.placeWord(result.place)}.`, note].filter(Boolean).join(' ')
      if (result.reaction != null) note = [note, `Reaction ${result.reaction.toFixed(2)} s`].filter(Boolean).join(' ')
      if (meet.event.hurdles) note = [note, `Knocked ${result.knocked}.`].filter(Boolean).join(' ')
    } else if (result.foul) {
      headline = 'Foul'
      note = 'The takeoff crossed the board.'
    } else if (result.noMark || result.distance == null || result.distance <= 0) {
      headline = 'No jump'
      note = 'Take off before the board and land in the pit.'
    } else {
      headline = `${result.distance.toFixed(2)} m`
      const previous = bestFor(this.save, result.eventId)
      const better = previous == null || result.distance > previous + 0.005
      if (better) {
        this.save.marks[result.eventId] = result.distance
        this.keepBestSplits(result.eventId, meet)
        writeSave(this.save)
        note = previous == null ? 'Personal best saved on this device.' : 'New personal best.'
      } else if (previous != null) {
        note = `Best ${previous.toFixed(2)} m`
      }
    }

    if (this.series) {
      const gained = this.pointsFor(meet)
      this.seriesScores[this.seriesIndex] = gained
      this.seriesNotes[this.seriesIndex] = `${meet.event.name} ${headline} (+${gained})`
      const total = this.seriesScores.reduce((sum, value) => sum + value, 0)
      const last = this.seriesIndex >= this.series.length - 1
      note = last
        ? `${this.seriesNotes.filter(Boolean).join(' · ')}. Race day ${total} points.`
        : `${note} Next up.`
      if (again) again.textContent = last ? 'Race day again' : 'Next event'
    } else if (again) {
      again.textContent = 'Run again'
    }

    if (!result.dq && result.penalty > 0.05) note = [note, `Sloppy pass +${result.penalty.toFixed(2)} s.`].filter(Boolean).join(' ')
    const placed = result.dq ? null : this.recordFinish(result)
    if (placed) note = [note, `Leaderboard ${this.placeWord(placed.rank)}.`].filter(Boolean).join(' ')
    if (score) score.textContent = headline
    if (detail) detail.textContent = note
    this.paintResultSplits(meet, priorSplits)
    this.boardEvent = result.eventId
    this.renderResultBoard()
    this.renderRecords()
    this.showOnly('results')
  }

  private recordFinish(result: NonNullable<Meet['result']>) {
    if (result.foul || result.noMark) return null
    const mark = result.kind === 'time' ? result.time : result.distance
    if (mark == null || mark <= 0) return null
    const placed = pushBoard(this.save, result.eventId, result.kind, mark, this.save.playerName)
    if (!placed) return null
    this.freshId = placed.id
    writeSave(this.save)
    return placed
  }

  private renderResultBoard() {
    this.fillBoard(document.querySelector('#result-board'), this.boardEvent, this.freshId)
  }

  private fillBoard(list: HTMLElement | null, id: EventId, highlight: string) {
    if (!list) return
    const event = EVENTS.find((item) => item.id === id)
    list.replaceChildren()
    const rows = this.save.board[id] ?? []
    if (!rows.length) {
      const empty = document.createElement('li')
      empty.className = 'empty'
      empty.textContent = 'No finishes yet.'
      list.append(empty)
      return
    }
    rows.forEach((row, index) => {
      const item = document.createElement('li')
      if (row.id === highlight) item.className = 'fresh'
      const rank = document.createElement('span')
      rank.textContent = String(index + 1)
      const who = document.createElement('span')
      who.textContent = row.name
      const when = document.createElement('small')
      when.textContent = row.at ? new Date(row.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : ''
      who.append(when)
      const mark = document.createElement('strong')
      mark.textContent = event?.kind === 'distance' ? `${row.mark.toFixed(2)} m` : `${row.mark.toFixed(2)} s`
      item.append(rank, who, mark)
      list.append(item)
    })
    list.querySelector('.fresh')?.scrollIntoView({ block: 'nearest' })
  }

  private pointsFor(meet: Meet) {
    const result = meet.result
    if (!result) return 0
    if (result.kind === 'time') {
      const table = [5, 3, 2, 1]
      return table[(result.place ?? 4) - 1] ?? 1
    }
    if (result.foul || result.noMark) return 1
    if ((result.distance ?? 0) >= meet.event.target) return 5
    return 3
  }

  private placeWord(place: number) {
    if (place === 1) return '1st'
    if (place === 2) return '2nd'
    if (place === 3) return '3rd'
    return `${place}th`
  }

  private renderRecords() {
    for (const event of EVENTS) {
      const node = this.events.get(event.id)
      if (!node) continue
      const best = bestFor(this.save, event.id)
      if (best == null) node.textContent = '—'
      else node.textContent = event.kind === 'time' ? `${best.toFixed(2)} s` : `${best.toFixed(2)} m`
    }
  }

  private renderLook() {
    const look = resolveLook(this.save.look, this.save.hair)
    const name = document.querySelector('#look-name')
    if (name) name.textContent = this.save.hair ? `${look.name} · ${look.hairStyle}` : look.name
  }

  private buildEvents() {
    const list = document.querySelector('#events')
    if (!list) return
    const items: Array<{ id: MenuId; name: string; blurb: string }> = [
      ...EVENTS.map((event) => ({ id: event.id as MenuId, name: event.name, blurb: event.blurb })),
      { id: 'raceDay', name: 'Race day', blurb: '60m, hurdles, long jump' },
    ]
    for (const item of items) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'event'
      const copy = document.createElement('span')
      const name = document.createElement('strong')
      name.textContent = item.name
      const blurb = document.createElement('small')
      blurb.textContent = item.blurb
      copy.append(name, blurb)
      const record = document.createElement('em')
      record.textContent = item.id === 'raceDay' ? '3 events' : '—'
      button.append(copy, record)
      button.addEventListener('click', () => this.choose(item.id))
      list.append(button)
      if (item.id !== 'raceDay') this.events.set(item.id, record)
    }
  }

  private choose(id: MenuId) {
    if (this.replaying) this.endReplay('newRace')
    if (id === 'raceDay') {
      this.series = [...RACE_DAY]
      this.seriesIndex = 0
      this.seriesNotes = []
      this.seriesScores = []
      const first = this.series[0]
      if (first) this.handlers.pick(first)
      return
    }
    this.series = null
    this.handlers.pick(id)
  }

  private onAgain() {
    if (this.replaying) this.endReplay('newRace')
    this.hideCards()
    if (this.series) {
      const last = this.seriesIndex >= this.series.length - 1
      if (last) {
        this.seriesIndex = 0
        this.seriesNotes = []
        this.seriesScores = []
      } else {
        this.seriesIndex += 1
      }
      const next = this.series[this.seriesIndex]
      if (next) this.handlers.pick(next)
      return
    }
    this.handlers.again()
  }

  private bind() {
    document.querySelector('#how')?.addEventListener('click', () => this.showOnly('howto'))
    document.querySelector('#open-board')?.addEventListener('click', () => this.openBoard())
    document.querySelector('#board-close')?.addEventListener('click', () => this.showOnly('menu'))
    document.querySelector<HTMLInputElement>('#player-name')?.addEventListener('change', (event) => {
      this.setPlayerName((event.target as HTMLInputElement).value)
    })
    document.querySelector<HTMLInputElement>('#settings-name')?.addEventListener('change', (event) => {
      this.setPlayerName((event.target as HTMLInputElement).value)
    })
    document.querySelector('#menu-name')?.addEventListener('click', () => this.editMenuName())
    document.querySelector<HTMLInputElement>('#menu-name-input')?.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') (event.target as HTMLInputElement).blur()
      event.stopPropagation()
    })
    document.querySelector<HTMLInputElement>('#menu-name-input')?.addEventListener('blur', (event) => {
      this.setPlayerName((event.target as HTMLInputElement).value)
      this.renderName()
    })
    document.querySelector('#how-close')?.addEventListener('click', () => {
      this.save.seenHowTo = true
      writeSave(this.save)
      this.showOnly('menu')
    })
    document.querySelector('#again')?.addEventListener('click', () => this.onAgain())
    document.querySelector('#watch-replay')?.addEventListener('click', () => this.startReplay(this.replayMeet))
    document.querySelector('#replay-exit')?.addEventListener('click', () => this.endReplay('back'))
    document.querySelector('#replay-pause')?.addEventListener('click', () => this.toggleReplayPause())
    document.querySelector('#replay-restart')?.addEventListener('click', () => this.restartReplay())
    document.querySelector('#replay-prev')?.addEventListener('click', () => this.stepReplayTarget(-1))
    document.querySelector('#replay-next')?.addEventListener('click', () => this.stepReplayTarget(1))
    document.querySelectorAll<HTMLButtonElement>('.replay-rate').forEach((button) => {
      button.addEventListener('click', () => this.setReplaySpeed(Number(button.dataset.rate)))
    })
    document.querySelector<HTMLInputElement>('#replay-scrub')?.addEventListener('input', (event) => {
      this.scrubReplay(Number((event.target as HTMLInputElement).value))
    })
    document.querySelector('#meet')?.addEventListener('click', () => {
      if (this.replaying) this.endReplay('menu')
      this.series = null
      this.handlers.menu()
    })
    document.querySelector('#exit')?.addEventListener('click', () => {
      if (this.replaying) this.endReplay('close')
      this.handlers.menu()
    })
    document.querySelector('#restart')?.addEventListener('click', () => {
      if (this.replaying) this.endReplay('restart')
      this.hideCards()
      this.handlers.again()
    })
    document.querySelector('#mute')?.addEventListener('click', () => this.handlers.mute())
    document.querySelector('#look-prev')?.addEventListener('click', () => this.shiftLook(-1))
    document.querySelector('#look-next')?.addEventListener('click', () => this.shiftLook(1))
    document.querySelector('#look-tune')?.addEventListener('click', () => this.cycleHair())
    document.querySelector('#open-settings')?.addEventListener('click', () => this.openSettings())
    document.querySelector('#pause-settings')?.addEventListener('click', () => this.openSettings())
    document.querySelector('#settings-close')?.addEventListener('click', () => this.closeSettings())
    document.querySelector('#resume')?.addEventListener('click', () => this.resume())
    document.querySelector('#pause-exit')?.addEventListener('click', () => {
      this.resume()
      this.handlers.menu()
    })
    document.querySelector('#bind-reset')?.addEventListener('click', () => {
      this.save.bindings = cloneBindings(DEFAULT_BINDINGS)
      writeSave(this.save)
      this.handlers.bindings()
      this.renderSettings()
    })
    document.querySelector<HTMLInputElement>('#camera-range')?.addEventListener('input', (event) => {
      const value = Number((event.target as HTMLInputElement).value)
      this.setCamera(value, true)
    })
    window.addEventListener('keydown', (event) => {
      if (!this.capture || this.capture.kind !== 'key') return
      event.preventDefault()
      event.stopPropagation()
      this.assignKey(this.capture.action, event.code)
    }, true)
  }

  togglePause() {
    this.paused = !this.paused
    const node = document.querySelector<HTMLElement>('#pause')
    if (node) node.hidden = !this.paused
    if (this.paused) {
      const settings = document.querySelector<HTMLElement>('#settings')
      if (settings) settings.hidden = true
    }
  }

  resume() {
    this.paused = false
    const node = document.querySelector<HTMLElement>('#pause')
    if (node) node.hidden = true
  }

  openSettings() {
    for (const card of ['menu', 'howto', 'results', 'pause']) {
      const node = document.querySelector<HTMLElement>(`#${card}`)
      if (node) node.hidden = true
    }
    const settings = document.querySelector<HTMLElement>('#settings')
    if (settings) settings.hidden = false
    this.renderSettings()
  }

  closeSettings() {
    const settings = document.querySelector<HTMLElement>('#settings')
    if (settings) settings.hidden = true
    if (this.paused) {
      const pause = document.querySelector<HTMLElement>('#pause')
      if (pause) pause.hidden = false
    } else this.showOnly('menu')
  }

  setCamera(scale: number, persist: boolean) {
    const value = Math.max(0.62, Math.min(1.85, scale))
    this.save.cameraScale = value
    const range = document.querySelector<HTMLInputElement>('#camera-range')
    if (range) range.value = String(value)
    const readout = document.querySelector('#camera-readout')
    if (readout) readout.textContent = value < 0.85 ? 'Close' : value > 1.25 ? 'Wide' : 'Medium'
    if (persist) {
      writeSave(this.save)
      this.handlers.camera(value)
    }
  }

  showPad(name: string) {
    const cue = document.querySelector<HTMLElement>('#pad-cue')
    if (!cue) return
    cue.textContent = name ? 'Controller connected' : 'Controller connected'
    cue.hidden = false
    window.setTimeout(() => {
      cue.hidden = true
    }, 2200)
  }

  moveFocus(delta: number) {
    const buttons = [...document.querySelectorAll<HTMLButtonElement>('#events .event, #open-settings, #how')]
    if (buttons.length === 0) return
    this.focusIndex = (this.focusIndex + delta + buttons.length) % buttons.length
    buttons.forEach((button, index) => button.classList.toggle('due', index === this.focusIndex))
    buttons[this.focusIndex]?.focus()
  }

  activateFocus() {
    const settings = document.querySelector<HTMLElement>('#settings')
    if (settings && !settings.hidden) return
    const buttons = [...document.querySelectorAll<HTMLButtonElement>('#events .event, #open-settings, #how')]
    buttons[this.focusIndex]?.click()
  }

  capturePad(index: number) {
    if (!this.capture || this.capture.kind !== 'pad') return false
    this.assignPad(this.capture.action, index)
    return true
  }

  private renderSettings() {
    this.renderName()
    const list = document.querySelector('#binds')
    if (!list) return
    list.replaceChildren()
    for (const action of ACTIONS) {
      const row = document.createElement('div')
      row.className = 'bind-row'
      const name = document.createElement('span')
      name.textContent = ACTION_LABEL[action]
      const key = document.createElement('button')
      key.type = 'button'
      key.textContent = keyLabel(this.save.bindings.keys[action])
      key.addEventListener('click', () => {
        this.capture = { action, kind: 'key' }
        key.textContent = 'Press a key'
        const note = document.querySelector('#bind-note')
        if (note) note.textContent = `Press a key for ${ACTION_LABEL[action]}.`
      })
      const pad = document.createElement('button')
      pad.type = 'button'
      pad.textContent = padLabel(this.save.bindings.pad[action])
      pad.addEventListener('click', () => {
        this.capture = { action, kind: 'pad' }
        pad.textContent = 'Press a button'
        const note = document.querySelector('#bind-note')
        if (note) note.textContent = `Press a controller button for ${ACTION_LABEL[action]}.`
      })
      row.append(name, key, pad)
      list.append(row)
    }
  }

  private assignKey(action: Action, code: string) {
    const other = bindingConflict(this.save.bindings, action, code)
    const note = document.querySelector('#bind-note')
    if (other) {
      if (note) note.textContent = `${keyLabel(code)} is already ${ACTION_LABEL[other]}.`
      this.capture = null
      this.renderSettings()
      return
    }
    this.save.bindings.keys[action] = code
    this.capture = null
    writeSave(this.save)
    this.handlers.bindings()
    if (note) note.textContent = `${ACTION_LABEL[action]} is ${keyLabel(code)}.`
    this.renderSettings()
  }

  private assignPad(action: Action, index: number) {
    const other = padConflict(this.save.bindings, action, index)
    const note = document.querySelector('#bind-note')
    if (other) {
      if (note) note.textContent = `That button is already ${ACTION_LABEL[other]}.`
      this.capture = null
      this.renderSettings()
      return
    }
    this.save.bindings.pad[action] = { kind: 'button', index }
    this.capture = null
    writeSave(this.save)
    this.handlers.bindings()
    if (note) note.textContent = `${ACTION_LABEL[action]} updated.`
    this.renderSettings()
  }

  private shiftLook(delta: number) {
    const count = LOOKS.length
    this.save.look = (this.save.look + delta + count) % count
    this.save.hair = null
    writeSave(this.save)
    this.handlers.look(this.save.look, null)
    this.renderLook()
  }

  private cycleHair() {
    const current = resolveLook(this.save.look, this.save.hair)
    this.save.hair = nextHair(current.hairStyle)
    writeSave(this.save)
    this.handlers.look(this.save.look, this.save.hair)
    this.renderLook()
  }

  private replayMeet: Meet | null = null

  startReplay(meet: Meet | null) {
    if (!meet || meet.tape.length < 2) return
    this.replayMeet = meet
    this.replaying = true
    meet.tape.paused = false
    meet.tape.speed = 1
    meet.tape.scrub(0)
    meet.tape.watch(0)
    meet.tape.apply(meet)
    const results = document.querySelector<HTMLElement>('#results')
    if (results) results.hidden = true
    const bar = document.querySelector<HTMLElement>('#replay-bar')
    if (bar) bar.hidden = false
    this.syncReplay(meet)
  }

  endReplay(route: ReplayExit) {
    const next = exitReplay(route)
    const meet = this.replayMeet
    this.replaying = next.playing
    if (meet) {
      meet.cameraFocus = null
      if (next.results) {
        meet.tape.scrub(Math.max(0, meet.tape.length - 1))
        meet.tape.apply(meet)
        meet.cameraFocus = null
      }
    }
    const bar = document.querySelector<HTMLElement>('#replay-bar')
    if (bar) bar.hidden = !next.panel
    const results = document.querySelector<HTMLElement>('#results')
    if (results) results.hidden = !next.results
    const hud = document.querySelector<HTMLElement>('#hud')
    if (hud) hud.hidden = !next.raceHud
    for (const id of ['#arrow-left', '#arrow-right', '#jump', '#lean']) {
      const node = document.querySelector<HTMLElement>(id)
      if (node && !next.raceHud) node.hidden = true
    }
  }

  replayInput(commands: Commands) {
    const meet = this.replayMeet
    if (!this.replaying || !meet) return
    if (commands.replayPrev) meet.tape.watch(meet.tape.target - 1)
    if (commands.replayNext) meet.tape.watch(meet.tape.target + 1)
    if (commands.replaySpeed) this.cycleReplaySpeed()
  }

  tickReplay(dt: number) {
    const meet = this.replayMeet
    if (!this.replaying || !meet) return
    if (!meet.tape.paused) meet.tape.advance(dt * 60)
    meet.tape.apply(meet)
    this.syncReplay(meet)
  }

  private toggleReplayPause() {
    const meet = this.replayMeet
    if (!meet) return
    meet.tape.paused = !meet.tape.paused
    this.syncReplay(meet)
  }

  private restartReplay() {
    const meet = this.replayMeet
    if (!meet) return
    meet.tape.restart()
    meet.tape.apply(meet)
    this.syncReplay(meet)
  }

  private stepReplayTarget(delta: number) {
    const meet = this.replayMeet
    if (!meet) return
    meet.tape.watch(meet.tape.target + delta)
    meet.tape.apply(meet)
    this.syncReplay(meet)
  }

  private setReplaySpeed(speed: number) {
    const meet = this.replayMeet
    if (!meet || !Number.isFinite(speed)) return
    meet.tape.speed = speed
    this.syncReplay(meet)
  }

  private cycleReplaySpeed() {
    const meet = this.replayMeet
    if (!meet) return
    const rates = [0.25, 0.5, 1, 2]
    const index = rates.findIndex((rate) => Math.abs(rate - meet.tape.speed) < 0.01)
    this.setReplaySpeed(rates[(index + 1) % rates.length] ?? 1)
  }

  private scrubReplay(index: number) {
    const meet = this.replayMeet
    if (!meet) return
    meet.tape.scrub(index)
    meet.tape.apply(meet)
    this.syncReplay(meet)
  }

  private syncReplay(meet: Meet) {
    if (!this.replaying) return
    const bar = document.querySelector<HTMLElement>('#replay-bar')
    if (bar) bar.hidden = false
    const results = document.querySelector<HTMLElement>('#results')
    if (results) results.hidden = true
    for (const id of ['#arrow-left', '#arrow-right', '#jump', '#lean', '#hud']) {
      const node = document.querySelector<HTMLElement>(id)
      if (node) node.hidden = true
    }
    const speed = document.querySelector('#replay-speed')
    if (speed) speed.textContent = `${meet.tape.speed}×`
    const who = document.querySelector('#replay-who')
    if (who) who.textContent = meet.tape.targetName()
    const scrub = document.querySelector<HTMLInputElement>('#replay-scrub')
    if (scrub) {
      scrub.max = String(Math.max(0, meet.tape.length - 1))
      if (document.activeElement !== scrub) scrub.value = String(Math.floor(meet.tape.cursor))
    }
    const clock = document.querySelector('#clock')
    if (clock) clock.textContent = `${meet.tape.time.toFixed(2)} s`
    document.querySelectorAll<HTMLButtonElement>('.replay-rate').forEach((button) => {
      button.classList.toggle('on', Math.abs(Number(button.dataset.rate) - meet.tape.speed) < 0.01)
    })
    const pause = document.querySelector('#replay-pause')
    if (pause) pause.textContent = meet.tape.paused ? 'Play' : 'Pause'
    const top = document.querySelector<HTMLElement>('#top')
    if (top) top.hidden = false
  }

  private keepBestSplits(id: EventId, meet: Meet) {
    if (!meet.splits.length) return
    this.save.splits[id] = meet.splits.map((split) => split.value)
  }

  private splitText(split: SplitMark, previous: number | undefined) {
    const main = split.unit === 'mps' ? `${split.value.toFixed(2)} m/s` : `${split.value.toFixed(2)} s`
    if (previous == null || !Number.isFinite(previous)) return `${split.label}  ${main}`
    const delta = split.value - previous
    if (Math.abs(delta) < 0.005) return `${split.label}  ${main}  0.00`
    const sign = delta > 0 ? '+' : '−'
    return `${split.label}  ${main}  ${sign}${Math.abs(delta).toFixed(2)}`
  }

  private paintSplitReadout(meet: Meet) {
    const node = document.querySelector<HTMLElement>('#split-readout')
    if (!node) return
    const previous = this.save.splits[meet.event.id] ?? []
    node.replaceChildren()
    meet.splits.forEach((split, index) => {
      if (index > 0) node.append(document.createTextNode(' · '))
      const piece = document.createElement('span')
      piece.textContent = this.splitText(split, previous[index])
      node.append(piece)
    })
    node.hidden = meet.splits.length === 0
  }

  private paintResultSplits(meet: Meet, previous: number[]) {
    const list = document.querySelector<HTMLElement>('#result-splits')
    if (!list) return
    list.replaceChildren()
    if (!meet.splits.length) {
      list.hidden = true
      return
    }
    list.hidden = false
    for (const [index, split] of meet.splits.entries()) {
      const item = document.createElement('li')
      item.textContent = this.splitText(split, previous[index])
      list.append(item)
    }
  }

  private setPlayerName(value: string) {
    this.save.playerName = cleanName(value)
    writeSave(this.save)
    this.renderName()
  }

  private renderName() {
    const name = this.save.playerName
    const menu = document.querySelector<HTMLElement>('#menu-name')
    if (menu) menu.textContent = name
    for (const id of ['#player-name', '#settings-name', '#menu-name-input']) {
      const input = document.querySelector<HTMLInputElement>(id)
      if (input) input.value = name
    }
    const editing = document.querySelector<HTMLInputElement>('#menu-name-input')
    if (editing) editing.hidden = document.activeElement !== editing
    if (menu) menu.hidden = document.activeElement === editing
  }

  private editMenuName() {
    const button = document.querySelector<HTMLElement>('#menu-name')
    const input = document.querySelector<HTMLInputElement>('#menu-name-input')
    if (!button || !input) return
    input.value = this.save.playerName
    button.hidden = true
    input.hidden = false
    input.focus()
    input.select()
  }

  private openBoard() {
    this.renderName()
    this.renderBoard()
    this.showOnly('board')
  }

  private renderBoard() {
    const tabs = document.querySelector('#board-events')
    if (!tabs) return
    tabs.replaceChildren()
    for (const event of EVENTS) {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = event.name
      button.setAttribute('aria-pressed', event.id === this.boardEvent ? 'true' : 'false')
      button.addEventListener('click', () => {
        this.boardEvent = event.id
        this.renderBoard()
      })
      tabs.append(button)
    }
    this.fillBoard(document.querySelector('#board-list'), this.boardEvent, '')
  }

  private showOnly(id: 'menu' | 'howto' | 'results' | 'board') {
    for (const card of ['menu', 'howto', 'results', 'pause', 'settings', 'board']) {
      const node = document.querySelector<HTMLElement>(`#${card}`)
      if (node) node.hidden = card !== id
    }
  }

  private hideCards() {
    for (const card of ['menu', 'howto', 'results', 'pause', 'settings', 'board']) {
      const node = document.querySelector<HTMLElement>(`#${card}`)
      if (node) node.hidden = true
    }
  }
}
