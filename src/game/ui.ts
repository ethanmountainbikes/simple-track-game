import { EVENTS, type EventId } from './events.ts'
import type { Meet } from './meet.ts'
import { tune } from './tune.ts'
import { bestFor, loadSave, writeSave, type Save } from './storage.ts'

export type UiHandlers = {
  pick: (id: EventId) => void
  again: () => void
  menu: () => void
  mute: () => void
}

export class Ui {
  save: Save
  private events = new Map<EventId, HTMLElement>()
  private sawResult = false
  private handlers: UiHandlers

  constructor(handlers: UiHandlers) {
    this.handlers = handlers
    this.save = loadSave()
    this.buildEvents()
    this.bind()
    this.renderRecords()
    this.setMuted(this.save.muted)
    const how = document.querySelector<HTMLElement>('#howto')
    const menu = document.querySelector<HTMLElement>('#menu')
    if (!this.save.seenHowTo && how && menu) {
      menu.hidden = true
      how.hidden = false
    }
  }

  sync(meet: Meet) {
    const racing = meet.phase !== 'menu' && meet.phase !== 'done'
    if (meet.phase !== 'menu' && meet.phase !== 'done') this.hideCards()
    const top = document.querySelector<HTMLElement>('#top')
    const hud = document.querySelector<HTMLElement>('#hud')
    const back = document.querySelector<HTMLButtonElement>('#back')
    const jump = document.querySelector<HTMLButtonElement>('#jump')
    const banner = document.querySelector<HTMLElement>('#banner')
    if (top) top.hidden = meet.phase === 'menu'
    if (hud) hud.hidden = !racing && meet.phase !== 'finishing'
    if (back) back.hidden = meet.phase === 'menu'
    if (jump) jump.hidden = !meet.event.needsJump || meet.phase === 'menu' || meet.phase === 'done'

    const name = document.querySelector('#event-name')
    const detail = document.querySelector('#event-detail')
    const clock = document.querySelector('#clock')
    if (name) name.textContent = meet.event.name
    if (detail) detail.textContent = meet.progressLabel
    if (clock) clock.textContent = this.clockText(meet)

    this.syncRhythm(meet)
    const form = document.querySelector('#form')
    if (form) form.textContent = meet.formLabel
    const speed = document.querySelector('#speed')
    if (speed) speed.textContent = `${meet.speed.toFixed(1)} m/s`
    const hint = document.querySelector('#hint')
    if (hint) {
      hint.textContent = meet.event.needsJump
        ? 'Alternate A and D. Jump with Space, or the Jump button.'
        : 'Alternate A and D, or the two halves of the screen.'
    }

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
    button.textContent = muted ? 'Sound off' : 'Sound on'
  }

  showMenu() {
    this.showOnly('menu')
    this.renderRecords()
  }

  private clockText(meet: Meet) {
    if (meet.event.kind === 'distance') {
      if ((meet.phase === 'finishing' || meet.phase === 'done') && !meet.fouled && !meet.noMark) {
        return `${meet.jumpDistance.toFixed(2)} m`
      }
      if (meet.phase === 'menu') return ''
      return `${meet.raceTime.toFixed(2)}`
    }
    const time = meet.phase === 'done' || meet.phase === 'finishing'
      ? (meet.result?.time ?? meet.raceTime)
      : meet.phase === 'race' || meet.phase === 'flight'
        ? meet.raceTime
        : 0
    return time.toFixed(2)
  }

  private syncRhythm(meet: Meet) {
    const ratio = meet.groove > 0 ? meet.sinceStep / meet.groove : 0
    const span = tune.rhythmSpan
    const pip = document.querySelector<HTMLElement>('#rhythm-pip')
    const zone = document.querySelector<HTMLElement>('#rhythm-zone')
    const fill = document.querySelector<HTMLElement>('#balance-fill')
    if (pip) {
      pip.style.left = `${Math.max(0, Math.min(1, ratio / span)) * 100}%`
      pip.classList.toggle('hot', Math.abs(ratio - 1) <= meet.zoneHalf && meet.phase === 'race')
    }
    if (zone) {
      const width = (meet.zoneHalf * 2) / span
      const center = 1 / span
      zone.style.left = `${(center - width / 2) * 100}%`
      zone.style.width = `${width * 100}%`
    }
    if (fill) {
      fill.style.width = `${meet.balance * 100}%`
      fill.dataset.level = meet.balance > 0.66 ? 'good' : meet.balance > 0.38 ? 'warn' : 'bad'
    }
  }

  private showResult(meet: Meet) {
    const result = meet.result
    if (!result) return
    const title = document.querySelector('#result-title')
    const score = document.querySelector('#result-score')
    const detail = document.querySelector('#result-detail')
    const kicker = document.querySelector('#result-kicker')
    if (title) title.textContent = meet.event.name
    if (kicker) kicker.textContent = 'Result'

    let headline = ''
    let note = ''
    if (result.kind === 'time' && result.time != null) {
      headline = `${result.time.toFixed(2)} s`
      const previous = bestFor(this.save, result.eventId)
      const better = previous == null || result.time < previous - 0.005
      if (better) {
        this.save[result.eventId] = result.time
        writeSave(this.save)
        note = previous == null ? 'Personal best saved on this device.' : 'New personal best.'
      } else if (previous != null) {
        note = `Best ${previous.toFixed(2)} s`
      }
      if (result.reaction != null) {
        const reaction = `Reaction ${result.reaction.toFixed(2)} s`
        const comment = result.reaction > 0.35 ? 'Slow start.' : result.reaction < 0.13 ? 'Sharp start.' : ''
        note = [note, reaction, comment].filter(Boolean).join(' ')
      }
      if (result.eventId === 'hurdles110') {
        note = `${note} Knocked ${result.knocked}.`.trim()
      }
    } else if (result.foul) {
      headline = 'Foul'
      const jumped = result.distance != null && result.distance > 0 ? `${result.distance.toFixed(2)} m` : ''
      note = jumped
        ? `The takeoff crossed the board. ${jumped} is not counted.`
        : 'The takeoff crossed the board.'
    } else if (result.noMark || result.distance == null || result.distance <= 0) {
      headline = 'No jump'
      note = 'Take off before the board and land in the pit.'
    } else {
      headline = `${result.distance.toFixed(2)} m`
      const previous = bestFor(this.save, result.eventId)
      const better = previous == null || result.distance > previous + 0.005
      if (better) {
        this.save[result.eventId] = result.distance
        writeSave(this.save)
        note = previous == null ? 'Personal best saved on this device.' : 'New personal best.'
      } else if (previous != null) {
        note = `Best ${previous.toFixed(2)} m`
      }
    }

    if (score) score.textContent = headline
    if (detail) detail.textContent = note
    this.renderRecords()
    this.showOnly('results')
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

  private buildEvents() {
    const list = document.querySelector('#events')
    if (!list) return
    for (const event of EVENTS) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'event'
      const copy = document.createElement('span')
      const name = document.createElement('strong')
      name.textContent = event.name
      const blurb = document.createElement('small')
      blurb.textContent = event.blurb
      copy.append(name, blurb)
      const record = document.createElement('em')
      record.textContent = '—'
      button.append(copy, record)
      button.addEventListener('click', () => this.handlers.pick(event.id))
      list.append(button)
      this.events.set(event.id, record)
    }
  }

  private bind() {
    document.querySelector('#how')?.addEventListener('click', () => this.showOnly('howto'))
    document.querySelector('#how-close')?.addEventListener('click', () => {
      this.save.seenHowTo = true
      writeSave(this.save)
      this.showOnly('menu')
    })
    document.querySelector('#again')?.addEventListener('click', () => {
      this.hideCards()
      this.handlers.again()
    })
    document.querySelector('#meet')?.addEventListener('click', () => this.handlers.menu())
    document.querySelector('#back')?.addEventListener('click', () => this.handlers.menu())
    document.querySelector('#mute')?.addEventListener('click', () => this.handlers.mute())
  }

  private showOnly(id: 'menu' | 'howto' | 'results') {
    for (const card of ['menu', 'howto', 'results']) {
      const node = document.querySelector<HTMLElement>(`#${card}`)
      if (node) node.hidden = card !== id
    }
  }

  private hideCards() {
    for (const card of ['menu', 'howto', 'results']) {
      const node = document.querySelector<HTMLElement>(`#${card}`)
      if (node) node.hidden = true
    }
  }
}
